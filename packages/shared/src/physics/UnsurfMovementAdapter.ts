import {
  World,
  PlayerController,
  brushFromAABB,
  brushFromOrientedBox,
  DEFAULT_SETTINGS,
  type Brush,
  type LadderVolume as UnsurfLadderVolume,
  type Settings as UnsurfSettings,
  type Vec3 as UnsurfVec3,
} from '@unsurf/cs-movement';
import { KINEMATICS } from '../constants/kinematics.js';
import type { Vec3 } from '../maps/CsOfficeData.js';
import {
  COLLISION_MASK_PLAYER,
  DEFAULT_MAP_BOUNDS,
  type AABBCollider,
  type LadderVolume,
  type MapBounds,
  type PlayerInput,
  type PlayerState,
} from './KinematicPlayerController.js';

export {
  World,
  PlayerController,
  brushFromAABB,
  brushFromOrientedBox,
  DEFAULT_SETTINGS,
};
export type { Brush, UnsurfLadderVolume, UnsurfSettings, UnsurfVec3 };

/** 1 Source Hammer unit = 0.0254 meters (1 inch). */
export const METERS_PER_SOURCE_UNIT = 0.0254;
export const SOURCE_UNITS_PER_METER = 1 / METERS_PER_SOURCE_UNIT;

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;
const PERIMETER_WALL_THICKNESS_M = 2.0;
const PERIMETER_MIN_Y_M = -64.0;
const PERIMETER_MAX_Y_M = 128.0;
const SPAWN_EPSILON_UNITS = 0.0625;

export interface UnsurfMovementSnapshot extends PlayerState {
  surfing: boolean;
  surfedSinceGrounded: boolean;
  onLadder: boolean;
  stamina: number;
  lastHopQuality: 'perfect' | 'normal' | null;
  horizontalSpeedMeters: number;
  horizontalSpeedUnits: number;
  duckFrac: number;
  landPunchMeters: number;
}

export interface UnsurfWorldOptions {
  /** Include solid perimeter walls outside `bounds` (default: true). */
  includePerimeterWalls?: boolean;
  /** Optional GARAM ladder volumes to map into Source `LadderVolume` brushes. */
  ladders?: readonly LadderVolume[];
}

export function createUnsurfSettings(overrides?: Partial<UnsurfSettings>): UnsurfSettings {
  return {
    ...DEFAULT_SETTINGS,
    tickRate: KINEMATICS.FIXED_TICK_RATE,
    ...overrides,
    crosshair: {
      ...DEFAULT_SETTINGS.crosshair,
      ...overrides?.crosshair,
    },
    stamina: {
      ...DEFAULT_SETTINGS.stamina,
      ...overrides?.stamina,
    },
    perf: {
      ...DEFAULT_SETTINGS.perf,
      ...overrides?.perf,
    },
  };
}

/**
 * Converts GARAM `MapBlockCollider[]` / `AABBCollider[]` + `MapBounds` (meters)
 * into a Source-unit `@unsurf/cs-movement` `World` supporting bhop, surf,
 * airAccelerate, ladder, stamina, and duck simulation.
 */
