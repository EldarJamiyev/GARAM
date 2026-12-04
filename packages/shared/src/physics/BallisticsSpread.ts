import { KINEMATICS } from '../constants/kinematics.js';
import { WeaponDef } from '../constants/weapons.js';
import type { SurfaceMaterial } from '../maps/CsOfficeData.js';
import {
  applyArmorDamage,
  hitRegionMultiplier,
  penetrate,
  rangeDamage,
  RecoilRandom,
  type BulletMaterial,
  type HitRegion,
} from '../compat/Cs2goSimulation.js';
import { computeSpreadRayDirection, type HitZone, type Vec3 } from './RaycastEngine.js';

/**
 * Deterministic 32-bit PRNG (Mulberry32) shared between authoritative server and client.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Source-engine Park-Miller + 32-entry shuffle PRNG powered by CS2GO's `RecoilRandom`.
 */
export function createCs2goRecoilPrng(seed: number): () => number {
  const rng = new RecoilRandom(seed);
  return () => rng.next();
}

export function toCs2goBulletMaterial(material: SurfaceMaterial): BulletMaterial {
  switch (material) {
    case 'CONCRETE':
    case 'TILE':
      return 'concrete';
    case 'METAL_SHEET':
    case 'VENT_DUCT':
      return 'metal';
    case 'GLASS':
      return 'glass';
    case 'WOOD_THIN':
    case 'DRYWALL':
    case 'SNOW':
    case 'DIRT':
      return 'wood';
  }
}

export function toCs2goHitRegion(zone: HitZone): HitRegion {
  switch (zone) {
    case 'HEAD':
      return 'head';
    case 'CHEST':
      return 'chest';
    case 'STOMACH':
      return 'stomach';
    case 'ARMS':
      return 'arm';
    case 'LEGS':
      return 'leg';
  }
}

export function computeCs2goRangeDamage(
  baseDamage: number,
  distanceMeters: number,
  rangeModifier: number
): number {
  return rangeDamage(baseDamage, distanceMeters, rangeModifier);
}

export function computeCs2goWallPenetration(
  damage: number,
  penetrationPower: number,
  thicknessMeters: number,
  material: BulletMaterial | SurfaceMaterial
): number {
  const cs2goMat: BulletMaterial =
    material === 'flesh' ||
    material === 'wood' ||
    material === 'metal' ||
    material === 'concrete' ||
    material === 'glass'
      ? material
      : toCs2goBulletMaterial(material);
  return penetrate(damage, penetrationPower, thicknessMeters, cs2goMat);
}

export function computeCs2goArmorMitigation(
  damage: number,
  region: HitRegion | HitZone,
  armor: number,
  hasHelmet: boolean,
  armorRatio: number
): { healthDamage: number; armorDamage: number; armor: number } {
  const cs2goRegion: HitRegion =
    region === 'head' ||
    region === 'chest' ||
    region === 'stomach' ||
    region === 'arm' ||
    region === 'leg'
      ? region
      : toCs2goHitRegion(region);
  return applyArmorDamage(damage, cs2goRegion, armor, hasHelmet, armorRatio);
}

export interface Cs2goShotDamageInput {
  baseDamage: number;
  distanceMeters: number;
  rangeModifier: number;
  region: HitRegion | HitZone;
  headMultiplier?: number;
  armor: number;
  hasHelmet: boolean;
  armorRatio: number;
  barrier?: {
    thicknessMeters: number;
    material: BulletMaterial | SurfaceMaterial;
    penetrationPower: number;
  };
}

export interface Cs2goShotDamageResult {
  rangedDamage: number;
  postBarrierDamage: number;
  postRegionDamage: number;
  healthDamage: number;
  armorDamage: number;
  remainingArmor: number;
}

/**
 * Evaluates full CS2GO ballistic damage chain (`rangeDamage` -> `penetrate` ->
 * `hitRegionMultiplier` -> `applyArmorDamage`) using unmodified CS2GO simulation rules.
 */
export function evaluateCs2goShotDamage(input: Cs2goShotDamageInput): Cs2goShotDamageResult {
  const rangedDamage = rangeDamage(
    input.baseDamage,
    input.distanceMeters,
    input.rangeModifier
  );
  const postBarrierDamage = input.barrier
    ? computeCs2goWallPenetration(
        rangedDamage,
        input.barrier.penetrationPower,
        input.barrier.thicknessMeters,
        input.barrier.material
      )
    : rangedDamage;

  const region: HitRegion =
    input.region === 'head' ||
    input.region === 'chest' ||
    input.region === 'stomach' ||
    input.region === 'arm' ||
    input.region === 'leg'
      ? input.region
      : toCs2goHitRegion(input.region);

  const postRegionDamage =
    postBarrierDamage * hitRegionMultiplier(region, input.headMultiplier);
  const armored = applyArmorDamage(
    postRegionDamage,
    region,
    input.armor,
    input.hasHelmet,
    input.armorRatio
  );

  return {
    rangedDamage,
    postBarrierDamage,
    postRegionDamage,
    healthDamage: armored.healthDamage,
    armorDamage: armored.armorDamage,
    remainingArmor: armored.armor,
  };
}

/**
 * Retained per-owned-weapon accuracy state (ported from 3kh0/cs2go WeaponAccuracy).
 * Stores firing/landing inaccuracy penalty across holster/quick-switch so recovery is
 * never erased prematurely while preserving 0.0 spread once fully recovered and stationary.
 */
