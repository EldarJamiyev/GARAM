import { WEAPONS, ECONOMY } from '@garam/shared';
import { hasCsgoWeaponIcon, renderCsgoWeaponIconHtml } from './CsgoWeaponIcons.js';

export type BuyColumnId = 'equipment' | 'pistols' | 'mid-tier' | 'rifles' | 'grenades';

export interface BuyColumnDef {
  id: BuyColumnId;
  key: number;
  title: string;
}

export interface BuyCatalogItem {
  id: string;
  name: string;
  price: number;
  column: BuyColumnId;
  slotKey: number;
  factionOnly?: 'Vanguard' | 'Syndicate';
}

export interface BuyStateInput {
  faction: 'Vanguard' | 'Syndicate';
  cash: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  hasNightVision: boolean;
  ownedUtilities: Record<string, number>;
  practiceInfiniteUtility?: boolean;
  equippedPrimaryId: string | null;
  equippedSecondaryId: string | null;
  equippedMeleeId?: string | null;
  primaryAmmoFull?: boolean;
  secondaryAmmoFull?: boolean;
  canBuyInZone: boolean;
  refundableItemIds?: ReadonlySet<string>;
  teammateOwners?: Readonly<Record<string, readonly string[]>>;
  buyForTeammateMode?: boolean;
}

export interface BuyTileVisualState {
  item: BuyCatalogItem;
  isOwnedOrEquipped: boolean;
  canAfford: boolean;
  isDisabled: boolean;
  isRefundable: boolean;
  teammateColors: readonly string[];
  isDropModeBuyable: boolean;
}

export interface BuyItemTooltipMeta {
  title: string;
  bullets: [string, string];
  difficulty: 1 | 2 | 3 | 4 | 5;
}

export const BUY_COLUMNS: readonly BuyColumnDef[] = [
  { id: 'equipment', key: 1, title: 'Equipment' },
  { id: 'pistols', key: 2, title: 'Pistols' },
  { id: 'mid-tier', key: 3, title: 'Mid-Tier' },
  { id: 'rifles', key: 4, title: 'Rifles' },
  { id: 'grenades', key: 5, title: 'Grenades' },
];

/**
 * Builds the 5-column CS2-style buy catalog for the active faction while
 * keeping every available weapon, utility, and piece of tactical gear accessible.
 */
