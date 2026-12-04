import { WEAPONS } from '../constants/weapons.js';

export type LoadoutTier = 'pistols' | 'midTier' | 'rifles';
export type DeckFaction = 'Vanguard' | 'Syndicate';

export interface FactionLoadoutDeck {
  /** Slot 0 is always the equipped starter pistol ('usp-s' / 'p2000' for CT, 'glock-18' for T) */
  pistols: [string, string, string, string, string];
  midTier: [string, string, string, string, string];
  rifles: [string, string, string, string, string];
}

export interface PlayerLoadoutDecks {
  Vanguard: FactionLoadoutDeck;
  Syndicate: FactionLoadoutDeck;
}

export const DEFAULT_VANGUARD_DECK: FactionLoadoutDeck = {
  pistols: ['usp-s', 'p2000', 'p250', 'fiveseven', 'desert-eagle'],
  midTier: ['mp9', 'mp5-navy', 'ump45', 'xm1014', 'p90'],
  rifles: ['clarion-famas', 'vanguard-m4', 'm4a4', 'schmidt-scout', 'sovereign-awp'],
};

export const DEFAULT_SYNDICATE_DECK: FactionLoadoutDeck = {
  pistols: ['glock-18', 'p250', 'dual-elites', 'tec9', 'desert-eagle'],
  midTier: ['mac10', 'mp5-navy', 'ump45', 'xm1014', 'p90'],
  rifles: ['defender-galil', 'garam-47', 'sg553', 'schmidt-scout', 'sovereign-awp'],
};

export function createDefaultLoadoutDecks(): PlayerLoadoutDecks {
  return {
    Vanguard: {
      pistols: [...DEFAULT_VANGUARD_DECK.pistols] as FactionLoadoutDeck['pistols'],
      midTier: [...DEFAULT_VANGUARD_DECK.midTier] as FactionLoadoutDeck['midTier'],
      rifles: [...DEFAULT_VANGUARD_DECK.rifles] as FactionLoadoutDeck['rifles'],
    },
    Syndicate: {
      pistols: [...DEFAULT_SYNDICATE_DECK.pistols] as FactionLoadoutDeck['pistols'],
      midTier: [...DEFAULT_SYNDICATE_DECK.midTier] as FactionLoadoutDeck['midTier'],
      rifles: [...DEFAULT_SYNDICATE_DECK.rifles] as FactionLoadoutDeck['rifles'],
    },
  };
}

export function getEligibleDeckWeaponsForTier(
  faction: DeckFaction,
  tier: LoadoutTier
): string[] {
  const out: string[] = [];
  for (const def of Object.values(WEAPONS)) {
    if (classifyWeaponLoadoutTier(def.id) !== tier) continue;
    if (!canFactionEquipInDeck(faction, def.id)) continue;
    out.push(def.id);
  }
  return out;
}

export function sanitizeLoadoutDecks(raw?: Partial<PlayerLoadoutDecks> | null): PlayerLoadoutDecks {
  const defaults = createDefaultLoadoutDecks();
  const sanitizeFaction = (
    faction: DeckFaction,
    candidate?: Partial<FactionLoadoutDeck> | null
  ): FactionLoadoutDeck => {
    const base = defaults[faction];
    if (!candidate) return base;
    const out: FactionLoadoutDeck = {
      pistols: [...base.pistols] as FactionLoadoutDeck['pistols'],
      midTier: [...base.midTier] as FactionLoadoutDeck['midTier'],
      rifles: [...base.rifles] as FactionLoadoutDeck['rifles'],
    };
    for (const tier of ['pistols', 'midTier', 'rifles'] as const) {
      const row = candidate[tier];
      if (!Array.isArray(row)) continue;
      for (let i = 0; i < 5; i++) {
        const wId = row[i];
        if (typeof wId === 'string') {
          equipWeaponInLoadoutDeck(out, faction, tier, i, wId);
        }
      }
    }
    return out;
  };
  return {
    Vanguard: sanitizeFaction('Vanguard', raw?.Vanguard),
    Syndicate: sanitizeFaction('Syndicate', raw?.Syndicate),
  };
}

export function classifyWeaponLoadoutTier(weaponId: string): LoadoutTier | null {
  const def = WEAPONS[weaponId];
  if (!def || def.id === 'zeus-x27') return null;
  if (def.category === 'pistol') return 'pistols';
  if (def.category === 'smg' || def.category === 'shotgun' || def.category === 'shield') {
    return 'midTier';
  }
  if (def.category === 'rifle' || def.category === 'sniper') {
    return 'rifles';
  }
  return null;
}

export function canFactionEquipInDeck(faction: DeckFaction, weaponId: string): boolean {
  const def = WEAPONS[weaponId];
  if (!def || classifyWeaponLoadoutTier(weaponId) === null) return false;
  if (!def.factionRestriction || def.factionRestriction === 'Any') return true;
  return def.factionRestriction === faction;
}

/**
 * Equips `weaponId` into a 5-slot tier (`slotIndex` 0..4) of a faction's 15-slot CS2 deck.
 * If `weaponId` is already present in another slot of the same tier, swaps the two slots cleanly.
 * Enforces starter-pistol rule on `pistols[0]` (`usp-s`/`p2000` for Vanguard, `glock-18` for Syndicate).
 */
export function equipWeaponInLoadoutDeck(
  deck: FactionLoadoutDeck,
  faction: DeckFaction,
  tier: LoadoutTier,
  slotIndex: number,
  weaponId: string
): boolean {
  if (slotIndex < 0 || slotIndex > 4 || !Number.isInteger(slotIndex)) return false;
  if (classifyWeaponLoadoutTier(weaponId) !== tier) return false;
  if (!canFactionEquipInDeck(faction, weaponId)) return false;

  if (tier === 'pistols' && slotIndex === 0) {
    const validStarters =
      faction === 'Vanguard' ? ['usp-s', 'p2000'] : ['glock-18'];
    if (!validStarters.includes(weaponId)) return false;
  }

  const row = deck[tier];
  const existingIdx = row.indexOf(weaponId);
  if (existingIdx === slotIndex) return true;

  if (existingIdx >= 0) {
    // Prevent swapping a non-starter pistol into pistols[0]
    if (tier === 'pistols' && existingIdx === 0) {
      const displaced = row[slotIndex];
      const validStarters =
        faction === 'Vanguard' ? ['usp-s', 'p2000'] : ['glock-18'];
      if (!validStarters.includes(displaced)) return false;
    }
    const prev = row[slotIndex];
    row[slotIndex] = weaponId;
    row[existingIdx] = prev;
    return true;
  }

  row[slotIndex] = weaponId;
  return true;
}
