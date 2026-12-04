import type { MapId } from '../maps/MapRegistry.js';

export const PREMIER_ACTIVE_DUTY_POOL: readonly MapId[] = [
  'de_dust2',
  'de_mirage',
  'de_inferno',
  'de_nuke',
  'de_vertigo',
  'de_anubis',
  'de_ancient',
];

export type VetoPhase =
  | 'TEAM_A_BAN_2'
  | 'TEAM_B_BAN_3'
  | 'TEAM_A_BAN_1'
  | 'TEAM_B_PICK_SIDE'
  | 'COMPLETE';

export interface PremierVetoState {
  phase: VetoPhase;
  remainingMaps: MapId[];
  bannedMaps: Array<{ mapId: MapId; byTeam: 'A' | 'B' }>;
  selectedMap: MapId | null;
  teamAStartingFaction: 'Vanguard' | 'Syndicate' | null;
  bansRemainingInStep: number;
}

export function createPremierVetoSession(
  pool: readonly MapId[] = PREMIER_ACTIVE_DUTY_POOL
): PremierVetoState {
  return {
    phase: 'TEAM_A_BAN_2',
    remainingMaps: [...pool],
    bannedMaps: [],
    selectedMap: null,
    teamAStartingFaction: null,
    bansRemainingInStep: 2,
  };
}

/**
 * Advances CS2 Premier Pick/Ban Map Veto:
 * Team A bans 2 -> Team B bans 3 -> Team A bans 1 -> Last map selected -> Team B picks starting side.
 */
export function applyPremierBan(
  state: PremierVetoState,
  team: 'A' | 'B',
  mapId: MapId
): boolean {
  if (state.phase === 'COMPLETE' || state.phase === 'TEAM_B_PICK_SIDE') return false;
  const expectedTeam = state.phase === 'TEAM_B_BAN_3' ? 'B' : 'A';
  if (team !== expectedTeam) return false;
  const idx = state.remainingMaps.indexOf(mapId);
  if (idx < 0 || state.remainingMaps.length <= 1) return false;

  state.remainingMaps.splice(idx, 1);
  state.bannedMaps.push({ mapId, byTeam: team });
  state.bansRemainingInStep--;

  if (state.bansRemainingInStep <= 0) {
    if (state.phase === 'TEAM_A_BAN_2') {
      state.phase = 'TEAM_B_BAN_3';
      state.bansRemainingInStep = Math.min(3, state.remainingMaps.length - 1);
    } else if (state.phase === 'TEAM_B_BAN_3') {
      state.phase = 'TEAM_A_BAN_1';
      state.bansRemainingInStep = Math.min(1, state.remainingMaps.length - 1);
    } else if (state.phase === 'TEAM_A_BAN_1') {
      state.selectedMap = state.remainingMaps[0] ?? 'de_dust2';
      state.phase = 'TEAM_B_PICK_SIDE';
      state.bansRemainingInStep = 0;
    }
  }
  return true;
}

export function applyPremierSidePick(
  state: PremierVetoState,
  teamBPickedFaction: 'Vanguard' | 'Syndicate'
): boolean {
  if (state.phase !== 'TEAM_B_PICK_SIDE') return false;
  state.teamAStartingFaction = teamBPickedFaction === 'Vanguard' ? 'Syndicate' : 'Vanguard';
  state.phase = 'COMPLETE';
  return true;
}

export interface CsRatingTierVisual {
  tierName: string;
  colorHex: string;
}

export function getCsRatingTierVisual(csr: number): CsRatingTierVisual {
  if (csr >= 30000) return { tierName: 'Gold (World Elite)', colorHex: '#eab308' };
  if (csr >= 25000) return { tierName: 'Red (Covert)', colorHex: '#ef4444' };
  if (csr >= 20000) return { tierName: 'Pink (Classified)', colorHex: '#ec4899' };
  if (csr >= 15000) return { tierName: 'Purple (Restricted)', colorHex: '#a855f7' };
  if (csr >= 10000) return { tierName: 'Blue (Mil-Spec)', colorHex: '#3b82f6' };
  if (csr >= 5000) return { tierName: 'Light Blue (Industrial)', colorHex: '#38bdf8' };
  return { tierName: 'Grey (Consumer)', colorHex: '#94a3b8' };
}

