import type { Vec3 } from '../maps/DeCitadelData.js';

function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Computes human-like minimum-jerk (5th-order polynomial bell velocity profile) aim interpolation.
 * Progress `tau` in [0..1] maps to smooth acceleration and zero-overshoot settle on target.
 */
export function computeMinimumJerkAimStep(
  currentYaw: number,
  currentPitch: number,
  targetYaw: number,
  targetPitch: number,
  progressTau: number,
  dt: number
): { yaw: number; pitch: number } {
  const tau = Math.max(0, Math.min(1, progressTau));
  // Quintic minimum-jerk basis: 10*tau^3 - 15*tau^4 + 6*tau^5
  const s = tau * tau * tau * (10 + tau * (-15 + 6 * tau));
  const blend = Math.max(s, Math.min(1, dt * 10));

  const dYaw = normalizeAngleRad(targetYaw - currentYaw);
  const dPitch = targetPitch - currentPitch;

  const nextYaw = normalizeAngleRad(currentYaw + dYaw * blend);
  const maxPitch = Math.PI * 0.48;
  const nextPitch = Math.max(-maxPitch, Math.min(maxPitch, currentPitch + dPitch * blend));
  return { yaw: nextYaw, pitch: nextPitch };
}

/**
 * Evaluates whether a human-grade bot reacts and turns 180 deg away from a visible flashbang.
 * Simulates realistic human reaction latency (default 140ms after flash appears in FOV).
 */
export function evaluateFlashTurnReaction(
  botPos: Vec3,
  botYaw: number,
  flashPos: Vec3,
  flashAgeMs: number,
  reactionLatencyMs = 140
): { shouldTurn: boolean; dodgeYaw: number } {
  if (flashAgeMs < reactionLatencyMs || flashAgeMs > 1800) {
    return { shouldTurn: false, dodgeYaw: botYaw };
  }
  const dx = flashPos.x - botPos.x;
  const dz = flashPos.z - botPos.z;
  const distSq = dx * dx + dz * dz;
  if (distSq < 0.25 || distSq > 900) {
    return { shouldTurn: false, dodgeYaw: botYaw };
  }
  const fwdX = -Math.sin(botYaw);
  const fwdZ = -Math.cos(botYaw);
  const dist = Math.sqrt(distSq);
  const dot = (fwdX * dx + fwdZ * dz) / dist;
  if (dot < 0.35) {
    return { shouldTurn: false, dodgeYaw: botYaw };
  }
  // Turn away (180 degrees from flash bearing)
  const flashYaw = Math.atan2(-dx, -dz);
  return {
    shouldTurn: true,
    dodgeYaw: normalizeAngleRad(flashYaw + Math.PI),
  };
}

export type TeamEcoCall = 'FULL_BUY' | 'FORCE_BUY' | 'HALF_BUY' | 'ECO_SAVE';

export function evaluateTeamEconomyConsensus(
  memberCash: readonly number[],
  consecutiveLosses: number,
  isMatchPoint = false
): TeamEcoCall {
  if (memberCash.length === 0) return 'ECO_SAVE';
  const avgCash = memberCash.reduce((sum, c) => sum + c, 0) / memberCash.length;
  const rifleCapableCount = memberCash.filter((c) => c >= 3900).length;

  if (rifleCapableCount >= Math.ceil(memberCash.length * 0.6) || avgCash >= 4100) {
    return 'FULL_BUY';
  }
  if (isMatchPoint || (consecutiveLosses >= 3 && avgCash >= 2400)) {
    return 'FORCE_BUY';
  }
  if (avgCash >= 2700 && memberCash.every((c) => c >= 2000)) {
    return 'HALF_BUY';
  }
  return 'ECO_SAVE';
}

export interface CrossfirePostAssignment {
  memberId: string;
  anchorPos: Vec3;
  watchYaw: number;
}

/**
 * Distributes surviving team members across non-overlapping >= 65 deg crossfire angles around a bombsite.
 */
export function assignPostPlantCrossfireAngles(
  siteCenter: Vec3,
  memberIds: readonly string[],
  radius = 5.4
): CrossfirePostAssignment[] {
  if (memberIds.length === 0) return [];
  const stepRad = Math.max((Math.PI * 2) / Math.max(1, memberIds.length), (65 * Math.PI) / 180);
  return memberIds.map((memberId, idx) => {
    const angle = idx * stepRad + 0.35;
    const ax = siteCenter.x + Math.cos(angle) * radius;
    const az = siteCenter.z + Math.sin(angle) * radius;
    // Aim inward + slight crossfire offset across site center
    const watchYaw = Math.atan2(siteCenter.x - ax, siteCenter.z - az);
    return {
      memberId,
      anchorPos: { x: ax, y: siteCenter.y, z: az },
      watchYaw: normalizeAngleRad(watchYaw),
    };
  });
}
