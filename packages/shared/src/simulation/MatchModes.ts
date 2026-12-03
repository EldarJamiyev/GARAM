import { WEAPONS } from '../constants/weapons.js';

export type MatchMode =
  | 'competitive'
  | 'premier'
  | 'wingman'
  | 'casual'
  | 'deathmatch'
  | 'arms_race';

export interface ModeRules {
  mode: MatchMode;
  maxPlayers: number;
  maxRounds: number;
  freeArmorAndHelmet: boolean;
  freeDefuseKit: boolean;
  friendlyFire: boolean;
  respawnDelaySec: number | null;
  spawnProtectionSec: number;
}

export const DEATHMATCH_RESPAWN_DELAY_SEC = 2;
export const DEATHMATCH_PROTECTION_SEC = 10;

const DM_PRICE_AWARDS = [
  [400, 18],
  [700, 16],
  [1200, 14],
  [1800, 13],
  [2600, 11],
  [3600, 10],
] as const;

export function getModeRules(mode: MatchMode = 'competitive'): ModeRules {
  if (mode === 'wingman') {
    return {
      mode: 'wingman',
      maxPlayers: 4, // 2v2 Wingman
      maxRounds: 16, // MR8 (First to 9)
      freeArmorAndHelmet: false,
      freeDefuseKit: false,
      friendlyFire: true,
      respawnDelaySec: null,
      spawnProtectionSec: 0,
    };
  }
  if (mode === 'arms_race') {
    return {
      mode: 'arms_race',
      maxPlayers: 16,
      maxRounds: 1,
      freeArmorAndHelmet: true,
      freeDefuseKit: false,
      friendlyFire: false,
      respawnDelaySec: 1.5,
      spawnProtectionSec: 3.0,
    };
  }
  if (mode === 'casual') {
    return {
      mode: 'casual',
      maxPlayers: 20, // 10v10 Casual
      maxRounds: 15,  // First to 8
      freeArmorAndHelmet: true,
      freeDefuseKit: true,
      friendlyFire: false,
      respawnDelaySec: null,
      spawnProtectionSec: 0,
    };
  }
  if (mode === 'deathmatch') {
    return {
      mode: 'deathmatch',
      maxPlayers: 20,
      maxRounds: 1,
      freeArmorAndHelmet: true,
      freeDefuseKit: false,
      friendlyFire: false,
      respawnDelaySec: DEATHMATCH_RESPAWN_DELAY_SEC,
      spawnProtectionSec: DEATHMATCH_PROTECTION_SEC,
    };
  }
  return {
    mode: mode === 'premier' ? 'premier' : 'competitive',
    maxPlayers: 10,
    maxRounds: 24,
    freeArmorAndHelmet: false,
    freeDefuseKit: false,
    friendlyFire: true,
    respawnDelaySec: null,
    spawnProtectionSec: 0,
  };
}

/**
 * CS2 Deathmatch score curve: lower-priced weapons award more points per kill; knife awards 25.
 */
export function deathmatchKillPoints(weaponId: string): number {
  const wp = WEAPONS[weaponId];
  if (!wp) return 8;
  if (wp.category === 'melee') return 25;
  for (const [ceiling, pts] of DM_PRICE_AWARDS) {
    if (wp.price <= ceiling) return pts;
  }
  return 8;
}

/**
 * Damage-invalidated equipment refund eligibility:
 * armor/helmet bought this round can only be refunded if the operator has NOT taken
 * HP or armor damage since the purchase.
 */
export interface EquipmentReceiptEntry {
  kind: 'kevlar' | 'helmet' | 'kit';
  price: number;
  beforeArmor: number;
  beforeHelmet: boolean;
  beforeKit: boolean;
  afterArmor: number;
  afterHelmet: boolean;
  afterKit: boolean;
  damagedAfterPurchase: boolean;
}

export function isEquipmentReceiptRefundable(
  receipts: readonly EquipmentReceiptEntry[],
  kind: 'kevlar' | 'helmet' | 'kit',
  currentArmor: number,
  currentHelmet: boolean,
  currentKit: boolean,
  isDefusing = false
): boolean {
  let latest: EquipmentReceiptEntry | undefined;
  let latestArmor: EquipmentReceiptEntry | undefined;
  for (let i = receipts.length - 1; i >= 0; i--) {
    const r = receipts[i];
    if (!latest && r.kind === kind) latest = r;
    if (!latestArmor && r.kind !== 'kit') latestArmor = r;
  }
  if (!latest) return false;
  if (latest.damagedAfterPurchase) return false;
  if (kind === 'kit') {
    return currentKit && !isDefusing;
  }
  return (
    latest === latestArmor &&
    currentArmor === latest.afterArmor &&
    currentHelmet === latest.afterHelmet
  );
}

/**
 * 15-slot CS2 per-faction loadout table (5 Pistols + 5 Mid-Tier + 5 Rifles).
 */
export type LoadoutCategory = 'Pistols' | 'Mid-Tier' | 'Rifles';
export type FactionLoadouts = {
  Vanguard: string[];
  Syndicate: string[];
};

export const DEFAULT_TEAM_LOADOUTS: Readonly<FactionLoadouts> = {
  Vanguard: [
    // 5 Pistols
    'usp-s', 'p250', 'five-seven', 'dual-elites', 'desert-eagle',
    // 5 Mid-Tier
    'mp9', 'mp5-navy', 'p90', 'leone-m3', 'xm1014',
    // 5 Rifles
    'clarion-famas', 'm4a4', 'vanguard-m4', 'schmidt-scout', 'sovereign-awp',
  ],
  Syndicate: [
    // 5 Pistols
    'glock-18', 'p250', 'tec-9', 'dual-elites', 'desert-eagle',
    // 5 Mid-Tier
    'mp5-navy', 'p90', 'leone-m3', 'xm1014', 'sawedoff',
    // 5 Rifles
    'defender-galil', 'garam-47', 'm249', 'schmidt-scout', 'sovereign-awp',
  ],
};

export function getWeaponLoadoutCategory(weaponId: string): LoadoutCategory {
  const wp = WEAPONS[weaponId];
  if (!wp) return 'Rifles';
  if (wp.slot === 2 || wp.category === 'pistol') return 'Pistols';
  if (wp.category === 'smg' || wp.category === 'shotgun') return 'Mid-Tier';
  return 'Rifles';
}

export function sanitizeFactionLoadout(
  faction: 'Vanguard' | 'Syndicate',
  candidateIds?: readonly string[]
): string[] {
  const defaults = DEFAULT_TEAM_LOADOUTS[faction];
  if (!candidateIds || !Array.isArray(candidateIds)) return [...defaults];

  const seen = new Set<string>();
  const buckets: Record<LoadoutCategory, string[]> = { Pistols: [], 'Mid-Tier': [], Rifles: [] };
  for (const id of candidateIds) {
    if (seen.has(id)) continue;
    const wp = WEAPONS[id];
    if (!wp || wp.category === 'melee' || wp.category === 'grenade' || wp.category === 'shield') continue;
    if (wp.factionRestriction !== 'Any' && wp.factionRestriction !== faction) continue;
    const cat = getWeaponLoadoutCategory(id);
    if (buckets[cat].length < 5) {
      seen.add(id);
      buckets[cat].push(id);
    }
  }
  const merged = [...buckets.Pistols, ...buckets['Mid-Tier'], ...buckets.Rifles];
  return merged.length >= 3 ? merged : [...defaults];
}
