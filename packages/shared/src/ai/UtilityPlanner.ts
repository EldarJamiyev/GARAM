import type { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import type { MapBounds } from '../physics/KinematicPlayerController.js';
import { hasLineOfSight } from '../physics/RaycastEngine.js';
import type { SpatialGrid } from '../physics/SpatialGrid.js';
import { simulateGrenadeTrajectory } from '../physics/UtilitySimulation.js';

export type TacticalGrenadeType = 'smoke' | 'flash' | 'he' | 'molotov';

export interface GrenadePlanInput {
  grenadeType: TacticalGrenadeType;
  throwerEye: Vec3;
  targetPos: Vec3;
  blocks: MapBlockCollider[];
  spatialGrid?: SpatialGrid;
  bounds?: MapBounds;
  teammatePositions: readonly Vec3[];
  enemyPositions?: readonly Vec3[];
  /** Reject throws landing farther than this radius from desired target */
  maxMissRadius?: number;
}

export interface PlannedGrenadeThrow {
  valid: boolean;
  grenadeType: TacticalGrenadeType;
  velocity: Vec3;
  aimYaw: number;
  aimPitch: number;
  predictedLanding: Vec3;
  missDistance: number;
  bounces: number;
  score: number;
  rejectionReason?: string;
}

const GRENADE_FUSE_SEC: Record<TacticalGrenadeType, number> = {
  smoke: 1.5,
  flash: 1.35,
  he: 1.55,
  molotov: 1.8,
};

const THROW_SPEED_CANDIDATES = [15.5, 19.0, 22.5];
const PITCH_CANDIDATES_RAD = [0.08, 0.22, 0.36, 0.52];
const YAW_OFFSETS_RAD = [0, -0.22, 0.22];

/**
 * Evaluates candidate grenade throws using GARAM's exact shared ballistic simulator
 * (stepGrenadePhysics / simulateGrenadeTrajectory: gravity=15.5, radius=0.08, restitution=0.45).
 * Validates landing accuracy and teammate safety (no friendly flashes/HE/molotovs).
 */
export function planGrenadeTrajectory(input: GrenadePlanInput): PlannedGrenadeThrow {
  const {
    grenadeType,
    throwerEye,
    targetPos,
    blocks,
    spatialGrid,
    bounds,
    teammatePositions,
    enemyPositions = [],
    maxMissRadius = grenadeType === 'smoke' ? 4.4 : 4.8,
  } = input;

  const dx = targetPos.x - throwerEye.x;
  const dz = targetPos.z - throwerEye.z;
  const horizDist = Math.hypot(dx, dz);

  if (horizDist < 3.0 || horizDist > 42.0) {
    return {
      valid: false,
      grenadeType,
      velocity: { x: 0, y: 0, z: 0 },
      aimYaw: 0,
      aimPitch: 0,
      predictedLanding: { ...targetPos },
      missDistance: Infinity,
      bounces: 0,
      score: -Infinity,
      rejectionReason: 'out_of_range',
    };
  }

  const baseYaw = Math.atan2(-dx, -dz);
  const fuseSec = GRENADE_FUSE_SEC[grenadeType];
  const detonateOnGround = grenadeType === 'molotov';

  let best: PlannedGrenadeThrow | null = null;

  for (let yi = 0; yi < YAW_OFFSETS_RAD.length; yi++) {
    const yaw = baseYaw + YAW_OFFSETS_RAD[yi];
    const dirX = -Math.sin(yaw);
    const dirZ = -Math.cos(yaw);

    for (let pi = 0; pi < PITCH_CANDIDATES_RAD.length; pi++) {
      const pitch = PITCH_CANDIDATES_RAD[pi];
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      for (let si = 0; si < THROW_SPEED_CANDIDATES.length; si++) {
        const speed = THROW_SPEED_CANDIDATES[si];
        const velocity: Vec3 = {
          x: dirX * cosP * speed,
          y: sinP * speed + 1.6,
          z: dirZ * cosP * speed,
        };

        const sim = simulateGrenadeTrajectory(
          throwerEye,
          velocity,
          fuseSec,
          blocks,
          detonateOnGround,
          1 / 32,
          spatialGrid,
          bounds
        );

        const landing = sim.finalPos;
        const missDistance = Math.hypot(
          landing.x - targetPos.x,
          (landing.y - targetPos.y) * 0.85,
          landing.z - targetPos.z
        );
        if (missDistance > maxMissRadius) continue;

        // Self-safety check: never detonate lethal/flash utility right at our own feet
        const selfDist = Math.hypot(landing.x - throwerEye.x, landing.z - throwerEye.z);
        if (grenadeType !== 'smoke' && selfDist < 5.0) continue;

        // Teammate safety validation
        let teammateUnsafe = false;
        let teammatePenalty = 0;
        for (let t = 0; t < teammatePositions.length; t++) {
          const mate = teammatePositions[t];
          const dMate = Math.hypot(landing.x - mate.x, landing.z - mate.z);
          if (grenadeType === 'he' || grenadeType === 'molotov') {
            if (dMate < 5.2) {
              teammateUnsafe = true;
              break;
            }
          } else if (grenadeType === 'flash') {
            if (dMate < 11.5) {
              const mateEye = { x: mate.x, y: mate.y + 1.6, z: mate.z };
              if (hasLineOfSight(landing, mateEye, blocks, [], spatialGrid)) {
                teammateUnsafe = true;
                break;
              }
            }
          } else if (grenadeType === 'smoke') {
            if (dMate < 2.2) teammatePenalty += 2.5;
          }
        }
        if (teammateUnsafe) continue;

        // Score tactical value: accuracy + bounce preference for flash/HE + enemy proximity bonus
        let score = (maxMissRadius - missDistance) * 12 - teammatePenalty;
        if (grenadeType === 'flash' && sim.bounces >= 1 && sim.bounces <= 2) {
          score += 5.5;
        }
        for (let e = 0; e < enemyPositions.length; e++) {
          const en = enemyPositions[e];
          const dEn = Math.hypot(landing.x - en.x, landing.z - en.z);
          if (dEn < 7.5) {
            score += (7.5 - dEn) * 2.2;
          }
        }

        if (!best || score > best.score) {
          best = {
            valid: true,
            grenadeType,
            velocity,
            aimYaw: yaw,
            aimPitch: pitch,
            predictedLanding: landing,
            missDistance,
            bounces: sim.bounces,
            score,
          };
        }
      }
    }
  }

  if (best) return best;

  return {
    valid: false,
    grenadeType,
    velocity: { x: 0, y: 0, z: 0 },
    aimYaw: baseYaw,
    aimPitch: 0.2,
    predictedLanding: { ...targetPos },
    missDistance: Infinity,
    bounces: 0,
    score: -Infinity,
    rejectionReason: 'no_safe_valid_arc',
  };
}
