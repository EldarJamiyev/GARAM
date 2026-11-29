import type { Vec3 } from '../maps/DeCitadelData.js';
import { WEAPONS, type WeaponDef } from '../constants/weapons.js';
import type { BotFiringPolicy } from './BotProfiles.js';
import type { TargetMemoryEntry } from './SensoryMemory.js';

export interface ThreatCandidate {
  targetId: string;
  position: Vec3;
  health: number;
  weaponId?: string;
  isVisible: boolean;
  reactionReady: boolean;
  /** Dot product of enemy forward vector toward our bot (-1..1) */
  enemyFacingDot: number;
  /** Seconds since this target damaged us (Infinity if never) */
  recentDamageAgeSec: number;
  /** Whether enemy is planting/defusing or carrying bomb/hostage */
  isObjectiveActor: boolean;
  /** Number of teammates already engaging this target */
  teammateClaimCount: number;
  memory?: TargetMemoryEntry;
}

export interface ScoredThreat {
  candidate: ThreatCandidate;
  score: number;
  distance: number;
}

/**
 * Multi-factor competitive target prioritization:
 * prioritizes immediate lethal threats (close, visible, aiming at us, recently damaged us,
 * high-danger weapon, objective actors) while softly deconflicting duplicate teammate focus.
 */
export function scoreTargetThreat(
  botPos: Vec3,
  candidate: ThreatCandidate,
  currentTargetId?: string | null
): ScoredThreat {
  const distance = Math.hypot(
    candidate.position.x - botPos.x,
    (candidate.position.y - botPos.y) * 0.7,
    candidate.position.z - botPos.z
  );

  let score = 0;

  // Visibility and reaction readiness dominate immediate lethal choices
  if (candidate.isVisible) {
    score += candidate.reactionReady ? 65 : 34;
  } else {
    score += (candidate.memory?.confidence ?? 0.2) * 18;
  }

  // Distance urgency (close threats kill faster)
  score += Math.max(0, 48 - distance * 1.15);

  // Weapon threat weight derived from actual WEAPONS registry
  const wDef = candidate.weaponId ? WEAPONS[candidate.weaponId] : undefined;
  if (wDef) {
    if (wDef.category === 'sniper') score += 22;
    else if (wDef.category === 'rifle') score += 16;
    else if (wDef.category === 'shotgun' && distance < 12) score += 24;
    else if (wDef.category === 'smg' && distance < 16) score += 14;
    else if (wDef.category === 'pistol') score += 7;
  }

  // Enemy actively aiming toward us
  if (candidate.enemyFacingDot > 0.75) {
    score += 20 * ((candidate.enemyFacingDot - 0.75) / 0.25);
  }

  // Recently damaged us -> strong retaliatory priority
  if (candidate.recentDamageAgeSec < 2.8) {
    score += 26 * (1 - candidate.recentDamageAgeSec / 2.8);
  }

  // Objective actors (planter/defuser/carrier)
  if (candidate.isObjectiveActor) {
    score += 24;
  }

  // Low-HP kill confirmation
  if (candidate.health > 0 && candidate.health <= 35) {
    score += 12;
  }

  // Target hysteresis to avoid jittery target flipping
  if (currentTargetId && candidate.targetId === currentTargetId) {
    score += 9;
  }

  // Soft squad target deconfliction (do not leave a threat unengaged, just prefer spreading fire)
  if (candidate.teammateClaimCount > 0 && distance > 9) {
    score -= Math.min(18, candidate.teammateClaimCount * 7.5);
  }

  return { candidate, score, distance };
}

export interface RecoilCompensationResult {
  pitchCompRad: number;
  yawCompRad: number;
  /** Residual recoil dispersion still affecting bullet flight */
  residualErrorRad: number;
}

/**
 * Computes human-imperfect recoil compensation strictly from WEAPONS[weaponId].sprayPattern.
 */
