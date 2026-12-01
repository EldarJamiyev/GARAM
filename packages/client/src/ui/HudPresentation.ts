import { hasCsgoWeaponIcon, renderCsgoWeaponIconHtml } from './CsgoWeaponIcons.js';

import { hasCsgoWeaponIcon, renderCsgoWeaponIconHtml } from './CsgoWeaponIcons.js';

export interface HudEquipmentSnapshot {
  activeSlot: number;
  activeWeaponName: string;
  activeFireMode?: string;
  primaryWeaponId: string | null;
  secondaryWeaponId: string | null;
  knifeWeaponId: string | null;
  activeUtilityId: string | null;
  c4WeaponId: string | null;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  ownedUtilities: Record<string, number>;
  faction: 'Vanguard' | 'Syndicate';
}

const UPPERCASE_CALLOUT_TOKENS = new Set([
  'CT',
  'T',
  'A',
  'B',
  'B1',
  'B2',
  'HQ',
  'HR',
  'IT',
  'VIP',
]);

/**
 * Formats tactical zone callouts into clean CS2 title case (e.g. "MID DOORS" -> "Mid Doors",
 * "ct spawn" -> "CT Spawn", "de_dust2" -> "Dust II") while preserving tactical acronyms.
 */
export function formatHudCallout(zoneName: string): string {
  const trimmed = (zoneName || '').trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase() === 'de_dust2') return 'Dust II';
  return trimmed
    .replace(/_/g, ' ')
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (UPPERCASE_CALLOUT_TOKENS.has(upper)) return upper;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Deterministically maps a top-bar roster slot to a bundled CS2 operator portrait asset.
 */
export function getOperatorPortraitUrl(
  team: 'Vanguard' | 'Syndicate',
  slotIndex: number,
  isLocal: boolean
): string {
  if (team === 'Vanguard') {
    return '/icons/avatars/bot-ct.png';
  }
  if (isLocal || slotIndex % 2 === 1) {
    return '/icons/avatars/bot-phoenix.png';
  }
  return '/icons/avatars/bot-t.png';
}

/**
 * Returns a crisp borderless CS2 weapon silhouette SVG for HUD killfeed, team equipment bar,
 * and bottom-right weapon slot stack.
 */
export function getHudWeaponSilhouetteSvg(weaponId: string): string {
  const id = (weaponId || '').toLowerCase();
  if (hasCsgoWeaponIcon(id)) {
    return renderCsgoWeaponIconHtml(id, 'hud-csgo-icon');
  }
  if (id === 'tactical-shield') {
    return '<svg viewBox="0 0 28 18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="7" y="1.8" width="14" height="14.4" rx="2" fill="currentColor" fill-opacity="0.25"/><rect x="9.6" y="4.3" width="8.8" height="3" rx="0.6" fill="currentColor"/></svg>';
  }
  return '<svg viewBox="0 0 44 18" fill="currentColor" aria-hidden="true"><path d="M2 8.8h36v2.4H24l-1.3 4h-2.6l.8-4H11.2L5 14H2V8.8z"/></svg>';
}

/**
 * Returns crisp CS2-style bottom-right utility & gear icons (defuse kit pliers + CSGO grenades).
 */
export function getUtilitySlotIconSvg(itemId: string): string {
  if (hasCsgoWeaponIcon(itemId)) {
    return renderCsgoWeaponIconHtml(itemId, 'util-csgo-icon');
  }
  switch (itemId) {
    case 'defuse-kit':
      return '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4c2.4 1.6 3.8 3.6 4.4 5.8L14 16.2"/><path d="M15 4c-2.4 1.6-3.8 3.6-4.4 5.8L6 16.2"/><circle cx="10" cy="9.6" r="1.4" fill="currentColor"/></svg>';
    case 'healthshot':
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><path d="M7 3h4v4h4v4h-4v4H7v-4H3V7h4V3z"/></svg>';
    default:
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><circle cx="9" cy="12" r="5"/></svg>';
  }
}

/**
 * Returns the compact vertical bullet / fire-mode glyph placed immediately right of reserve ammo.
 */
export function getFireModeIndicatorSvg(fireMode?: string): string {
  const mode = (fireMode || 'auto').toLowerCase();
  if (mode === 'melee' || mode === 'utility') {
    return '';
  }
  if (mode === 'semi' || mode === 'bolt') {
    return '<svg viewBox="0 0 8 18" width="6" height="14" fill="currentColor" aria-hidden="true"><path d="M2.5 4.2C2.5 2.4 3.2 1 4 1s1.5 1.4 1.5 3.2V16h-3V4.2z"/></svg>';
  }
  if (mode === 'burst') {
    return '<svg viewBox="0 0 12 18" width="10" height="14" fill="currentColor" aria-hidden="true"><rect x="1" y="5" width="2.2" height="11" rx="1"/><rect x="4.8" y="3" width="2.2" height="13" rx="1"/><rect x="8.6" y="1.5" width="2.2" height="14.5" rx="1"/></svg>';
  }
  return '<svg viewBox="0 0 10 18" width="8" height="14" fill="currentColor" aria-hidden="true"><path d="M2 3.4C2 1.8 2.8.8 3.6.8S5.2 1.8 5.2 3.4V16H2V3.4z" opacity="0.92"/><rect x="6.6" y="5.5" width="1.6" height="10.5" rx="0.8" opacity="0.48"/></svg>';
}

/**
 * Builds the flat ordered list of carried utility/gear icons for the bottom-right CS2 utility bar.
 */
export function buildBottomRightUtilityList(
  hasDefuseKit: boolean,
  faction: 'Vanguard' | 'Syndicate',
  ownedUtilities: Record<string, number>
): string[] {
  const list: string[] = [];
  if (hasDefuseKit && faction === 'Vanguard') {
    list.push('defuse-kit');
  }
  const order = ['flashbang', 'smoke-grenade', 'he-grenade', 'molotov', 'incendiary', 'decoy', 'healthshot'];
  for (const id of order) {
    const count = Math.max(0, Math.min(2, ownedUtilities[id] ?? 0));
    for (let i = 0; i < count; i++) {
      list.push(id);
    }
  }
  return list;
}

/**
 * Returns the local bundled crest image URL for the bottom-center borderless faction emblem.
 */
export function getFactionCrestImageUrl(faction: 'Vanguard' | 'Syndicate'): string {
  return faction === 'Syndicate' ? '/icons/hud/team-t.svg' : '/icons/hud/team-ct.svg';
}