export function getBuyCatalogForFaction(faction: 'Vanguard' | 'Syndicate'): BuyCatalogItem[] {
  const equipment: BuyCatalogItem[] =
    faction === 'Vanguard'
      ? [
          { id: 'kevlar', name: 'Kevlar Vest', price: ECONOMY.prices.kevlar, column: 'equipment', slotKey: 1 },
          {
            id: 'kevlar-helmet',
            name: 'Kevlar + Helmet',
            price: ECONOMY.prices.kevlarHelmetCombo,
            column: 'equipment',
            slotKey: 2,
          },
          {
            id: 'zeus-x27',
            name: 'Zeus x27',
            price: WEAPONS['zeus-x27'].price,
            column: 'equipment',
            slotKey: 3,
          },
          {
            id: 'defuse-kit',
            name: 'Defuse Kit',
            price: ECONOMY.prices.defuseKit,
            column: 'equipment',
            slotKey: 4,
            factionOnly: 'Vanguard',
          },
          {
            id: 'tactical-shield',
            name: 'Tactical Shield',
            price: WEAPONS['tactical-shield'].price,
            column: 'equipment',
            slotKey: 5,
            factionOnly: 'Vanguard',
          },
          {
            id: 'nvg',
            name: 'NightVision',
            price: ECONOMY.prices.nightVision,
            column: 'equipment',
            slotKey: 6,
          },
          {
            id: 'primammo',
            name: 'Primary Ammo',
            price: ECONOMY.prices.primaryAmmoClip,
            column: 'equipment',
            slotKey: 7,
          },
          {
            id: 'secammo',
            name: 'Secondary Ammo',
            price: ECONOMY.prices.secondaryAmmoClip,
            column: 'equipment',
            slotKey: 8,
          },
        ]
      : [
          { id: 'kevlar', name: 'Kevlar Vest', price: ECONOMY.prices.kevlar, column: 'equipment', slotKey: 1 },
          {
            id: 'kevlar-helmet',
            name: 'Kevlar + Helmet',
            price: ECONOMY.prices.kevlarHelmetCombo,
            column: 'equipment',
            slotKey: 2,
          },
          {
            id: 'zeus-x27',
            name: 'Zeus x27',
            price: WEAPONS['zeus-x27'].price,
            column: 'equipment',
            slotKey: 3,
          },
          {
            id: 'nvg',
            name: 'NightVision',
            price: ECONOMY.prices.nightVision,
            column: 'equipment',
            slotKey: 4,
          },
          {
            id: 'primammo',
            name: 'Primary Ammo',
            price: ECONOMY.prices.primaryAmmoClip,
            column: 'equipment',
            slotKey: 5,
          },
          {
            id: 'secammo',
            name: 'Secondary Ammo',
            price: ECONOMY.prices.secondaryAmmoClip,
            column: 'equipment',
            slotKey: 6,
          },
        ];

  const pistols: BuyCatalogItem[] =
    faction === 'Vanguard'
      ? [
          { id: 'usp-s', name: 'USP-S', price: WEAPONS['usp-s'].price, column: 'pistols', slotKey: 1 },
          { id: 'p2000', name: 'P2000', price: WEAPONS['p2000'].price, column: 'pistols', slotKey: 2 },
          { id: 'p250', name: 'P250', price: WEAPONS['p250'].price, column: 'pistols', slotKey: 3 },
          { id: 'dual-elites', name: 'Dual Berettas', price: WEAPONS['dual-elites'].price, column: 'pistols', slotKey: 4 },
          { id: 'fiveseven', name: 'Five-SeveN', price: WEAPONS['fiveseven'].price, column: 'pistols', slotKey: 5 },
          { id: 'cz75a', name: 'CZ75-Auto', price: WEAPONS['cz75a'].price, column: 'pistols', slotKey: 6 },
          { id: 'desert-eagle', name: 'Desert Eagle', price: WEAPONS['desert-eagle'].price, column: 'pistols', slotKey: 7 },
          { id: 'r8-revolver', name: 'R8 Revolver', price: WEAPONS['r8-revolver'].price, column: 'pistols', slotKey: 8 },
          { id: 'glock-18', name: 'Glock-18', price: WEAPONS['glock-18'].price, column: 'pistols', slotKey: 9 },
          { id: 'tec9', name: 'Tec-9', price: WEAPONS['tec9'].price, column: 'pistols', slotKey: 10 },
        ]
      : [
          { id: 'glock-18', name: 'Glock-18', price: WEAPONS['glock-18'].price, column: 'pistols', slotKey: 1 },
          { id: 'p250', name: 'P250', price: WEAPONS['p250'].price, column: 'pistols', slotKey: 2 },
          { id: 'dual-elites', name: 'Dual Berettas', price: WEAPONS['dual-elites'].price, column: 'pistols', slotKey: 3 },
          { id: 'tec9', name: 'Tec-9', price: WEAPONS['tec9'].price, column: 'pistols', slotKey: 4 },
          { id: 'cz75a', name: 'CZ75-Auto', price: WEAPONS['cz75a'].price, column: 'pistols', slotKey: 5 },
          { id: 'desert-eagle', name: 'Desert Eagle', price: WEAPONS['desert-eagle'].price, column: 'pistols', slotKey: 6 },
          { id: 'r8-revolver', name: 'R8 Revolver', price: WEAPONS['r8-revolver'].price, column: 'pistols', slotKey: 7 },
          { id: 'usp-s', name: 'USP-S', price: WEAPONS['usp-s'].price, column: 'pistols', slotKey: 8 },
          { id: 'p2000', name: 'P2000', price: WEAPONS['p2000'].price, column: 'pistols', slotKey: 9 },
          { id: 'fiveseven', name: 'Five-SeveN', price: WEAPONS['fiveseven'].price, column: 'pistols', slotKey: 10 },
        ];

  const midTier: BuyCatalogItem[] =
    faction === 'Vanguard'
      ? [
          { id: 'mp9', name: 'MP9', price: WEAPONS['mp9'].price, column: 'mid-tier', slotKey: 1 },
          { id: 'mp7', name: 'MP7', price: WEAPONS['mp7'].price, column: 'mid-tier', slotKey: 2 },
          { id: 'mp5-navy', name: 'MP5-SD', price: WEAPONS['mp5-navy'].price, column: 'mid-tier', slotKey: 3 },
          { id: 'ump45', name: 'UMP-45', price: WEAPONS['ump45'].price, column: 'mid-tier', slotKey: 4 },
          { id: 'p90', name: 'P90', price: WEAPONS['p90'].price, column: 'mid-tier', slotKey: 5 },
          { id: 'pp-bizon', name: 'PP-Bizon', price: WEAPONS['pp-bizon'].price, column: 'mid-tier', slotKey: 6 },
          { id: 'mac10', name: 'MAC-10', price: WEAPONS['mac10'].price, column: 'mid-tier', slotKey: 7 },
          { id: 'leone-m3', name: 'Nova / M3', price: WEAPONS['leone-m3'].price, column: 'mid-tier', slotKey: 8 },
          { id: 'mag7', name: 'MAG-7', price: WEAPONS['mag7'].price, column: 'mid-tier', slotKey: 9 },
          { id: 'xm1014', name: 'XM1014', price: WEAPONS['xm1014'].price, column: 'mid-tier', slotKey: 10 },
          { id: 'sawedoff', name: 'Sawed-Off', price: WEAPONS['sawedoff'].price, column: 'mid-tier', slotKey: 11 },
          { id: 'negev', name: 'Negev', price: WEAPONS['negev'].price, column: 'mid-tier', slotKey: 12 },
          { id: 'm249', name: 'M249', price: WEAPONS['m249'].price, column: 'mid-tier', slotKey: 13 },
        ]
      : [
          { id: 'mac10', name: 'MAC-10', price: WEAPONS['mac10'].price, column: 'mid-tier', slotKey: 1 },
          { id: 'mp7', name: 'MP7', price: WEAPONS['mp7'].price, column: 'mid-tier', slotKey: 2 },
          { id: 'mp5-navy', name: 'MP5-SD', price: WEAPONS['mp5-navy'].price, column: 'mid-tier', slotKey: 3 },
          { id: 'ump45', name: 'UMP-45', price: WEAPONS['ump45'].price, column: 'mid-tier', slotKey: 4 },
          { id: 'p90', name: 'P90', price: WEAPONS['p90'].price, column: 'mid-tier', slotKey: 5 },
          { id: 'pp-bizon', name: 'PP-Bizon', price: WEAPONS['pp-bizon'].price, column: 'mid-tier', slotKey: 6 },
          { id: 'mp9', name: 'MP9', price: WEAPONS['mp9'].price, column: 'mid-tier', slotKey: 7 },
          { id: 'leone-m3', name: 'Nova / M3', price: WEAPONS['leone-m3'].price, column: 'mid-tier', slotKey: 8 },
          { id: 'sawedoff', name: 'Sawed-Off', price: WEAPONS['sawedoff'].price, column: 'mid-tier', slotKey: 9 },
          { id: 'xm1014', name: 'XM1014', price: WEAPONS['xm1014'].price, column: 'mid-tier', slotKey: 10 },
          { id: 'mag7', name: 'MAG-7', price: WEAPONS['mag7'].price, column: 'mid-tier', slotKey: 11 },
          { id: 'negev', name: 'Negev', price: WEAPONS['negev'].price, column: 'mid-tier', slotKey: 12 },
          { id: 'm249', name: 'M249', price: WEAPONS['m249'].price, column: 'mid-tier', slotKey: 13 },
        ];

  const rifles: BuyCatalogItem[] =
    faction === 'Vanguard'
      ? [
          { id: 'clarion-famas', name: 'FAMAS', price: WEAPONS['clarion-famas'].price, column: 'rifles', slotKey: 1 },
          { id: 'vanguard-m4', name: 'M4A1-S', price: WEAPONS['vanguard-m4'].price, column: 'rifles', slotKey: 2 },
          { id: 'm4a4', name: 'M4A4', price: WEAPONS['m4a4'].price, column: 'rifles', slotKey: 3 },
          { id: 'aug', name: 'AUG', price: WEAPONS['aug'].price, column: 'rifles', slotKey: 4 },
          { id: 'schmidt-scout', name: 'SSG 08 Scout', price: WEAPONS['schmidt-scout'].price, column: 'rifles', slotKey: 5 },
          { id: 'sovereign-awp', name: 'AWP', price: WEAPONS['sovereign-awp'].price, column: 'rifles', slotKey: 6 },
          { id: 'scar20', name: 'SCAR-20', price: WEAPONS['scar20'].price, column: 'rifles', slotKey: 7 },
          { id: 'garam-47', name: 'AK-47', price: WEAPONS['garam-47'].price, column: 'rifles', slotKey: 8 },
          { id: 'defender-galil', name: 'Galil AR', price: WEAPONS['defender-galil'].price, column: 'rifles', slotKey: 9 },
          { id: 'sg553', name: 'SG 553', price: WEAPONS['sg553'].price, column: 'rifles', slotKey: 10 },
          { id: 'g3sg1', name: 'G3SG1', price: WEAPONS['g3sg1'].price, column: 'rifles', slotKey: 11 },
        ]
      : [
          { id: 'defender-galil', name: 'Galil AR', price: WEAPONS['defender-galil'].price, column: 'rifles', slotKey: 1 },
          { id: 'garam-47', name: 'AK-47', price: WEAPONS['garam-47'].price, column: 'rifles', slotKey: 2 },
          { id: 'sg553', name: 'SG 553', price: WEAPONS['sg553'].price, column: 'rifles', slotKey: 3 },
          { id: 'schmidt-scout', name: 'SSG 08 Scout', price: WEAPONS['schmidt-scout'].price, column: 'rifles', slotKey: 4 },
          { id: 'sovereign-awp', name: 'AWP', price: WEAPONS['sovereign-awp'].price, column: 'rifles', slotKey: 5 },
          { id: 'g3sg1', name: 'G3SG1', price: WEAPONS['g3sg1'].price, column: 'rifles', slotKey: 6 },
          { id: 'vanguard-m4', name: 'M4A1-S', price: WEAPONS['vanguard-m4'].price, column: 'rifles', slotKey: 7 },
          { id: 'm4a4', name: 'M4A4', price: WEAPONS['m4a4'].price, column: 'rifles', slotKey: 8 },
          { id: 'clarion-famas', name: 'FAMAS', price: WEAPONS['clarion-famas'].price, column: 'rifles', slotKey: 9 },
          { id: 'aug', name: 'AUG', price: WEAPONS['aug'].price, column: 'rifles', slotKey: 10 },
          { id: 'scar20', name: 'SCAR-20', price: WEAPONS['scar20'].price, column: 'rifles', slotKey: 11 },
        ];

  const grenades: BuyCatalogItem[] =
    faction === 'Vanguard'
      ? [
          { id: 'flashbang', name: 'Flashbang', price: ECONOMY.prices.flashbang, column: 'grenades', slotKey: 1 },
          { id: 'smoke-grenade', name: 'Smoke Grenade', price: ECONOMY.prices.smokeGrenade, column: 'grenades', slotKey: 2 },
          { id: 'he-grenade', name: 'High Explosive', price: ECONOMY.prices.heGrenade, column: 'grenades', slotKey: 3 },
          { id: 'incendiary', name: 'Incendiary', price: ECONOMY.prices.incendiary, column: 'grenades', slotKey: 4 },
          { id: 'decoy', name: 'Decoy Grenade', price: ECONOMY.prices.decoy, column: 'grenades', slotKey: 5 },
          { id: 'molotov', name: 'Molotov', price: ECONOMY.prices.molotov, column: 'grenades', slotKey: 6 },
          { id: 'healthshot', name: 'Medi-Shot', price: ECONOMY.prices.healthshot, column: 'grenades', slotKey: 7 },
        ]
      : [
          { id: 'flashbang', name: 'Flashbang', price: ECONOMY.prices.flashbang, column: 'grenades', slotKey: 1 },
          { id: 'smoke-grenade', name: 'Smoke Grenade', price: ECONOMY.prices.smokeGrenade, column: 'grenades', slotKey: 2 },
          { id: 'he-grenade', name: 'High Explosive', price: ECONOMY.prices.heGrenade, column: 'grenades', slotKey: 3 },
          { id: 'molotov', name: 'Molotov', price: ECONOMY.prices.molotov, column: 'grenades', slotKey: 4 },
          { id: 'decoy', name: 'Decoy Grenade', price: ECONOMY.prices.decoy, column: 'grenades', slotKey: 5 },
          { id: 'incendiary', name: 'Incendiary', price: ECONOMY.prices.incendiary, column: 'grenades', slotKey: 6 },
          { id: 'healthshot', name: 'Medi-Shot', price: ECONOMY.prices.healthshot, column: 'grenades', slotKey: 7 },
        ];

  return [...equipment, ...pistols, ...midTier, ...rifles, ...grenades];
}