export function computeWeaponRecoilCompensation(
  weaponId: string,
  shotIndex: number,
  aimStability: number,
  isCrouching: boolean
): RecoilCompensationResult {
  const def: WeaponDef | undefined = WEAPONS[weaponId];
  if (!def || !def.sprayPattern || def.sprayPattern.length === 0 || shotIndex <= 0) {
    return { pitchCompRad: 0, yawCompRad: 0, residualErrorRad: 0 };
  }

  const idx = Math.min(shotIndex, def.sprayPattern.length - 1);
  const [pitchDeg, yawDeg] = def.sprayPattern[idx];
  const crouchMult = isCrouching ? def.crouchSpreadMultiplier : 1.0;

  // Higher aimStability (0..100) compensates a higher fraction of the true spray curve
  const compEfficiency = Math.max(0.28, Math.min(0.92, 0.28 + (aimStability / 100) * 0.64));
  const degToRad = Math.PI / 180;

  const targetPitchRad = pitchDeg * crouchMult * degToRad;
  const targetYawRad = yawDeg * crouchMult * degToRad;

  const pitchCompRad = -targetPitchRad * compEfficiency;
  const yawCompRad = -targetYawRad * compEfficiency;
  const residualErrorRad =
    Math.hypot(targetPitchRad * (1 - compEfficiency), targetYawRad * (1 - compEfficiency));

  return { pitchCompRad, yawCompRad, residualErrorRad };
}

export interface WeaponDisciplineInput {
  weaponId: string;
  distance: number;
  horizontalSpeedMps: number;
  aimErrorDeg: number;
  consecutiveShots: number;
  timeSinceLastShotSec: number;
  isBlinded: boolean;
  reactionReady: boolean;
  hasFriendlyInLine: boolean;
  ammoInMag: number;
  isReloading: boolean;
  isScoped: boolean;
  skill: number;
  firingPolicy?: BotFiringPolicy;
}

export interface WeaponDisciplineDecision {
  shouldFire: boolean;
  shouldCounterStrafe: boolean;
  shouldScope: boolean;
  shouldRepositionAfterShot: boolean;
  shouldCrouch: boolean;
  preferredBurstLength: number;
  recommendedPauseSec: number;
}

/**
 * Weapon-class-specific combat firing discipline directly parameterized by WEAPONS[weaponId]:
 * - Snipers: scope + stationary shot + post-shot reposition during bolt cycle.
 * - Rifles: counter-strafe accuracy gating + range-aware tap/burst/spray control.
 * - Shotguns: close-range lethal windows + shell economy discipline.
 * - SMGs: aggressive close-mid mobility permitted within inaccuracyMove tolerances.
 * - Pistols: crisp semi-auto reset cadence.
 * - Respects firingPolicy === 'harmless' cleanly.
 */