export function computeCsRatingDelta(
  playerCsr: number,
  opponentAvgCsr: number,
  outcome: 'win' | 'loss' | 'tie',
  winStreak = 0
): { nextCsr: number; delta: number } {
  const expected = 1 / (1 + Math.pow(10, (opponentAvgCsr - playerCsr) / 4000));
  const actual = outcome === 'win' ? 1 : outcome === 'tie' ? 0.5 : 0;
  const kBase = outcome === 'win' ? 360 + Math.min(180, winStreak * 35) : 280;
  let delta = Math.round(kBase * (actual - expected));
  if (outcome === 'win' && delta < 105) delta = 105;
  if (outcome === 'loss' && delta > -95) delta = -95;

  // CS2 5,000-boundary promotion protection (clamp loss at X,000 floor once crossed if above)
  let nextCsr = Math.max(1000, playerCsr + delta);
  const prevBand = Math.floor(playerCsr / 5000);
  const nextBand = Math.floor(nextCsr / 5000);
  if (outcome === 'loss' && prevBand > 0 && nextBand < prevBand && playerCsr > prevBand * 5000) {
    nextCsr = prevBand * 5000;
    delta = nextCsr - playerCsr;
  }
  return { nextCsr, delta };
}

/**
 * CS2 16-Tier Arms Race Progression Ladder culminating in the Golden Knife (`garam-karambit`).
 */
export const ARMS_RACE_LADDER: readonly string[] = [
  'garam-47',
  'm4a4',
  'vanguard-m4',
  'sg553',
  'aug',
  'sovereign-awp',
  'clarion-famas',
  'defender-galil',
  'p90',
  'mp9',
  'ump45',
  'xm1014',
  'desert-eagle',
  'p250',
  'usp-s',
  'garam-karambit', // Final Golden Knife Tier (1 kill wins the match!)
];

export interface ArmsRacePlayerState {
  tierIndex: number;
  killsInCurrentTier: number;
  hasWonMatch: boolean;
}

export function createArmsRacePlayerState(): ArmsRacePlayerState {
  return { tierIndex: 0, killsInCurrentTier: 0, hasWonMatch: false };
}

export function getArmsRaceWeaponId(state: ArmsRacePlayerState): string {
  return ARMS_RACE_LADDER[Math.max(0, Math.min(ARMS_RACE_LADDER.length - 1, state.tierIndex))];
}

export function registerArmsRaceKill(
  killer: ArmsRacePlayerState,
  victim: ArmsRacePlayerState,
  weaponId: string
): { promoted: boolean; matchWon: boolean; victimDemoted: boolean } {
  const isMeleeOrZeus = weaponId === 'garam-karambit' || weaponId === 'zeus-x27';
  let victimDemoted = false;
  if (isMeleeOrZeus && victim.tierIndex > 0) {
    victim.tierIndex--;
    victim.killsInCurrentTier = 0;
    victimDemoted = true;
  }

  const onGoldenKnife = killer.tierIndex >= ARMS_RACE_LADDER.length - 1;
  if (onGoldenKnife && weaponId === 'garam-karambit') {
    killer.hasWonMatch = true;
    return { promoted: false, matchWon: true, victimDemoted };
  }

  killer.killsInCurrentTier += isMeleeOrZeus ? 2 : 1;
  if (killer.killsInCurrentTier >= 2 && killer.tierIndex < ARMS_RACE_LADDER.length - 1) {
    killer.tierIndex++;
    killer.killsInCurrentTier = 0;
    return { promoted: true, matchWon: false, victimDemoted };
  }
  return { promoted: false, matchWon: false, victimDemoted };
}