export function isItemOwnedOrEquipped(id: string, state: BuyStateInput): boolean {
  switch (id) {
    case 'kevlar':
      return state.armor >= 100;
    case 'kevlar-helmet':
      return state.armor >= 100 && state.hasHelmet;
    case 'defuse-kit':
      return state.hasDefuseKit;
    case 'nvg':
      return state.hasNightVision;
    case 'zeus-x27':
      return state.equippedMeleeId === 'zeus-x27';
    case 'primammo':
      return Boolean(state.primaryAmmoFull);
    case 'secammo':
      return Boolean(state.secondaryAmmoFull);
    case 'flashbang':
    case 'smoke-grenade':
    case 'he-grenade':
    case 'molotov':
    case 'incendiary':
    case 'decoy':
    case 'healthshot':
      return !state.practiceInfiniteUtility && (state.ownedUtilities[id] ?? 0) > 0;
    default:
      return state.equippedPrimaryId === id || state.equippedSecondaryId === id;
  }
}

export function computeBuyTileStates(
  items: readonly BuyCatalogItem[],
  state: BuyStateInput
): BuyTileVisualState[] {
  const dropMode = Boolean(state.buyForTeammateMode);
  return items.map((item) => {
    const owned = isItemOwnedOrEquipped(item.id, state);
    const factionBlocked = Boolean(item.factionOnly && item.factionOnly !== state.faction);
    const canAfford = state.cash >= item.price;
    const isWeaponItem = item.column === 'pistols' || item.column === 'mid-tier' || item.column === 'rifles';
    const isDropModeBuyable = dropMode && isWeaponItem && state.canBuyInZone && !factionBlocked && canAfford;
    const isRefundable = Boolean(state.canBuyInZone && owned && state.refundableItemIds?.has(item.id));
    const isDisabled = isDropModeBuyable
      ? false
      : !state.canBuyInZone || factionBlocked || owned || !canAfford;
    const teammateColors = state.teammateOwners?.[item.id] ?? [];
    return {
      item,
      isOwnedOrEquipped: owned,
      canAfford,
      isDisabled,
      isRefundable,
      teammateColors,
      isDropModeBuyable,
    };
  });
}