export function evaluateWeaponFiringDiscipline(
  input: WeaponDisciplineInput
): WeaponDisciplineDecision {
  const def = WEAPONS[input.weaponId] ?? WEAPONS['garam-47'];
  const policy = input.firingPolicy ?? 'combat';

  if (
    policy === 'harmless' ||
    input.isBlinded ||
    !input.reactionReady ||
    input.isReloading ||
    input.ammoInMag <= 0 ||
    input.hasFriendlyInLine
  ) {
    return {
      shouldFire: false,
      shouldCounterStrafe: false,
      shouldScope: def.category === 'sniper' && input.distance > 11 && !input.isReloading,
      shouldRepositionAfterShot: false,
      shouldCrouch: false,
      preferredBurstLength: 1,
      recommendedPauseSec: 0.2,
    };
  }

  const rpmIntervalSec = 60 / Math.max(30, def.fireRateRpm);
  const fireRateReady = input.timeSinceLastShotSec >= rpmIntervalSec;
  const skill01 = Math.max(0, Math.min(1, input.skill / 100));

  // Weapon-specific movement speed tolerance derived from WEAPONS.inaccuracyMove
  let maxAccurateSpeed = 0.52;
  let maxAimErrDeg = 5.5 + (1 - skill01) * 5.0;
  let preferredBurstLength = 4;
  let recommendedPauseSec = def.recoveryTimeStand * 0.72;
  let shouldScope = false;
  let shouldRepositionAfterShot = false;
  let shouldCrouch = false;

  if (def.category === 'sniper') {
    maxAccurateSpeed = 0.28;
    maxAimErrDeg = 2.6 + (1 - skill01) * 2.2;
    preferredBurstLength = 1;
    recommendedPauseSec = Math.max(0.85, rpmIntervalSec);
    shouldScope = input.distance > 9.5;
    shouldRepositionAfterShot = input.timeSinceLastShotSec < rpmIntervalSec * 0.85 && input.consecutiveShots > 0;
  } else if (def.category === 'shotgun') {
    maxAccurateSpeed = 3.6;
    maxAimErrDeg = 10.5 + (1 - skill01) * 4.5;
    preferredBurstLength = 1;
    recommendedPauseSec = rpmIntervalSec;
    if (input.distance > 22) {
      return {
        shouldFire: false,
        shouldCounterStrafe: false,
        shouldScope: false,
        shouldRepositionAfterShot: false,
        shouldCrouch: false,
        preferredBurstLength: 1,
        recommendedPauseSec: 0.25,
      };
    }
  } else if (def.category === 'smg') {
    maxAccurateSpeed = input.distance < 13 ? 4.4 : 1.65;
    maxAimErrDeg = input.distance < 12 ? 9.5 : 6.0;
    preferredBurstLength = input.distance < 14 ? 7 : 4;
    recommendedPauseSec = def.recoveryTimeStand * 0.65;
  } else if (def.category === 'pistol') {
    maxAccurateSpeed = input.distance < 10 ? 2.6 : 0.85;
    maxAimErrDeg = 5.2 + (1 - skill01) * 4.2;
    preferredBurstLength = def.id === 'desert-eagle' ? 1 : 2;
    recommendedPauseSec = def.id === 'desert-eagle' ? 0.34 : 0.20;
  } else {
    // Rifles
    const moveToleranceScale = Math.max(0.5, 0.045 / Math.max(0.015, def.inaccuracyMove));
    maxAccurateSpeed = input.distance < 8 ? 2.2 : 0.58 * moveToleranceScale;
    if (input.distance > 26) {
      preferredBurstLength = 2;
      maxAimErrDeg = 3.8 + (1 - skill01) * 2.8;
      recommendedPauseSec = def.recoveryTimeStand * 0.85;
    } else if (input.distance > 14) {
      preferredBurstLength = 4;
      maxAimErrDeg = 5.2 + (1 - skill01) * 3.8;
      recommendedPauseSec = def.recoveryTimeStand * 0.72;
      shouldCrouch = input.consecutiveShots >= 2 && skill01 >= 0.6;
    } else {
      preferredBurstLength = 7;
      maxAimErrDeg = 8.2 + (1 - skill01) * 4.2;
      recommendedPauseSec = def.recoveryTimeStand * 0.58;
      shouldCrouch = input.consecutiveShots >= 3 && skill01 >= 0.55;
    }
  }

  const movingTooFast = input.horizontalSpeedMps > maxAccurateSpeed;
  const burstExhausted = input.consecutiveShots >= preferredBurstLength;
  const needsScopeWait = shouldScope && !input.isScoped && input.distance > 14;

  const shouldFire =
    fireRateReady &&
    !movingTooFast &&
    !burstExhausted &&
    !needsScopeWait &&
    input.aimErrorDeg <= maxAimErrDeg;

  const shouldCounterStrafe =
    movingTooFast &&
    input.aimErrorDeg <= maxAimErrDeg * 2.2 &&
    (def.category === 'rifle' || def.category === 'sniper' || def.id === 'desert-eagle');

  return {
    shouldFire,
    shouldCounterStrafe,
    shouldScope,
    shouldRepositionAfterShot,
    shouldCrouch,
    preferredBurstLength,
    recommendedPauseSec,
  };
}

export interface CounterStrafeInputResult {
  forward: number;
  right: number;
  isBraking: boolean;
}

/**
 * Converts desired world-space movement (or counter-strafe braking impulse) into
 * local forward/right inputs for KinematicPlayerController using real horizontal velocity.
 */
export function computeCounterStrafeInput(
  velX: number,
  velZ: number,
  yaw: number,
  desiredWorldDirX: number,
  desiredWorldDirZ: number,
  shouldBrake: boolean
): CounterStrafeInputResult {
  // Three.js / KinematicPlayerController convention:
  // forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw))
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);

  const speed = Math.hypot(velX, velZ);
  if (shouldBrake) {
    if (speed <= 0.25) {
      return { forward: 0, right: 0, isBraking: false };
    }
    const oppX = -velX / speed;
    const oppZ = -velZ / speed;
    return {
      forward: Math.max(-1, Math.min(1, oppX * fwdX + oppZ * fwdZ)),
      right: Math.max(-1, Math.min(1, oppX * rightX + oppZ * rightZ)),
      isBraking: true,
    };
  }

  const len = Math.hypot(desiredWorldDirX, desiredWorldDirZ);
  if (len < 1e-4) {
    return { forward: 0, right: 0, isBraking: false };
  }
  const dx = desiredWorldDirX / len;
  const dz = desiredWorldDirZ / len;
  return {
    forward: Math.max(-1, Math.min(1, dx * fwdX + dz * fwdZ)),
    right: Math.max(-1, Math.min(1, dx * rightX + dz * rightZ)),
    isBraking: false,
  };
}
