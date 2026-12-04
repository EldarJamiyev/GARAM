export {
  // Damage & armor rules
  hitRegion,
  hitRegionMultiplier,
  applyArmorDamage,
  friendlyFireScale,
  // Ballistics & penetration
  SOURCE_UNITS_PER_METER,
  ballistics,
  rangeDamage,
  penetrate,
  // Recoil & Park-Miller PRNG
  recoilParameters,
  RECOIL_VIEW_SCALE,
  RecoilRandom,
  createAimPunch,
  createWeaponRecoil,
  recoilImpulse,
  applyWeaponRecoil,
  advanceAimPunch,
  advanceWeaponRecoil,
  // Accuracy & spread recovery
  accuracyParameters,
  accuracyDefaults,
  accuracyRecovery,
  createWeaponAccuracy,
  advanceWeaponAccuracy,
  applyFiringInaccuracy,
  applyLandingInaccuracy,
  airborneInaccuracy,
  weaponInaccuracy,
  spreadOffset,
  spreadRadiusSample,
  weaponShotSpread,
  // Actor collision & stacking
  actorSupport,
  slideActors,
  actorLanding,
  actorCeiling,
  actorCarry,
  // Baked C4 bomb damage
  BakedBombDamage,
  groundCorrectedBombSample,
  // Source movement constants, weapons catalog & armory
  SOURCE_UNIT,
  WEAPON_ANIMATION_RATE,
  movement,
  limitJumpSpeed,
  fallStep,
  blocked,
  accelerate,
  weaponIcons,
  weaponSlot,
  weapons,
  reloadMagazine,
  isKnife,
  knifeDefinitions,
  // Types
  type HitRegion,
  type BulletMaterial,
  type Cs2goVec3,
  type KnifeDefinition,
  type Wall,
  type ActorHull,
  type Cs2goWeaponEntry,
  type Cs2goBallisticsEntry,
  type Cs2goRecoilParameter,
  type Cs2goAccuracyParameter,
  type Cs2goAccuracyDefaults,
  type AimPunch,
  type WeaponRecoilState,
  type RecoilImpulse,
  type WeaponAccuracy,
  type AccuracyPose,
  type BombFieldHit,
} from './vendor-cs2go-sim.mjs';

import { weapons, type Cs2goWeaponEntry } from './vendor-cs2go-sim.mjs';

/**
 * Looks up a genuine CS2GO weapon definition by numeric inventory ID or slug.
 */
export function findCs2goWeapon(idOrSlug: number | string): Cs2goWeaponEntry | undefined {
  if (typeof idOrSlug === 'number') {
    return weapons[idOrSlug];
  }
  return weapons.find((w) => w.slug === idOrSlug);
}