const BUY_ITEM_TOOLTIPS: Record<string, BuyItemTooltipMeta> = {
  'kevlar': {
    title: 'Kevlar Vest',
    bullets: ['Reduces body-shot damage and prevents aim punch', 'Essential armor baseline on eco or pistol rounds'],
    difficulty: 1,
  },
  'kevlar-helmet': {
    title: 'Kevlar + Helmet',
    bullets: ['Full torso ballistic protection plus lethal-headshot mitigation', 'Mandatory standard for full-buy rifle rounds'],
    difficulty: 1,
  },
  'defuse-kit': {
    title: 'Defuse Kit',
    bullets: ['Cuts Pulse Core defusal time in half from 10s to 5s', 'High-value clutch utility for retake anchors'],
    difficulty: 1,
  },
  'tactical-shield': {
    title: 'Tactical Shield',
    bullets: ['Front-arc ballistic barrier for site entry and intel', 'Right-click to brace shield while advancing'],
    difficulty: 2,
  },
  'nvg': {
    title: 'NightVision Goggles',
    bullets: ['High-contrast low-light tactical phosphor overlay', 'Toggle anytime during the round with [N]'],
    difficulty: 1,
  },
  'primammo': {
    title: 'Primary Ammo',
    bullets: ['Replenishes reserve magazines for your primary firearm', 'Quick hotkey [,] inside buy zone'],
    difficulty: 1,
  },
  'secammo': {
    title: 'Secondary Ammo',
    bullets: ['Replenishes reserve magazines for your sidearm', 'Quick hotkey [.] inside buy zone'],
    difficulty: 1,
  },
  'usp-s': {
    title: 'USP-S',
    bullets: ['Suppressed precision pistol with lethal first-shot accuracy', 'Detachable silencer via [Mouse 2]'],
    difficulty: 2,
  },
  'glock-18': {
    title: 'Glock-18',
    bullets: ['High-capacity 20-round sidearm built for close rushes', 'Toggle 3-round burst fire with [Mouse 2]'],
    difficulty: 2,
  },
  'dual-elites': {
    title: 'Dual Elites',
    bullets: ['30-round twin semi-auto pistols for anti-eco holds', 'Shreds unarmored pushes at short range'],
    difficulty: 2,
  },
  'desert-eagle': {
    title: 'Desert Eagle',
    bullets: ['Iconic high-caliber hand cannon with 1-tap headshot lethality', 'Rewards disciplined counter-strafing and recoil reset'],
    difficulty: 5,
  },
  'leone-m3': {
    title: 'Leone M3',
    bullets: ['Devastating close-quarters pump-action 12-gauge shotgun', 'High kill reward for tight choke-point holds'],
    difficulty: 3,
  },
  'xm1014': {
    title: 'XM1014',
    bullets: ['Rapid-fire automatic tactical shotgun for aggressive clears', 'Dominates close corners and smoke pushes'],
    difficulty: 2,
  },
  'mp9': {
    title: 'MP9',
    bullets: ['Ultra-fast 857 RPM SMG with strong jumping accuracy', 'Premier Vanguard anti-eco and force-buy pick'],
    difficulty: 2,
  },
  'mp5-navy': {
    title: 'MP5-SD / Navy',
    bullets: ['Whisper-quiet suppressed SMG with crisp mobile accuracy', 'Ideal for stealth flanks through smoke screens'],
    difficulty: 2,
  },
  'p90': {
    title: 'P90',
    bullets: ['50-round high-penetration PDW built for relentless run-and-gun', 'Overwhelms defenders in tight site executions'],
    difficulty: 1,
  },
  'clarion-famas': {
    title: 'FAMAS',
    bullets: ['Budget Vanguard bullpup rifle for tight force-buy economies', 'Supports 3-round burst mode via [Mouse 2]'],
    difficulty: 3,
  },
  'defender-galil': {
    title: 'Galil AR',
    bullets: ['35-round Syndicate economy assault rifle with dependable range', 'Bridges eco rounds into competitive rifle duels'],
    difficulty: 3,
  },
  'garam-47': {
    title: 'Garam-47 (AK-47)',
    bullets: ['One-shot headshot lethality through helmets at any range', 'Master the vertical-then-horizontal spray pattern'],
    difficulty: 4,
  },
  'vanguard-m4': {
    title: 'M4A1-S',
    bullets: ['Silenced laser-accurate Vanguard rifle with minimal tracers', 'Excels at shooting cleanly through tactical smokes'],
    difficulty: 2,
  },
  'm4a4': {
    title: 'M4A4',
    bullets: ['30-round full-auto Vanguard workhorse with higher rate of fire', 'Built for anchoring multi-man site executes'],
    difficulty: 3,
  },
  'schmidt-scout': {
    title: 'SSG 08 Scout',
    bullets: ['Lightweight bolt-action sniper with high mobility and jump accuracy', 'Deadly force-buy option for long-angle picks'],
    difficulty: 4,
  },
  'sovereign-awp': {
    title: 'AWP',
    bullets: ['Devastating power for the confident sniper', 'Consider in full buy rounds'],
    difficulty: 3,
  },
  'flashbang': {
    title: 'Flashbang',
    bullets: ['Temporarily blinds enemies caught looking at the detonation', 'Essential for safe peeks and site retakes'],
    difficulty: 2,
  },
  'smoke-grenade': {
    title: 'Smoke Grenade',
    bullets: ['Deploys a dense volumetric smoke cloud blocking sightlines', 'Extinguishes active Molotov fire zones on impact'],
    difficulty: 1,
  },
  'he-grenade': {
    title: 'High Explosive',
    bullets: ['Fragmentation explosive dealing heavy splash damage in tight spaces', 'Finishes tagged opponents behind cover'],
    difficulty: 1,
  },
  'molotov': {
    title: 'Molotov',
    bullets: ['Ignites a burning area-denial zone to flush out corners', 'Delays rushes and stops bomb plants or defuses'],
    difficulty: 2,
  },
  'incendiary': {
    title: 'Incendiary Grenade',
    bullets: ['Vanguard military-grade fire canister for choke-point denial', 'Forces attackers off bomb plants and default angles'],
    difficulty: 2,
  },
  'decoy': {
    title: 'Decoy Grenade',
    bullets: ['Emits periodic simulated gunfire to bait enemy rotations', 'Low-cost $50 fake-flash and sound distraction tool'],
    difficulty: 2,
  },
  'healthshot': {
    title: 'Medi-Shot',
    bullets: ['Rapid combat stimulant restoring +50 HP instantly on use', 'Equips in utility slot [4] for mid-round recovery'],
    difficulty: 1,
  },
  'zeus-x27': {
    title: 'Zeus x27',
    bullets: ['Single-shot high-voltage taser delivering an instant close-range kill', 'Reverts automatically to your knife after discharge'],
    difficulty: 3,
  },
  'p2000': {
    title: 'P2000',
    bullets: ['Accurate 13-round Vanguard starter sidearm with generous reserve ammo', 'Reliable moving accuracy on pistol rounds'],
    difficulty: 2,
  },
  'p250': {
    title: 'P250',
    bullets: ['High-armor-penetration $300 eco pistol with crisp recoil reset', 'Devastating close-range helmet dink potential on save rounds'],
    difficulty: 2,
  },
  'fiveseven': {
    title: 'Five-SeveN',
    bullets: ['20-round armor-shredding sidearm capable of 1-tap headshots up close', 'Premier Vanguard eco-round corner holder'],
    difficulty: 3,
  },
  'tec9': {
    title: 'Tec-9',
    bullets: ['High-mobility 18-round Syndicate rush pistol with lethal run-and-gun', 'Shreds armored defenders during fast site hits'],
    difficulty: 3,
  },
  'cz75a': {
    title: 'CZ75-Auto',
    bullets: ['Fully automatic pocket pistol built for close ambush plays', 'Manage the tight 12-round magazine to steal enemy rifles'],
    difficulty: 4,
  },
  'r8-revolver': {
    title: 'R8 Revolver',
    bullets: ['High-impact .44 Magnum revolver with massive body-shot damage', 'Accurate long-range secondary for eco picks'],
    difficulty: 5,
  },
  'mac10': {
    title: 'MAC-10',
    bullets: ['Affordable $1,050 Syndicate bullet hose with 800 RPM firing speed', 'Dominates anti-eco pushes and close-quarters trades'],
    difficulty: 2,
  },
  'mp7': {
    title: 'MP7',
    bullets: ['Balanced tactical SMG with tight spray control and solid damage', 'Dependable mid-range force-buy alternative'],
    difficulty: 2,
  },
  'ump45': {
    title: 'UMP-45',
    bullets: ['Budget $1,200 SMG firing heavy .45 ACP rounds with rifle-like punch', 'Shines in tight choke holds and light buys'],
    difficulty: 2,
  },
  'pp-bizon': {
    title: 'PP-Bizon',
    bullets: ['Massive 64-round helical magazine built to shred unarmored rushes', 'Sustained suppressive fire without pausing to reload'],
    difficulty: 1,
  },
  'mag7': {
    title: 'MAG-7',
    bullets: ['Box-fed Vanguard CQB shotgun with devastating jump-shot lethality', 'Top $900 kill reward for tight site anchor holds'],
    difficulty: 3,
  },
  'sawedoff': {
    title: 'Sawed-Off',
    bullets: ['Compact Syndicate 12-gauge scattergun with ferocious point-blank burst', 'Unmatched close-quarters stopping power around corners'],
    difficulty: 3,
  },
  'm249': {
    title: 'M249',
    bullets: ['100-round belt-fed squad automatic weapon for heavy lane suppression', 'Massive firepower reserve for relentless site defense'],
    difficulty: 4,
  },
  'negev': {
    title: 'Negev',
    bullets: ['150-round laser-beam suppressive LMG at a bargain $1,700 price', 'Locks down narrow chokepoints with continuous fire'],
    difficulty: 3,
  },
  'aug': {
    title: 'AUG',
    bullets: ['Vanguard scoped bullpup rifle with lethal close-range armor penetration', 'Toggle integrated optic scope via [Mouse 2]'],
    difficulty: 3,
  },
  'sg553': {
    title: 'SG 553',
    bullets: ['Syndicate scoped assault rifle with 100% armor penetration and 1-tap headshots', 'Toggle crisp optic zoom via [Mouse 2]'],
    difficulty: 4,
  },
  'scar20': {
    title: 'SCAR-20',
    bullets: ['Vanguard semi-automatic 20-round marksman sniper rifle', 'Locks down long lanes with continuous scoped fire'],
    difficulty: 3,
  },
  'g3sg1': {
    title: 'G3SG1',
    bullets: ['Syndicate high-velocity semi-auto sniper with rapid follow-up shots', 'Dominates long-range duels across Dust2 Mid and Long A'],
    difficulty: 3,
  },
};