export interface WeaponAccuracyState {
  penalty: number;
}

export function createWeaponAccuracyState(): WeaponAccuracyState {
  return { penalty: 0 };
}

export function advanceWeaponAccuracyState(
  state: WeaponAccuracyState,
  weapon: WeaponDef,
  dt: number,
  isGrounded: boolean,
  isCrouching: boolean
): void {
  if (!(dt > 0) || state.penalty <= 0) return;
  const baseRecovery = isCrouching
    ? weapon.recoveryTimeCrouch || 0.28
    : weapon.recoveryTimeStand || 0.35;
  const recoverySec = isGrounded ? baseRecovery : baseRecovery * 4;
  if (recoverySec <= 0) {
    state.penalty = 0;
    return;
  }
  state.penalty *= Math.exp((-Math.LN10 * dt) / recoverySec);
  if (state.penalty < 1e-6) state.penalty = 0;
}

export function applyFiringAccuracyPenalty(
  state: WeaponAccuracyState,
  weapon: WeaponDef,
  isCrouching: boolean
): void {
  const scale = isCrouching ? weapon.crouchSpreadMultiplier : 1.0;
  state.penalty = Math.min(0.25, state.penalty + weapon.inaccuracyFire * scale * 0.65);
}

export function applyLandingAccuracyPenalty(
  state: WeaponAccuracyState,
  weapon: WeaponDef,
  downwardSpeedMps: number
): void {
  if (downwardSpeedMps <= 1.5) return;
  const landing = Math.min(0.18, ((downwardSpeedMps - 1.5) / 8.0) * weapon.inaccuracyJump * 0.45);
  state.penalty = Math.min(0.25, state.penalty + landing);
}

/**
 * Computes exact angular spread radius (in radians) matching CS2 counter-strafing rules.
 * Stationary grounded rifles & scoped snipers have 0.0 first-shot inaccuracy.
 */
export function computeWeaponSpread(
  weapon: WeaponDef,
  horizontalSpeed: number,
  isGrounded: boolean,
  isCrouching: boolean,
  isScoped: boolean,
  consecutiveShots: number,
  retainedPenalty = 0
): number {
  let spread = weapon.baseSpread + Math.max(0, retainedPenalty);

  // Unscoped sniper hipfire penalty
  if (weapon.category === 'sniper' && !isScoped) {
    spread += 0.075;
  }

  // Movement inaccuracy (zero when stationary / counter-strafed <= 0.38 m/s)
  if (horizontalSpeed > KINEMATICS.PINPOINT_ACCURACY_THRESHOLD) {
    const moveFactor = Math.min(1.5, horizontalSpeed / Math.max(0.1, weapon.movementSpeed));
    spread += moveFactor * weapon.inaccuracyMove;
  }

  // Airborne penalty
  if (!isGrounded) {
    spread += weapon.inaccuracyJump;
  }

  // Consecutive shot firing bloom (0 on first shot)
  if (consecutiveShots > 0) {
    spread += Math.min(6, consecutiveShots) * weapon.inaccuracyFire;
  }

  // Crouching tightens bloom without eliminating airborne inaccuracy
  if (isCrouching && isGrounded) {
    spread *= weapon.crouchSpreadMultiplier;
  }

  return Math.max(0, spread);
}

export interface DeterministicShotResult {
  direction: Vec3;
  spread: number;
  recoilPitchRad: number;
  recoilYawRad: number;
}

/**
 * Computes deterministic shot ray direction from aim angles, spray pattern index,
 * movement/stance spread, and a shared shot seed.
 */
export function computeDeterministicShotDirection(
  yaw: number,
  pitch: number,
  weapon: WeaponDef,
  horizontalSpeed: number,
  isGrounded: boolean,
  isCrouching: boolean,
  isScoped: boolean,
  consecutiveShots: number,
  shotSeed: number
): DeterministicShotResult {
  const spread = computeWeaponSpread(
    weapon,
    horizontalSpeed,
    isGrounded,
    isCrouching,
    isScoped,
    consecutiveShots
  );

  // Deterministic spray pattern offset (sprayPattern[0] is strictly [0, 0])
  let recoilPitchRad = 0;
  let recoilYawRad = 0;
  if (weapon.sprayPattern.length > 0 && consecutiveShots > 0) {
    const idx = Math.min(consecutiveShots, weapon.sprayPattern.length - 1);
    const [pitchDeg, yawDeg] = weapon.sprayPattern[idx];
    const degToRad = Math.PI / 180;
    const crouchScale = isCrouching && isGrounded ? weapon.crouchSpreadMultiplier : 1.0;
    recoilPitchRad = pitchDeg * degToRad * crouchScale;
    recoilYawRad = yawDeg * degToRad * crouchScale;
  }

  let sx = 0;
  let sy = 0;
  if (spread > 1e-6) {
    const rand = mulberry32(shotSeed);
    // Uniform distribution inside disk of radius `spread`
    const angle = rand() * Math.PI * 2;
    const radius = Math.sqrt(rand()) * spread;
    sx = Math.cos(angle) * radius;
    sy = Math.sin(angle) * radius;
  }

  const effectivePitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, pitch + recoilPitchRad));
  const effectiveYaw = yaw + recoilYawRad;

  const direction = computeSpreadRayDirection(effectiveYaw, effectivePitch, sx, sy);

  return {
    direction,
    spread,
    recoilPitchRad,
    recoilYawRad,
  };
}
