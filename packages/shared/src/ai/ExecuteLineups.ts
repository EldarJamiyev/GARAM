import { WEAPONS } from '../constants/weapons.js';
import type { Vec3 } from '../maps/DeCitadelData.js';
import type { TacticalGrenadeType } from './UtilityPlanner.js';

export interface AuthoredUtilityLineup {
  id: string;
  mapId: string;
  team: 'Vanguard' | 'Syndicate';
  grenadeType: TacticalGrenadeType;
  callout: string;
  standPos: Vec3;
  targetPos: Vec3;
  maxActivationDist: number;
}

/**
 * Authored CS2 Competitive Smoke / Molotov / Flash Execute Lineups across Active Duty maps.
 */
export const AUTHORED_EXECUTE_LINEUPS: readonly AuthoredUtilityLineup[] = [
  // DE_DUST2
  {
    id: 'd2_xbox_smoke',
    mapId: 'de_dust2',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'XBOX MID',
    standPos: { x: -14, y: 0, z: 18 },
    targetPos: { x: -2, y: 1.2, z: 4 },
    maxActivationDist: 16,
  },
  {
    id: 'd2_ct_cross_smoke',
    mapId: 'de_dust2',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'CT CROSS',
    standPos: { x: 18, y: 0, z: -8 },
    targetPos: { x: 14, y: 0, z: -24 },
    maxActivationDist: 18,
  },
  {
    id: 'd2_b_doors_smoke',
    mapId: 'de_dust2',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'B DOORS',
    standPos: { x: -24, y: 0, z: -8 },
    targetPos: { x: -18, y: 0.5, z: -24 },
    maxActivationDist: 18,
  },
  {
    id: 'd2_long_corner_molly',
    mapId: 'de_dust2',
    team: 'Vanguard',
    grenadeType: 'molotov',
    callout: 'A LONG DOORS',
    standPos: { x: 24, y: 0, z: -12 },
    targetPos: { x: 26, y: 0, z: 6 },
    maxActivationDist: 18,
  },
  // DE_MIRAGE
  {
    id: 'mir_window_smoke',
    mapId: 'de_mirage',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'MID WINDOW',
    standPos: { x: -26, y: 0, z: 4 },
    targetPos: { x: 4, y: 1.4, z: 0 },
    maxActivationDist: 22,
  },
  {
    id: 'mir_stairs_smoke',
    mapId: 'de_mirage',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'A STAIRS',
    standPos: { x: -8, y: 0, z: -18 },
    targetPos: { x: 12, y: 1.2, z: -18 },
    maxActivationDist: 20,
  },
  // DE_ANUBIS
  {
    id: 'anu_mid_doors_smoke',
    mapId: 'de_anubis',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'MID DOORS',
    standPos: { x: -2, y: 0, z: 0 },
    targetPos: { x: 20, y: 0, z: 0 },
    maxActivationDist: 22,
  },
  {
    id: 'anu_connector_smoke',
    mapId: 'de_anubis',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'B CONNECTOR',
    standPos: { x: 2, y: 0, z: 26 },
    targetPos: { x: 15, y: 0, z: 11 },
    maxActivationDist: 22,
  },
  // DE_ANCIENT
  {
    id: 'anc_donut_smoke',
    mapId: 'de_ancient',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'DONUT',
    standPos: { x: 0, y: 0, z: 0 },
    targetPos: { x: 16, y: 0, z: -7 },
    maxActivationDist: 22,
  },
  {
    id: 'anc_cave_smoke',
    mapId: 'de_ancient',
    team: 'Syndicate',
    grenadeType: 'smoke',
    callout: 'CAVE',
    standPos: { x: 0, y: 0, z: 24 },
    targetPos: { x: 12, y: 0, z: 14 },
    maxActivationDist: 20,
  },
];

export function findBestAuthoredLineup(
  mapId: string,
  team: 'Vanguard' | 'Syndicate',
  botPos: Vec3,
  grenadeType: TacticalGrenadeType,
  usedIds?: ReadonlySet<string>
): AuthoredUtilityLineup | null {
  let best: AuthoredUtilityLineup | null = null;
  let bestDist = Infinity;
  for (const lu of AUTHORED_EXECUTE_LINEUPS) {
    if (lu.mapId !== mapId || lu.team !== team || lu.grenadeType !== grenadeType) continue;
    if (usedIds?.has(lu.id)) continue;
    const d = Math.hypot(botPos.x - lu.standPos.x, botPos.z - lu.standPos.z);
    if (d <= lu.maxActivationDist && d < bestDist) {
      bestDist = d;
      best = lu;
    }
  }
  return best;
}

export interface RetakeSaveInput {
  aliveDefenders: number;
  aliveAttackers: number;
  weaponId: string;
  remainingBombSec: number;
  hasDefuseKit: boolean;
  distanceToBombMeters: number;
  runSpeedMps?: number;
}

export interface RetakeSaveDecision {
  shouldSave: boolean;
  reason?: 'time_impossible' | 'low_odds_high_value';
}

/**
 * CS2 Pro Retake Save IQ:
 * Evaluates whether a surviving CT defender should save an expensive rifle/AWP
 * rather than donating it into an unwinnable 1v3+ retake or mathematically impossible defuse timer.
 */
export function evaluateRetakeSaveDecision(input: RetakeSaveInput): RetakeSaveDecision {
  const reqDefuseSec = input.hasDefuseKit ? 5.0 : 10.0;
  const speed = Math.max(3.5, input.runSpeedMps ?? 5.4);
  const minTravelSec = Math.max(0, (input.distanceToBombMeters - 2.4) / speed);

  if (input.remainingBombSec < reqDefuseSec + minTravelSec * 0.85) {
    return { shouldSave: true, reason: 'time_impossible' };
  }

  const wpPrice = WEAPONS[input.weaponId]?.price ?? 0;
  if (
    input.aliveDefenders === 1 &&
    input.aliveAttackers >= 3 &&
    wpPrice >= 2700 &&
    input.remainingBombSec < 24.0
  ) {
    return { shouldSave: true, reason: 'low_odds_high_value' };
  }

  return { shouldSave: false };
}

export interface FriendlyDropCandidate {
  id: string;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  isDead: boolean;
  cash?: number;
  weaponId?: string;
}

/**
 * Selects the best living teammate bot to drop a primary rifle for a human teammate during Freeze Time.
 */
export function selectBotForTeammateWeaponDrop(
  bots: readonly FriendlyDropCandidate[],
  requesterTeam: 'Vanguard' | 'Syndicate'
): { botId: string; dropWeaponId: string; cost: number } | null {
  const dropWeaponId = requesterTeam === 'Vanguard' ? 'm4a4' : 'garam-47';
  const cost = WEAPONS[dropWeaponId]?.price ?? 2900;

  let best: FriendlyDropCandidate | null = null;
  let bestCash = -1;
  for (const b of bots) {
    if (b.isDead || b.team !== requesterTeam) continue;
    const effectiveCash = b.cash ?? 4500;
    if (effectiveCash >= cost && effectiveCash > bestCash) {
      bestCash = effectiveCash;
      best = b;
    }
  }
  if (!best) return null;
  return { botId: best.id, dropWeaponId, cost };
}