export function getBuyItemTooltipMeta(itemId: string): BuyItemTooltipMeta {
  return (
    BUY_ITEM_TOOLTIPS[itemId] ?? {
      title: WEAPONS[itemId]?.name ?? itemId.toUpperCase(),
      bullets: ['Tactical requisition gear for competitive play', 'Equip inside buy zone before timer expires'],
      difficulty: 2,
    }
  );
}

export function getRefundArrowSvg(): string {
  return (
    '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 4L2 7l3 3"/>' +
    '<path d="M2.5 7H10a3.5 3.5 0 0 1 0 7H7.5"/>' +
    '</svg>'
  );
}

export function getBuyItemSilhouetteSvg(itemId: string): string {
  if (hasCsgoWeaponIcon(itemId)) {
    return renderCsgoWeaponIconHtml(itemId, 'buy-csgo-icon');
  }

  switch (itemId) {
    case 'kevlar':
      return (
        '<svg viewBox="0 0 64 44" fill="currentColor" aria-hidden="true">' +
        '<path d="M22 5h6l2 5h4l2-5h6l5 7-4 6v19H21V18l-4-6 5-7zm4 11v6h12v-6H26zm0 9v8h12v-8H26z"/>' +
        '</svg>'
      );
    case 'kevlar-helmet':
      return (
        '<svg viewBox="0 0 68 44" fill="currentColor" aria-hidden="true">' +
        '<path d="M18 16a11 11 0 0 1 22 0v4H18v-4zm-2 4h24l2 4H14l2-4zm15-1h5l2 5h4l2-5h5l4 6-3 5v11H30V30l-3-5 4-6z"/>' +
        '</svg>'
      );
    case 'defuse-kit':
      return (
        '<svg viewBox="0 0 64 44" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M18 35L31 20M46 35L33 20"/>' +
        '<path d="M28 19l-4-10 4-3 4 10M36 19l4-10-4-3-4 10" fill="currentColor" fill-opacity="0.25"/>' +
        '<circle cx="32" cy="20" r="2.6" fill="currentColor"/>' +
        '</svg>'
      );
    case 'tactical-shield':
      return (
        '<svg viewBox="0 0 64 44" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">' +
        '<rect x="19" y="5" width="26" height="34" rx="4" fill="currentColor" fill-opacity="0.22"/>' +
        '<rect x="24" y="10" width="16" height="6" rx="1.2" fill="currentColor"/>' +
        '</svg>'
      );
    case 'nvg':
      return (
        '<svg viewBox="0 0 64 44" fill="currentColor" aria-hidden="true">' +
        '<rect x="14" y="16" width="36" height="8" rx="3"/>' +
        '<circle cx="22" cy="24" r="7.5" fill="#0d1117" stroke="currentColor" stroke-width="2.8"/>' +
        '<circle cx="42" cy="24" r="7.5" fill="#0d1117" stroke="currentColor" stroke-width="2.8"/>' +
        '<rect x="29" y="10" width="6" height="7" rx="1.5"/>' +
        '</svg>'
      );
    case 'primammo':
    case 'secammo':
      return (
        '<svg viewBox="0 0 64 44" fill="currentColor" aria-hidden="true">' +
        '<path d="M18 16l3-9 3 9v20h-6V16zm11 0l3-9 3 9v20h-6V16zm11 0l3-9 3 9v20h-6V16z"/>' +
        '<rect x="16" y="34" width="32" height="4" rx="1"/>' +
        '</svg>'
      );
    case 'healthshot':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<rect x="20" y="13" width="8" height="22" rx="2"/>' +
        '<rect x="22.5" y="6" width="3" height="7"/>' +
        '<rect x="18" y="34" width="12" height="3" rx="1"/>' +
        '<path d="M24 20v8M20 24h8" stroke="#0d1117" stroke-width="2.2" stroke-linecap="round"/>' +
        '</svg>'
      );
    default:
      return (
        '<svg viewBox="0 0 96 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M10 15h72v5H52l-3 8h-6l2-8H26l-10 6h-6V15z"/>' +
        '</svg>'
      );
  }
}
