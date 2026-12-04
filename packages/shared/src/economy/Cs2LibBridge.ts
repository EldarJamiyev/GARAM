import {
  CS2Economy,
  CS2EconomyInstance,
  CS2EconomyItem,
  CS2Inventory,
  CS2InventoryItem,
  CS2KeyValues,
  CS2KeyValues3,
  CS2Veto,
  CS2VetoAction,
  CS2VetoType,
  CS2ItemType,
  CS2ItemWear,
  CS2Team,
  CS2_ITEMS,
  CS2_ALL_MAPS,
  CS2_ANCIENT_MAP,
  CS2_ANUBIS_MAP,
  CS2_CACHE_MAP,
  CS2_DUST2_MAP,
  CS2_INFERNO_MAP,
  CS2_MIRAGE_MAP,
  CS2_NUKE_MAP,
  CS2_OVERPASS_MAP,
  CS2_TRAIN_MAP,
  CS2_VERTIGO_MAP,
  CS2_RARITIES,
  CS2_RARITY_ORDER,
  type CS2Item,
  type CS2ItemTranslationMap,
  type CS2Map,
  type CS2VetoMap,
  type CS2VetoEvent,
  type CS2VetoTeam,
  type CS2InventoryData,
  type CS2BaseInventoryItem,
  type CS2UnlockedItem,
} from '@ianlucas/cs2-lib';

export {
  CS2Economy,
  CS2EconomyInstance,
  CS2EconomyItem,
  CS2Inventory,
  CS2InventoryItem,
  CS2KeyValues,
  CS2KeyValues3,
  CS2Veto,
  CS2VetoAction,
  CS2VetoType,
  CS2ItemType,
  CS2ItemWear,
  CS2Team,
  CS2_ITEMS,
  CS2_ALL_MAPS,
  CS2_ANCIENT_MAP,
  CS2_ANUBIS_MAP,
  CS2_CACHE_MAP,
  CS2_DUST2_MAP,
  CS2_INFERNO_MAP,
  CS2_MIRAGE_MAP,
  CS2_NUKE_MAP,
  CS2_OVERPASS_MAP,
  CS2_TRAIN_MAP,
  CS2_VERTIGO_MAP,
  CS2_RARITIES,
  CS2_RARITY_ORDER,
};

export type {
  CS2Item,
  CS2ItemTranslationMap,
  CS2Map,
  CS2VetoMap,
  CS2VetoEvent,
  CS2VetoTeam,
  CS2InventoryData,
  CS2BaseInventoryItem,
  CS2UnlockedItem,
};

/**
 * Ensures the singleton `CS2Economy` catalog is populated with `CS2_ITEMS`.
 * Safe and idempotent to call before querying `CS2Economy`.
 */
export function ensureCs2EconomyLoaded(language?: CS2ItemTranslationMap): CS2EconomyInstance {
  if (CS2Economy.items.size === 0 || language !== undefined) {
    CS2Economy.load({
      items: CS2_ITEMS,
      language,
    });
  }
  return CS2Economy;
}

/**
 * Creates a `CS2Veto` session over the supplied CS2 map pool (defaults to the first 7 CS2 maps).
 */
export function createCs2Veto(
  type: CS2VetoType = CS2VetoType.BO1,
  maps: CS2Map[] = CS2_ALL_MAPS.slice(0, 7),
  startingTeam: CS2VetoTeam = 0
): CS2Veto {
  return new CS2Veto(type, maps, undefined, startingTeam);
}

/**
 * Strictly typed wrapper over `CS2KeyValues.parse`.
 */
export function parseCs2KeyValues<T = Record<string, unknown>>(data: string): T {
  return CS2KeyValues.parse<T>(data);
}

/**
 * Strictly typed wrapper over `CS2KeyValues3.parse`.
 */
export function parseCs2KeyValues3<T = Record<string, unknown>>(data: string): T {
  return CS2KeyValues3.parse<T>(data);
}
