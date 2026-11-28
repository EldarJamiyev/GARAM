import { WEAPONS, ECONOMY } from '@garam/shared';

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
    case 'flashbang':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<rect x="18" y="13" width="12" height="22" rx="2.5"/>' +
        '<path d="M21 8h6v5h-6zM27 9l5 3v6h-2v-4l-3-2z"/>' +
        '<path d="M11 19l4 2-4 2m26-4l-4 2 4 2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        '</svg>'
      );
    case 'smoke-grenade':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<rect x="17" y="14" width="14" height="23" rx="2"/>' +
        '<rect x="20" y="9" width="8" height="5" rx="1"/>' +
        '<path d="M27 10l6 2v9h-2.4v-7.2L27 12.2z"/>' +
        '<rect x="17" y="21" width="14" height="3" fill="#0d1117" opacity="0.45"/>' +
        '</svg>'
      );
    case 'he-grenade':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<ellipse cx="24" cy="26" rx="9.5" ry="11"/>' +
        '<rect x="21" y="9" width="6" height="6" rx="1"/>' +
        '<path d="M27 10l6 3v7h-2.5v-5.3L27 12.4z"/>' +
        '<circle cx="17" cy="14" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
        '</svg>'
      );
    case 'molotov':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<path d="M21 12h6v5l4 6v14H17V23l4-6v-5z"/>' +
        '<path d="M24 5c2.5 2.4 2.8 4.8.4 7-2.2-1.8-2.2-4.6-.4-7z"/>' +
        '</svg>'
      );
    case 'usp-s':
      return (
        '<svg viewBox="0 0 92 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M10 11h34v2h34v5.5H44v3H32l-4.5 11H19l4-12.5H10V11z"/>' +
        '<path d="M30 19h7v3.5h-7z" fill="#0d1117" opacity="0.5"/>' +
        '</svg>'
      );
    case 'glock-18':
      return (
        '<svg viewBox="0 0 76 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M16 10h42v6.5H36l-4.5 14h-8.5l4-14.5H16V10z"/>' +
        '<path d="M35 17h7v3.2h-7z" fill="#0d1117" opacity="0.5"/>' +
        '</svg>'
      );
    case 'dual-elites':
      return (
        '<svg viewBox="0 0 94 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M8 7h32v5H25l-3 10h-6l2.6-10H8V7z"/>' +
        '<path d="M48 13h36v5H66l-3.2 11h-6.2l2.8-11H48v-5z"/>' +
        '</svg>'
      );
    case 'desert-eagle':
      return (
        '<svg viewBox="0 0 84 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M12 9h54v6.8H44l-3.5 3H32l-4.8 12.2h-8.4l4.4-13.6H12V9z"/>' +
        '<path d="M33 17.5h7v3.2h-7z" fill="#0d1117" opacity="0.5"/>' +
        '</svg>'
      );
    case 'leone-m3':
      return (
        '<svg viewBox="0 0 120 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 20l18-5h22v-2h68v3.5H76v3H52l-3.5 2.5H31l-12 6.5H6V20z"/>' +
        '</svg>'
      );
    case 'xm1014':
      return (
        '<svg viewBox="0 0 120 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 19l18-5h28v-1.5h60v3.8H74v3H49l-3.2 2.4h-8.2l-2.4 6.5h-6.6l2-6.5H19L8 27V19z"/>' +
        '</svg>'
      );
    case 'mp9':
      return (
        '<svg viewBox="0 0 98 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M12 13h14V9.5h36v3.5h22v4.2H62v3h-6.5l2 10.5h-6.4l-2.5-10.5H36l-2.4 8h-6.4l1.5-8H12V13z"/>' +
        '</svg>'
      );
    case 'mp5-navy':
      return (
        '<svg viewBox="0 0 108 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M8 14h16V10h42v4h28v4.2H66v2.8h-6.4l3 10.2h-6.6l-3.5-10.2H40l-2.4 7.8h-6l1.5-7.8H8V14z"/>' +
        '</svg>'
      );
    case 'p90':
      return (
        '<svg viewBox="0 0 102 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M12 13h64v3.4h16v4.6H74l-4.5 9.5H56l2.4-7H43l-2.6 7H27l3.5-7H12V13zm12-4h44v2.6H24V9z"/>' +
        '</svg>'
      );
    case 'clarion-famas':
      return (
        '<svg viewBox="0 0 116 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M8 16h28V8h38v8h34v4H78l-1.8 6H64l-1.8 5.2h-6.6l1.2-8H36l-2 8h-7l1.2-8H8V16zm34-5.2V16h26v-5.2H42z"/>' +
        '</svg>'
      );
    case 'defender-galil':
      return (
        '<svg viewBox="0 0 120 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 18l18-5h34v3h54v3.6H72l-2.2 4H64l2.4 7.6h-6.5l-3.2-8.4H41l-2.4 7.4h-6.5l1.2-7.4H22L10 27H6V18z"/>' +
        '</svg>'
      );
    case 'garam-47':
      return (
        '<svg viewBox="0 0 122 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 19l19-5.2h31l4 2.8h54v3.4H76l-2.8 3.6h-6.4l2.4 8.2h-6.8l-3.6-9.2H42l-2.4 7.8h-6.4l1.2-7.8H23L10 28H6v-9zm38-8.4h15v2.6H44v-2.6z"/>' +
        '</svg>'
      );
    case 'vanguard-m4':
      return (
        '<svg viewBox="0 0 128 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 16h20l4.5-3.8h32v2.8h18v-1.2h42v5.4H80.5V18H67l-2.4 10.2h-6l1.5-9.2H47l-2.2 7.8h-6l1.4-7.8H27.5L12 26.5H6V16zm29-6.6h18v2.8H35V9.4z"/>' +
        '</svg>'
      );
    case 'm4a4':
      return (
        '<svg viewBox="0 0 118 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 16h21l4.6-4h34v2.8h42v4.4H71l-2.4 10h-6l1.4-9H50l-2.2 7.6h-6l1.4-7.6H28L12 26.5H6V16zm30-6.6h17.5v2.8H36V9.4z"/>' +
        '</svg>'
      );
    case 'schmidt-scout':
      return (
        '<svg viewBox="0 0 130 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 19l22-4.8h38v2h58v3.2H68l-4 3.8H43l-1.8 5h-6l1.2-5H26L11 27.5H6V19zm37-10.2h22v3.8H43V8.8z"/>' +
        '</svg>'
      );
    case 'sovereign-awp':
    case 'scar20':
    case 'g3sg1':
      return (
        '<svg viewBox="0 0 132 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 18.5l22-5h35v2.2h63v3.8H68l-3.4 4.2H48l-2.6 6.8h-6.6l1.8-6.8H26L11 28H6v-9.5zm32-11h27v4.6H38V7.5z"/>' +
        '</svg>'
      );
    case 'aug':
    case 'sg553':
      return (
        '<svg viewBox="0 0 120 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M8 17h26l5-4h32v3h40v3.8H75l-2.2 5H62l1.8 6.5h-6.2l-2.4-7.2H40l-2 7.2h-6.6l1.4-7.2H22L10 27H8V17zm34-8.2h22v3.6H42V8.8z"/>' +
        '</svg>'
      );
    case 'm249':
    case 'negev':
      return (
        '<svg viewBox="0 0 128 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M6 17h22l4-4h40v3h48v4H78l-2 9H54l-2-8H38l-2 7h-6.5l1.5-7H18L8 26v-9zm30-7h26v2.6H36V10z"/>' +
        '</svg>'
      );
    case 'mac10':
    case 'mp7':
    case 'ump45':
    case 'pp-bizon':
      return (
        '<svg viewBox="0 0 98 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M14 12h48v4h22v4H62v3h-6l2 10h-6.5l-2.4-10H36l-2 7h-6l1.5-7H14V12z"/>' +
        '</svg>'
      );
    case 'mag7':
    case 'sawedoff':
      return (
        '<svg viewBox="0 0 110 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M12 18l16-4h68v4.5H68v3.5H44l-3 8.5h-7l2.5-8.5H24l-8 5h-4v-9z"/>' +
        '</svg>'
      );
    case 'p2000':
    case 'p250':
    case 'fiveseven':
    case 'tec9':
    case 'cz75a':
    case 'r8-revolver':
      return (
        '<svg viewBox="0 0 80 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M14 10h48v6.2H38l-4.5 14h-8.2l4.2-14.2H14V10z"/>' +
        '<path d="M36 17h7v3.2h-7z" fill="#0d1117" opacity="0.5"/>' +
        '</svg>'
      );
    case 'zeus-x27':
      return (
        '<svg viewBox="0 0 80 36" fill="currentColor" aria-hidden="true">' +
        '<path d="M16 10h40l6 4-6 4H36l-4 12h-8l3.5-12H16V10z"/>' +
        '<path d="M62 10l-4 5h5l-4 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        '</svg>'
      );
    case 'incendiary':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<rect x="17" y="13" width="14" height="24" rx="2"/>' +
        '<rect x="20" y="8" width="8" height="5" rx="1"/>' +
        '<path d="M24 18c2.6 2.5 2.8 5.2 0 7.4-2.8-2.2-2.6-4.9 0-7.4z" fill="#0d1117" opacity="0.6"/>' +
        '</svg>'
      );
    case 'decoy':
      return (
        '<svg viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">' +
        '<rect x="18" y="14" width="12" height="22" rx="2"/>' +
        '<rect x="21" y="9" width="6" height="5" rx="1"/>' +
        '<path d="M12 18l3 2-3 2m24-4l-3 2 3 2M12 27l3 2-3 2m24-4l-3 2 3 2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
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
