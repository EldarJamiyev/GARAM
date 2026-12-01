import type { BotEntity } from '../maps/CsOfficeMap.js';

export const CS2_TEAMMATE_COLORS: readonly string[] = [
  '#facc15', // Yellow
  '#c084fc', // Purple
  '#4ade80', // Green
  '#38bdf8', // Blue
  '#fb923c', // Orange
];

export interface TeamHeaderPlayer {
  id: string;
  name: string;
  initials: string;
  team: 'Vanguard' | 'Syndicate';
  color: string;
  isLocal: boolean;
  isAlive: boolean;
  hp?: number;
  cash: number;
  primaryWeaponId: string | null;
  secondaryWeaponId: string | null;
  hasArmor: boolean;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  utilities: string[];
}

export interface LocalLoadoutSnapshot {
  name: string;
  faction: 'Vanguard' | 'Syndicate';
  isAlive: boolean;
  hp?: number;
  cash: number;
  primaryWeaponId: string | null;
  secondaryWeaponId: string | null;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  ownedUtilities: Record<string, number>;
}

export interface TeamHeaderRosters {
  vanguard: TeamHeaderPlayer[];
  syndicate: TeamHeaderPlayer[];
  allies: TeamHeaderPlayer[];
}

function makeInitials(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  if (!cleaned) return 'OP';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function expandUtilityList(owned: Record<string, number>): string[] {
  const order = ['flashbang', 'smoke-grenade', 'he-grenade', 'molotov'];
  const list: string[] = [];
  for (const id of order) {
    const count = Math.max(0, Math.min(2, owned[id] ?? 0));
    for (let i = 0; i < count; i++) list.push(id);
  }
  return list;
}

function deriveBotUtilities(bot: BotEntity, idx: number): string[] {
  if (bot.isDead) return [];
  const seed = hashSeed(`${bot.id}:${bot.name}:${idx}`);
  const list: string[] = ['flashbang'];
  if ((seed & 1) === 0) list.push('smoke-grenade');
  if ((seed & 2) === 0) list.push('he-grenade');
  if ((seed & 4) === 0) list.push('molotov');
  return list;
}

function deriveBotCash(bot: BotEntity, idx: number): number {
  const base = 2400 + ((hashSeed(`${bot.id}:${idx}`) % 18) * 250);
  const killBonus = bot.kills * 300;
  return Math.min(16000, base + killBonus);
}

/**
 * Builds deterministic 5v5 Vanguard & Syndicate team rosters for the CS2 top-center
 * avatar/equipment bar and Buy Menu teammate ownership indicators.
 */
export function buildTeamHeaderRosters(
  local: LocalLoadoutSnapshot,
  bots: readonly BotEntity[]
): TeamHeaderRosters {
  const localEntry: TeamHeaderPlayer = {
    id: 'local-player',
    name: local.name || 'Operator',
    initials: makeInitials(local.name || 'Operator'),
    team: local.faction,
    color: CS2_TEAMMATE_COLORS[0],
    isLocal: true,
    isAlive: local.isAlive,
    hp: local.isAlive ? Math.max(0, Math.min(100, Math.round(local.hp ?? 100))) : 0,
    cash: Math.round(local.cash),
    primaryWeaponId: local.primaryWeaponId,
    secondaryWeaponId: local.secondaryWeaponId,
    hasArmor: local.armor > 0,
    hasHelmet: local.armor > 0 && local.hasHelmet,
    hasDefuseKit: local.hasDefuseKit,
    utilities: expandUtilityList(local.ownedUtilities),
  };

  const mapTeam = (team: 'Vanguard' | 'Syndicate'): TeamHeaderPlayer[] => {
    const roster: TeamHeaderPlayer[] = [];
    let colorIdx = 0;
    if (local.faction === team) {
      roster.push({ ...localEntry, color: CS2_TEAMMATE_COLORS[colorIdx++] });
    }
    const teamBots = bots.filter((b) => b.team === team);
    for (let i = 0; i < teamBots.length && roster.length < 5; i++) {
      const b = teamBots[i];
      const defaultPrimary = team === 'Vanguard' ? 'vanguard-m4' : 'garam-47';
      const defaultSecondary = team === 'Vanguard' ? 'usp-s' : 'glock-18';
      const primaryWeaponId = b.weaponId || defaultPrimary;
      roster.push({
        id: b.id,
        name: b.name,
        initials: makeInitials(b.name),
        team,
        color: CS2_TEAMMATE_COLORS[colorIdx % CS2_TEAMMATE_COLORS.length],
        isLocal: false,
        isAlive: !b.isDead,
        hp: !b.isDead ? Math.max(0, Math.min(100, Math.round(b.health ?? 100))) : 0,
        cash: deriveBotCash(b, i),
        primaryWeaponId: !b.isDead ? primaryWeaponId : null,
        secondaryWeaponId: !b.isDead ? defaultSecondary : null,
        hasArmor: !b.isDead && b.armor > 0,
        hasHelmet: !b.isDead && b.armor > 0 && b.hasHelmet,
        hasDefuseKit: team === 'Vanguard' && !b.isDead && (i === 0 || i === 2),
        utilities: deriveBotUtilities(b, i),
      });
      colorIdx++;
    }
    return roster;
  };

  const vanguard = mapTeam('Vanguard');
  const syndicate = mapTeam('Syndicate');
  return {
    vanguard,
    syndicate,
    allies: local.faction === 'Vanguard' ? vanguard : syndicate,
  };
}

/**
 * Computes which teammates (by CS2 player-color hex) currently own each Buy Menu item ID
 * so every buy tile displays authentic teammate ownership dots along its bottom edge.
 */
export function computeTeammateItemOwners(
  allies: readonly TeamHeaderPlayer[]
): Record<string, string[]> {
  const owners: Record<string, string[]> = {};
  const addOwner = (itemId: string | null, color: string) => {
    if (!itemId) return;
    let list = owners[itemId];
    if (!list) {
      list = [];
      owners[itemId] = list;
    }
    if (!list.includes(color)) {
      list.push(color);
    }
  };

  for (const mate of allies) {
    if (!mate.isAlive) continue;
    addOwner(mate.primaryWeaponId, mate.color);
    addOwner(mate.secondaryWeaponId, mate.color);
    if (mate.hasHelmet) {
      addOwner('kevlar-helmet', mate.color);
    } else if (mate.hasArmor) {
      addOwner('kevlar', mate.color);
    }
    if (mate.hasDefuseKit) {
      addOwner('defuse-kit', mate.color);
    }
    for (const u of mate.utilities) {
      addOwner(u, mate.color);
    }
  }
  return owners;
}
