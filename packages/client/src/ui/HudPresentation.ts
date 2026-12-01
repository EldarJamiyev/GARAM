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
  if (id.includes('knife') || id.includes('karambit') || id.includes('bayonet') || id.includes('butterfly') || id.includes('talon') || id.includes('stiletto') || id.includes('skeleton') || id.includes('daggers') || id.includes('falchion') || id.includes('bowie') || id.includes('huntsman') || id.includes('flip') || id.includes('gut') || id.includes('ursus') || id.includes('navaja') || id.includes('nomad') || id.includes('paracord') || id.includes('survival') || id.includes('classic') || id.includes('kukri')) {
    if (id.includes('karambit') || id.includes('talon')) {
      return '<svg viewBox="0 0 36 14" fill="currentColor" aria-hidden="true"><path d="M5 9.8a2.7 2.7 0 1 1 5.1 1.1 2.7 2.7 0 0 1-5.1-1.1zm1.8 0a.95.95 0 1 0 1.9 0 .95.95 0 0 0-1.9 0zm3.1-1.6c4.2-3.4 10.6-5.2 21.8-3.8-5.1 3.3-11.2 4.9-18.8 5.2l-3-1.4z"/></svg>';
    }
    return '<svg viewBox="0 0 40 14" fill="currentColor" aria-hidden="true"><path d="M3 6.2h9.4v-1.6h2v4.8h-2V7.8H3V6.2zm11.4-.4h18.4c2.4 0 4.2.7 5.2 1.8-2.2 1.2-5 1.7-8.4 1.7H14.4V5.8z"/></svg>';
  }

  switch (id) {
    case 'garam-47':
    case 'ak-47':
    case 'ak47':
      return '<svg viewBox="0 0 54 18" fill="currentColor" aria-hidden="true"><path d="M1 10.4h9.8l2.4-2.3h14l2 1.4h17.4v1.7H34.4l-1.3 1.7h-2.8l1.2 3.8h-3l-1.8-4.3h-7.4l-1 3.4h-2.6l.5-3.4h-4.5L4.5 15H1v-4.6zm18.8-4.1h6.8v1.3h-6.8V6.3z"/></svg>';
    case 'vanguard-m4':
    case 'm4a1-s':
    case 'm4a1s':
      return '<svg viewBox="0 0 58 18" fill="currentColor" aria-hidden="true"><path d="M1 9.6h9l2-1.8h14.4v1.2h8.6v-.5h21.4v2.6H35v-.5h-6.4l-1 4.6h-2.6l.6-4h-5.8l-1 3.6h-2.8l.6-3.6h-5.4L4.4 14.4H1V9.6zm13.6-3h8.2v1.3h-8.2V6.6z"/></svg>';
    case 'm4a4':
      return '<svg viewBox="0 0 54 18" fill="currentColor" aria-hidden="true"><path d="M1 9.4h9.4l2-1.9h15.6v1.2h18.6v2.1H31.4l-1 4.6h-2.8l.6-4.1h-5.8l-1 3.5h-2.8l.6-3.5H12l-7.4 4H1V9.4zm14.2-3h8v1.3h-8V6.4z"/></svg>';
    case 'mp9':
    case 'mac-10':
    case 'mp7':
      return '<svg viewBox="0 0 40 18" fill="currentColor" aria-hidden="true"><path d="M2 8.4h6.6V6.6h17.4v1.8h10.4v2H26v1.6h-3l1 4.6h-2.8l-1.2-4.6h-5.6l-1 3.6H10.6l.6-3.6H2V8.4z"/></svg>';
    case 'sovereign-awp':
    case 'awp':
    case 'g3sg1':
    case 'scar-20':
      return '<svg viewBox="0 0 60 18" fill="currentColor" aria-hidden="true"><path d="M1 10.4h11l2.5-2.2h15.6v1h27.8v1.8H30.8l-1.5 2h-7.8l-1.1 3h-2.8l.8-3h-5.6L5.2 15H1v-4.6zm15.6-5.2h12v2.1h-12V5.2z"/></svg>';
    case 'schmidt-scout':
    case 'ssg-08':
      return '<svg viewBox="0 0 58 18" fill="currentColor" aria-hidden="true"><path d="M1 10.6h11.8l2.5-2h16.2v.9h24.6v1.5H31.6l-1.9 1.8h-9.6l-.8 2.2h-2.7l.5-2.2h-5.2L5 14.8H1v-4.2zm18-4.7h9.5v1.8H19V5.9z"/></svg>';
    case 'desert-eagle':
    case 'r8-revolver':
      return '<svg viewBox="0 0 34 18" fill="currentColor" aria-hidden="true"><path d="M4 5.2h25v3.3h-9.6l-1.5 1.5h-4.6l-2 5.8h-4l2-6.5H4V5.2z"/></svg>';
    case 'usp-s':
      return '<svg viewBox="0 0 40 18" fill="currentColor" aria-hidden="true"><path d="M3 5.8h16.4v.8h16.8v2.3H19.4v1h-5.8l-2 5.5H8.1l1.8-6H3V5.8z"/></svg>';
    case 'glock-18':
    case 'p250':
    case 'p2000':
    case 'five-seven':
    case 'tec-9':
    case 'cz75-auto':
      return '<svg viewBox="0 0 32 18" fill="currentColor" aria-hidden="true"><path d="M5 5.4h21.2v3.1H15.4l-2 6.7h-3.8l1.8-6.7H5V5.4z"/></svg>';
    case 'dual-elites':
      return '<svg viewBox="0 0 38 18" fill="currentColor" aria-hidden="true"><path d="M2 4h15v2.6h-7l-1.5 5.3H5.5l1.4-5.3H2V4zm18.5 3h15v2.6h-7L27 14.9h-3l1.4-5.3h-4.9V7z"/></svg>';
    case 'mp5-navy':
    case 'mp5-sd':
    case 'ump-45':
    case 'pp-bizon':
      return '<svg viewBox="0 0 46 18" fill="currentColor" aria-hidden="true"><path d="M2 8.8h7.6V6.9h19.6v1.9h10.8v2H29.2v1.3h-2.9l1.4 4.4h-2.8l-1.6-4.4h-6l-1 3.3h-2.6l.6-3.3H2V8.8z"/></svg>';
    case 'clarion-famas':
    case 'famas':
    case 'aug':
    case 'sg-553':
      return '<svg viewBox="0 0 52 18" fill="currentColor" aria-hidden="true"><path d="M2 9.4h13.8V5.6h17.5v3.8h15v1.9H35.2l-.6 2.8H29l-.8 2.2h-3l.5-3.5H16l-.9 3.5H12l.5-3.5H2V9.4zm16.6-2.3v2.3h12V7.1h-12z"/></svg>';
    case 'defender-galil':
    case 'galil-ar':
      return '<svg viewBox="0 0 54 18" fill="currentColor" aria-hidden="true"><path d="M1 10.2h10.2l2.3-2.4h15.2v1.5h20v1.8H32.5l-1 1.9H29l1.1 3.4h-2.8l-1.5-3.9h-7l-1 3.3h-2.8l.5-3.3h-3.6L4 14.8H1v-4.6z"/></svg>';
    case 'p90':
      return '<svg viewBox="0 0 42 18" fill="currentColor" aria-hidden="true"><path d="M3 7.4h28.4v1.5h7v2.3h-8.2l-2 4h-5.8l1-3h-6.8l-1.1 3h-5.2l1.5-3H3V7.4zm5-1.8h20.4v1.2H8V5.6z"/></svg>';
    case 'leone-m3':
    case 'nova':
    case 'sawed-off':
    case 'mag-7':
      return '<svg viewBox="0 0 54 18" fill="currentColor" aria-hidden="true"><path d="M1 10.8h11l2.5-2.2h36v1.6H36v1.5H24.5l-1.5 1.3h-7.8L5.2 15H1v-4.2z"/></svg>';
    case 'xm1014':
    case 'm249':
    case 'negev':
      return '<svg viewBox="0 0 54 18" fill="currentColor" aria-hidden="true"><path d="M1 10h10.6l2.3-2h36.5v1.9H34.2v1.4H23l-1.2 1.4h-3.5l-1 2.8h-2.8l.8-3H11.5L4.4 14.6H1V10z"/></svg>';
    case 'tactical-shield':
      return '<svg viewBox="0 0 28 18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="7" y="1.8" width="14" height="14.4" rx="2" fill="currentColor" fill-opacity="0.25"/><rect x="9.6" y="4.3" width="8.8" height="3" rx="0.6" fill="currentColor"/></svg>';
    case 'c4':
    case 'pulse-core':
      return '<svg viewBox="0 0 26 18" fill="currentColor" aria-hidden="true"><rect x="4" y="3" width="18" height="12" rx="1.8" fill-opacity="0.25" stroke="currentColor" stroke-width="1.6"/><rect x="7.5" y="5.6" width="11" height="4" rx="0.6"/><circle cx="13" cy="12" r="1.4"/></svg>';
    default:
      return '<svg viewBox="0 0 44 18" fill="currentColor" aria-hidden="true"><path d="M2 8.8h36v2.4H24l-1.3 4h-2.6l.8-4H11.2L5 14H2V8.8z"/></svg>';
  }
}