export function buildUnsurfWorld(
  colliders: readonly AABBCollider[],
  bounds: MapBounds = DEFAULT_MAP_BOUNDS,
  options: UnsurfWorldOptions = {}
): World {
  const world = new World();
  const s = SOURCE_UNITS_PER_METER;

  for (const b of colliders) {
    if (b.collisionMask !== undefined && (b.collisionMask & COLLISION_MASK_PLAYER) === 0) {
      continue;
    }
    if (b.maxX <= b.minX || b.maxY <= b.minY || b.maxZ <= b.minZ) {
      continue;
    }
    world.solids.push(
      brushFromAABB(
        { x: b.minX * s, y: b.minY * s, z: b.minZ * s },
        { x: b.maxX * s, y: b.maxY * s, z: b.maxZ * s }
      )
    );
  }

  if (bounds.floorY !== null) {
    const floorY = bounds.floorY ?? 0;
    world.solids.push(
      brushFromAABB(
        { x: bounds.minX * s, y: (floorY - 2) * s, z: bounds.minZ * s },
        { x: bounds.maxX * s, y: floorY * s, z: bounds.maxZ * s }
      )
    );
  }

  if (options.includePerimeterWalls !== false) {
    const t = PERIMETER_WALL_THICKNESS_M;
    const minY = PERIMETER_MIN_Y_M;
    const maxY = PERIMETER_MAX_Y_M;
    const wallSpecs: Array<[number, number, number, number]> = [
      [bounds.minX - t, bounds.minX, bounds.minZ - t, bounds.maxZ + t],
      [bounds.maxX, bounds.maxX + t, bounds.minZ - t, bounds.maxZ + t],
      [bounds.minX, bounds.maxX, bounds.minZ - t, bounds.minZ],
      [bounds.minX, bounds.maxX, bounds.maxZ, bounds.maxZ + t],
    ];
    for (const [x0, x1, z0, z1] of wallSpecs) {
      world.solids.push(
        brushFromAABB(
          { x: x0 * s, y: minY * s, z: z0 * s },
          { x: x1 * s, y: maxY * s, z: z1 * s }
        )
      );
    }
  }

  if (options.ladders) {
    for (const ladder of options.ladders) {
      const brush = brushFromAABB(
        { x: ladder.minX * s, y: ladder.minY * s, z: ladder.minZ * s },
        { x: ladder.maxX * s, y: ladder.maxY * s, z: ladder.maxZ * s }
      );
      world.ladders.push({
        ...brush,
        facing: { x: ladder.normalX, y: 0, z: ladder.normalZ },
      });
    }
  }

  world.rebuildIndex();
  return world;
}

/**
 * Adapter bridging GARAM meter-space `PlayerInput` / `MapBlockCollider[]` / `MapBounds`
 * to `@unsurf/cs-movement`'s deterministic 128Hz Source `PlayerController`.
 */
export class UnsurfMovementAdapter {
  public readonly world: World;
  public readonly settings: UnsurfSettings;
  public readonly controller: PlayerController;
  public readonly bounds: MapBounds;
  private accumulatorSec = 0;

  constructor(
    colliders: readonly AABBCollider[],
    bounds: MapBounds = DEFAULT_MAP_BOUNDS,
    spawnMeters: Vec3 = { x: 0, y: bounds.floorY ?? 0, z: 0 },
    settingsOverrides?: Partial<UnsurfSettings>,
    worldOptions?: UnsurfWorldOptions
  ) {
    this.bounds = bounds;
    this.world = buildUnsurfWorld(colliders, bounds, worldOptions);
    this.settings = createUnsurfSettings(settingsOverrides);

    const spawnUnits = this.resolveFreeSpawnUnits(spawnMeters);
    this.controller = new PlayerController(this.world, this.settings, spawnUnits);
  }

  private resolveFreeSpawnUnits(posMeters: Vec3): UnsurfVec3 {
    const s = SOURCE_UNITS_PER_METER;
    const base: UnsurfVec3 = {
      x: posMeters.x * s,
      y: posMeters.y * s,
      z: posMeters.z * s,
    };
    const mins = this.controller?.mins ?? { x: -16, y: 0, z: -16 };
    const maxs = this.controller?.maxs ?? { x: 16, y: 72, z: 16 };
    if (!this.world.isPositionFree(base, mins, maxs)) {
      const nudged: UnsurfVec3 = { x: base.x, y: base.y + SPAWN_EPSILON_UNITS, z: base.z };
      if (this.world.isPositionFree(nudged, mins, maxs)) {
        return nudged;
      }
    }
    return base;
  }

  /**
   * Resets player position/velocity in GARAM meter space and radians.
   */
  public reset(x: number, y: number, z: number, yawRad = 0, pitchRad = 0): void {
    const spawnUnits = this.resolveFreeSpawnUnits({ x, y, z });
    this.controller.respawn();
    this.controller.origin.x = spawnUnits.x;
    this.controller.origin.y = spawnUnits.y;
    this.controller.origin.z = spawnUnits.z;
    this.controller.prevPos.x = spawnUnits.x;
    this.controller.prevPos.y = spawnUnits.y;
    this.controller.prevPos.z = spawnUnits.z;
    this.controller.currPos.x = spawnUnits.x;
    this.controller.currPos.y = spawnUnits.y;
    this.controller.currPos.z = spawnUnits.z;
    this.controller.yaw = yawRad * RAD_TO_DEG;
    this.controller.pitch = pitchRad * RAD_TO_DEG;
    this.accumulatorSec = 0;
  }

