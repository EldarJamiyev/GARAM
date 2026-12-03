import { KINEMATICS } from '../constants/kinematics.js';
import {
  AABBCollider,
  DEFAULT_MAP_BOUNDS,
  hasHeadClearance,
  KinematicPlayerController,
  LadderVolume,
  MapBounds,
  PlayerInput,
} from './KinematicPlayerController.js';
import type { SpatialGrid } from './SpatialGrid.js';

export type SubtickActionType =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'jump'
  | 'crouch'
  | 'walk'
  | 'fire'
  | 'alt_fire'
  | 'throw_release';

export const VALID_SUBTICK_ACTIONS: ReadonlySet<string> = new Set<SubtickActionType>([
  'forward',
  'backward',
  'left',
  'right',
  'jump',
  'crouch',
  'walk',
  'fire',
  'alt_fire',
  'throw_release',
]);

export interface SubtickEvent {
  action: SubtickActionType;
  pressed: boolean;
  /** Normalized intra-tick timestamp in [0, 1) */
  fraction: number;
  yaw: number;
  pitch: number;
}

export interface EvaluatedSubtickShot {
  fraction: number;
  origin: { x: number; y: number; z: number };
  horizontalSpeed: number;
  isGrounded: boolean;
  isCrouching: boolean;
  yaw: number;
  pitch: number;
}

export interface SubtickStepResult {
  endInput: PlayerInput;
  evaluatedShot: EvaluatedSubtickShot | null;
  substepsExecuted: number;
}

export interface BoostCarrierActor {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  height: number;
  isDead: boolean;
  /** True when the carrier itself is already standing on another player's head */
  isBoosted?: boolean;
}

export interface BoostResolutionResult {
  isBoosted: boolean;
  carrierId: string | null;
  runBoostApplied: boolean;
  antiTotemSlid: boolean;
}

/**
 * Computes normalized CS2 sub-tick fraction in [0, 0.9999] from high-resolution DOM event time.
 */
export function computeSubtickFraction(
  eventTimeMs: number,
  lastTickBoundaryMs: number,
  tickDurationMs = (1 / 128) * 1000
): number {
  if (!Number.isFinite(eventTimeMs) || !Number.isFinite(lastTickBoundaryMs) || tickDurationMs <= 0) {
    return 0;
  }
  const raw = (eventTimeMs - lastTickBoundaryMs) / tickDurationMs;
  return Math.max(0, Math.min(0.9999, raw));
}

function applyMovementSubtickEvent(target: PlayerInput, ev: SubtickEvent): boolean {
  switch (ev.action) {
    case 'forward':
      target.forward = ev.pressed;
      return true;
    case 'backward':
      target.backward = ev.pressed;
      return true;
    case 'left':
      target.left = ev.pressed;
      return true;
    case 'right':
      target.right = ev.pressed;
      return true;
    case 'jump':
      target.jump = ev.pressed;
      return true;
    case 'crouch':
      target.crouch = ev.pressed;
      return true;
    case 'walk':
      target.walk = ev.pressed;
      return true;
    default:
      return false;
  }
}

/**
 * Steps a `KinematicPlayerController` across a fixed tick (`dt = 1/128`) while splitting
 * acceleration, friction, counter-strafing, jumping, and shot-pose evaluation at exact
 * sub-tick timestamps (`fraction in [0, 1)`), preserving `prevState` from `t = 0` so
 * render-rate camera interpolation remains 100% smooth.
 */
export function stepSubtickKinematics(
  controller: KinematicPlayerController,
  initialInput: PlayerInput,
  events: readonly SubtickEvent[] | undefined,
  dt: number,
  weaponMaxSpeed = KINEMATICS.SPEED_RIFLE,
  colliders: AABBCollider[] = [],
  bounds: MapBounds = DEFAULT_MAP_BOUNDS,
  spatialGrid?: SpatialGrid,
  ladders: readonly LadderVolume[] = []
): SubtickStepResult {
  if (!events || events.length === 0) {
    controller.update(initialInput, dt, weaponMaxSpeed, colliders, bounds, spatialGrid, ladders);
    return {
      endInput: { ...initialInput },
      evaluatedShot: null,
      substepsExecuted: 1,
    };
  }

  const tickStartX = controller.state.x;
  const tickStartY = controller.state.y;
  const tickStartZ = controller.state.z;
  const tickStartEye = controller.state.currentEyeHeight;

  const sorted = events
    .slice(0, 16)
    .map((e) => ({
      ...e,
      fraction: Math.max(0, Math.min(0.9999, e.fraction)),
    }))
    .sort((a, b) => a.fraction - b.fraction);

  const workingInput: PlayerInput = { ...initialInput };
  let cursor = 0;
  let substeps = 0;
  let evaluatedShot: EvaluatedSubtickShot | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i];
    const span = ev.fraction - cursor;
    if (span >= 0.002) {
      controller.update(
        workingInput,
        span * dt,
        weaponMaxSpeed,
        colliders,
        bounds,
        spatialGrid,
        ladders
      );
      substeps++;
      cursor = ev.fraction;
    }

    workingInput.yaw = ev.yaw;
    workingInput.pitch = ev.pitch;
    applyMovementSubtickEvent(workingInput, ev);

    if (ev.action === 'fire' && ev.pressed && !evaluatedShot) {
      const eyeY =
        controller.state.y +
        controller.state.currentEyeHeight;
      evaluatedShot = {
        fraction: ev.fraction,
        origin: {
          x: controller.state.x,
          y: eyeY,
          z: controller.state.z,
        },
        horizontalSpeed: controller.getHorizontalSpeed(),
        isGrounded: controller.state.isGrounded,
        isCrouching: controller.state.isCrouching,
        yaw: ev.yaw,
        pitch: ev.pitch,
      };
    }
  }

  const remaining = 1.0 - cursor;
  if (remaining > 1e-5 || substeps === 0) {
    controller.update(
      workingInput,
      Math.max(1e-5, remaining) * dt,
      weaponMaxSpeed,
      colliders,
      bounds,
      spatialGrid,
      ladders
    );
    substeps++;
  }

  // Restore t=0 tick-boundary prevState so getInterpolatedPosition(alpha) interpolates across full tick
  controller.prevState.x = tickStartX;
  controller.prevState.y = tickStartY;
  controller.prevState.z = tickStartZ;
  controller.prevState.currentEyeHeight = tickStartEye;

  return {
    endInput: workingInput,
    evaluatedShot,
    substepsExecuted: substeps,
  };
}