/**
 * Returns crisp CS2-style bottom-right utility & gear icons (defuse kit pliers, flash, smoke, HE, molotov).
 */
export function getUtilitySlotIconSvg(itemId: string): string {
  switch (itemId) {
    case 'defuse-kit':
      return '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4c2.4 1.6 3.8 3.6 4.4 5.8L14 16.2"/><path d="M15 4c-2.4 1.6-3.8 3.6-4.4 5.8L6 16.2"/><circle cx="10" cy="9.6" r="1.4" fill="currentColor"/></svg>';
    case 'flashbang':
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><path d="M7.5 1.5h3v2h2l1 1.6h-1.6v1.6c1.5.5 2.4 1.6 2.4 3.2v6.6c0 2.1-1.7 3.8-3.8 3.8h-3c-2.1 0-3.8-1.7-3.8-3.8V9.9c0-1.6.9-2.7 2.4-3.2V5.1H4.5l1-1.6h2v-2zm-.9 8.2v6.2h4.8V9.7H6.6z" fill-rule="evenodd"/></svg>';
    case 'smoke-grenade':
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><path d="M7.2 1.8h3.6v2.1h1.9l.8 1.5H12v1.4h1.6v11.6c0 1.1-.9 2-2 2H6.4c-1.1 0-2-.9-2-2V6.8H6V5.4H4.5l.8-1.5h1.9V1.8zM6 9.5v2.2h6V9.5H6z" fill-rule="evenodd"/></svg>';
    case 'he-grenade':
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><path d="M7.4 1.6h3.2v2h2l.8 1.5H12v1.3c2.2.8 3.6 2.9 3.6 5.5 0 3.7-2.8 6.8-6.6 6.8S2.4 15.6 2.4 11.9c0-2.6 1.4-4.7 3.6-5.5V5.1H4.6l.8-1.5h2v-2z"/></svg>';
    case 'molotov':
    case 'incendiary':
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><path d="M9.4 1.2c1.2 1.5 1.7 2.7 1.1 4.1-.4.9-1.2 1.4-1.5 2.1h1.7v2l2.6 2.8v6.1c0 1.3-1 2.3-2.3 2.3H7c-1.3 0-2.3-1-2.3-2.3v-6.1l2.6-2.8v-2h.9c-.4-1.4-.1-3.1 1.2-6.2z"/></svg>';
    case 'decoy':
      return '<svg viewBox="0 0 18 22" fill="currentColor" aria-hidden="true"><path d="M7.4 2h3.2v2.2h1.6v1.4H13v11.8c0 1.2-.9 2.1-2.1 2.1H7.1c-1.2 0-2.1-.9-2.1-2.1V5.6h.8V4.2h1.6V2z"/></svg>';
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