  /**
   * Advances exactly one physics tick (default `KINEMATICS.FIXED_DT = 1 / 128`).
   */
  public step(
    input: PlayerInput,
    dt = KINEMATICS.FIXED_DT,
    weaponMaxSpeedMetersPerSec?: number
  ): UnsurfMovementSnapshot {
    if (weaponMaxSpeedMetersPerSec !== undefined) {
      this.settings.runSpeed = weaponMaxSpeedMetersPerSec * SOURCE_UNITS_PER_METER;
    }

    this.controller.input.forward = input.forward;
    this.controller.input.back = input.backward;
    this.controller.input.left = input.left;
    this.controller.input.right = input.right;
    this.controller.input.jump = input.jump;
    this.controller.input.duck = input.crouch;
    this.controller.input.walk = input.walk;
    this.controller.yaw = input.yaw * RAD_TO_DEG;
    this.controller.pitch = input.pitch * RAD_TO_DEG;

    this.controller.tick(dt);
    return this.getSnapshot();
  }

  /**
   * Fixed-step 128Hz accumulator wrapper for variable frame deltas.
   * Returns the number of 128Hz ticks executed.
   */
  public stepFixedAccumulator(
    input: PlayerInput,
    frameDt: number,
    weaponMaxSpeedMetersPerSec?: number
  ): number {
    this.accumulatorSec += Math.min(Math.max(0, frameDt), 0.1);
    let ticks = 0;
    while (this.accumulatorSec >= KINEMATICS.FIXED_DT) {
      this.step(input, KINEMATICS.FIXED_DT, weaponMaxSpeedMetersPerSec);
      this.accumulatorSec -= KINEMATICS.FIXED_DT;
      ticks++;
    }
    return ticks;
  }

  public getState(): PlayerState {
    const m = METERS_PER_SOURCE_UNIT;
    const c = this.controller;
    return {
      x: c.origin.x * m,
      y: c.origin.y * m,
      z: c.origin.z * m,
      vx: c.velocity.x * m,
      vy: c.velocity.y * m,
      vz: c.velocity.z * m,
      yaw: c.yaw * DEG_TO_RAD,
      pitch: c.pitch * DEG_TO_RAD,
      isGrounded: c.onGround,
      isCrouching: c.ducked,
      isWalking: c.input.walk,
      currentEyeHeight: c.eyeHeight * m,
    };
  }

  public getSnapshot(): UnsurfMovementSnapshot {
    const c = this.controller;
    const base = this.getState();
    const horizontalSpeedUnits = c.horizontalSpeed;
    return {
      ...base,
      surfing: c.surfing,
      surfedSinceGrounded: c.surfedSinceGrounded,
      onLadder: c.onLadder !== null,
      stamina: c.stamina,
      lastHopQuality: c.lastHopQuality,
      horizontalSpeedUnits,
      horizontalSpeedMeters: horizontalSpeedUnits * METERS_PER_SOURCE_UNIT,
      duckFrac: c.duckFrac,
      landPunchMeters: c.landPunch * METERS_PER_SOURCE_UNIT,
    };
  }

  public getInterpolatedPosition(alpha: number): { x: number; y: number; z: number; eyeY: number } {
    const t = Math.max(0, Math.min(1, alpha));
    const m = METERS_PER_SOURCE_UNIT;
    const c = this.controller;
    const x = (c.prevPos.x + (c.currPos.x - c.prevPos.x) * t) * m;
    const y = (c.prevPos.y + (c.currPos.y - c.prevPos.y) * t) * m;
    const z = (c.prevPos.z + (c.currPos.z - c.prevPos.z) * t) * m;
    const eyeH = (c.prevEye + (c.currEye - c.prevEye) * t) * m;
    return { x, y, z, eyeY: y + eyeH };
  }
}