/**
 * Resolves Counter-Strike 2 player-on-player capsule boosting, platform carry,
 * run-boost momentum transfer on jump-off, and 3-player totem slide prevention.
 */
export function resolvePlayerBoostSupport(
  controller: KinematicPlayerController,
  carriers: readonly BoostCarrierActor[],
  dt: number,
  weaponMaxSpeed: number,
  colliders: AABBCollider[],
  wasBoostedCarrierId: string | null = null
): BoostResolutionResult {
  if (carriers.length === 0) {
    return { isBoosted: false, carrierId: null, runBoostApplied: false, antiTotemSlid: false };
  }

  const px = controller.state.x;
  const py = controller.state.y;
  const pz = controller.state.z;
  const playerHeight = controller.state.isCrouching
    ? KINEMATICS.CAPSULE_HEIGHT_CROUCH
    : KINEMATICS.CAPSULE_HEIGHT_STAND;
  const supportRadius = KINEMATICS.CAPSULE_RADIUS * 1.85;
  const supportRadiusSq = supportRadius * supportRadius;

  // Check if player just jumped off their previous boost carrier -> CS2 Run-Boost!
  if (wasBoostedCarrierId && !controller.state.isGrounded && controller.state.vy > 1.5) {
    for (let i = 0; i < carriers.length; i++) {
      const c = carriers[i];
      if (c.id !== wasBoostedCarrierId || c.isDead) continue;
      const carrierSpeed = Math.hypot(c.vx, c.vz);
      if (carrierSpeed > 0.45) {
        controller.state.vx += c.vx * 0.82;
        controller.state.vz += c.vz * 0.82;
        const maxRunBoostSpeed = weaponMaxSpeed * 1.48;
        const newSpeed = Math.hypot(controller.state.vx, controller.state.vz);
        if (newSpeed > maxRunBoostSpeed) {
          const scale = maxRunBoostSpeed / newSpeed;
          controller.state.vx *= scale;
          controller.state.vz *= scale;
        }
        return {
          isBoosted: false,
          carrierId: null,
          runBoostApplied: true,
          antiTotemSlid: false,
        };
      }
    }
  }

  for (let i = 0; i < carriers.length; i++) {
    const c = carriers[i];
    if (c.isDead) continue;
    const dx = px - c.x;
    const dz = pz - c.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > supportRadiusSq) continue;

    const carrierTopY = c.y + c.height;
    const verticalDelta = py - carrierTopY;

    if (controller.state.vy <= 0.1 && verticalDelta >= -0.38 && verticalDelta <= 0.24) {
      // CS2 Anti-Totem Rule: 3-man vertical stacks slide off radially
      if (c.isBoosted) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-4 ? dx / dist : 1;
        const nz = dist > 1e-4 ? dz / dist : 0;
        controller.state.vx = nx * 3.6;
        controller.state.vz = nz * 3.6;
        controller.state.x += controller.state.vx * dt;
        controller.state.z += controller.state.vz * dt;
        controller.state.isGrounded = false;
        return {
          isBoosted: false,
          carrierId: null,
          runBoostApplied: false,
          antiTotemSlid: true,
        };
      }

      if (hasHeadClearance(px, carrierTopY, pz, playerHeight, colliders)) {
        controller.state.y = carrierTopY;
        controller.state.vy = 0;
        controller.state.isGrounded = true;
        // Carry top player smoothly with bottom player's stride so boosts stay rock-solid
        controller.state.x += c.vx * dt;
        controller.state.z += c.vz * dt;
        return {
          isBoosted: true,
          carrierId: c.id,
          runBoostApplied: false,
          antiTotemSlid: false,
        };
      }
    }
  }

  return { isBoosted: false, carrierId: null, runBoostApplied: false, antiTotemSlid: false };
}
