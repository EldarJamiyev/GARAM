import {
  decodeCs2InspectLink,
  type InspectKeychainSpec,
  type InspectStickerSpec,
} from './InspectLinkCodec.js';

export type CosmeticRarity =
  | 'Consumer Grade'
  | 'Industrial Grade'
  | 'Mil-Spec Grade'
  | 'Restricted'
  | 'Classified'
  | 'Covert'
  | 'Exceedingly Rare';

export const RARITY_LADDER: readonly CosmeticRarity[] = [
  'Consumer Grade',
  'Industrial Grade',
  'Mil-Spec Grade',
  'Restricted',
  'Classified',
  'Covert',
  'Exceedingly Rare',
];

export interface CoordinatorInventoryItem {
  uid: string;
  weaponId: string;
  paintId: string;
  paintName: string;
  rarity: CosmeticRarity;
  wear: number;
  seed: number;
  statTrak: boolean;
  statTrakKills: number;
  nameTag?: string;
  stickers: InspectStickerSpec[];
  keychains: InspectKeychainSpec[];
  inStorageUnitId?: string;
}

export interface StorageUnitRecord {
  id: string;
  name: string;
  capacity: number;
  itemUids: string[];
}

export interface CaseDropPool {
  id: string;
  name: string;
  pools: {
    'Mil-Spec Grade': Array<{ weaponId: string; paintId: string; paintName: string }>;
    Restricted: Array<{ weaponId: string; paintId: string; paintName: string }>;
    Classified: Array<{ weaponId: string; paintId: string; paintName: string }>;
    Covert: Array<{ weaponId: string; paintId: string; paintName: string }>;
    'Exceedingly Rare': Array<{ weaponId: string; paintId: string; paintName: string }>;
  };
}

export const BUILTIN_CASES: readonly CaseDropPool[] = [
  {
    id: 'kilowatt_case',
    name: 'Kilowatt Case',
    pools: {
      'Mil-Spec Grade': [
        { weaponId: 'glock-18', paintId: '4_1420', paintName: 'Block-18' },
        { weaponId: 'usp-s', paintId: '61_1421', paintName: 'Jawbreaker' },
        { weaponId: 'mac10', paintId: '17_1422', paintName: 'Light Box' },
      ],
      Restricted: [
        { weaponId: 'mp7', paintId: '33_1423', paintName: 'Just Smile' },
        { weaponId: 'm4a4', paintId: '16_1424', paintName: 'Etch Lord' },
      ],
      Classified: [
        { weaponId: 'vanguard-m4', paintId: '60_1425', paintName: 'Black Lotus' },
        { weaponId: 'zeus-x27', paintId: '31_1426', paintName: 'Olympus' },
      ],
      Covert: [
        { weaponId: 'garam-47', paintId: '7_1427', paintName: 'Inheritance' },
        { weaponId: 'sovereign-awp', paintId: '9_1428', paintName: 'Chrome Cannon' },
      ],
      'Exceedingly Rare': [
        { weaponId: 'garam-karambit', paintId: '507_418', paintName: 'Karambit | Doppler' },
        { weaponId: 'garam-karambit', paintId: '507_38', paintName: 'Karambit | Fade' },
      ],
    },
  },
];

export class LocalGameCoordinator {
  private items = new Map<string, CoordinatorInventoryItem>();
  private storageUnits = new Map<string, StorageUnitRecord>();
  private nextUidCounter = 1;

  public addItem(input: Omit<CoordinatorInventoryItem, 'uid'>): CoordinatorInventoryItem {
    const uid = `gc_item_${this.nextUidCounter++}`;
    const rec: CoordinatorInventoryItem = {
      ...input,
      uid,
      stickers: [...input.stickers],
      keychains: [...input.keychains],
    };
    this.items.set(uid, rec);
    return rec;
  }

  public getItem(uid: string): CoordinatorInventoryItem | undefined {
    return this.items.get(uid);
  }

  public listInventory(includeStored = false): CoordinatorInventoryItem[] {
    const out: CoordinatorInventoryItem[] = [];
    for (const item of this.items.values()) {
      if (!includeStored && item.inStorageUnitId) continue;
      out.push(item);
    }
    return out;
  }

  public recordKillForItem(uid: string): number | null {
    const item = this.items.get(uid);
    if (!item || !item.statTrak) return null;
    item.statTrakKills++;
    return item.statTrakKills;
  }

  public createStorageUnit(name: string, capacity = 1000): StorageUnitRecord {
    const id = `storage_${this.storageUnits.size + 1}`;
    const unit: StorageUnitRecord = {
      id,
      name: name.trim().slice(0, 24) || 'Storage Unit',
      capacity,
      itemUids: [],
    };
    this.storageUnits.set(id, unit);
    return unit;
  }

  public moveToStorageUnit(unitId: string, itemUids: readonly string[]): number {
    const unit = this.storageUnits.get(unitId);
    if (!unit) return 0;
    let moved = 0;
    for (const uid of itemUids) {
      if (unit.itemUids.length >= unit.capacity) break;
      const item = this.items.get(uid);
      if (!item || item.inStorageUnitId) continue;
      item.inStorageUnitId = unitId;
      unit.itemUids.push(uid);
      moved++;
    }
    return moved;
  }

  public retrieveFromStorageUnit(unitId: string, itemUids: readonly string[]): number {
    const unit = this.storageUnits.get(unitId);
    if (!unit) return 0;
    let pulled = 0;
    const wanted = new Set(itemUids);
    unit.itemUids = unit.itemUids.filter((uid) => {
      if (!wanted.has(uid)) return true;
      const item = this.items.get(uid);
      if (item) {
        delete item.inStorageUnitId;
        pulled++;
      }
      return false;
    });
    return pulled;
  }

  public unboxCase(
    caseId: string,
    rng: () => number = Math.random
  ): { item: CoordinatorInventoryItem; rolledRarity: CosmeticRarity } | null {
    const box = BUILTIN_CASES.find((c) => c.id === caseId) ?? BUILTIN_CASES[0];
    if (!box) return null;

    // CS2 official Chinese-disclosure drop table weights
    const roll = rng();
    const rolledRarity: CosmeticRarity =
      roll < 0.0026
        ? 'Exceedingly Rare'
        : roll < 0.009
          ? 'Covert'
          : roll < 0.041
            ? 'Classified'
            : roll < 0.2008
              ? 'Restricted'
              : 'Mil-Spec Grade';

    const pool = box.pools[rolledRarity];
    const picked = pool[Math.floor(rng() * pool.length) % pool.length];
    const wear = Number((0.005 + rng() * 0.65).toFixed(5));
    const seed = Math.floor(rng() * 1001);
    const statTrak = rng() < 0.1;

    const item = this.addItem({
      weaponId: picked.weaponId,
      paintId: picked.paintId,
      paintName: picked.paintName,
      rarity: rolledRarity,
      wear,
      seed,
      statTrak,
      statTrakKills: 0,
      stickers: [],
      keychains: [],
    });
    return { item, rolledRarity };
  }

  public executeTradeUpContract(
    inputUids: readonly string[],
    rng: () => number = Math.random
  ): { ok: boolean; reason?: string; outputItem?: CoordinatorInventoryItem } {
    if (inputUids.length !== 10) {
      return { ok: false, reason: 'Trade-Up Contract requires exactly 10 items.' };
    }
    const unique = new Set(inputUids);
    if (unique.size !== 10) {
      return { ok: false, reason: 'All 10 contract items must be distinct.' };
    }

    const inputs: CoordinatorInventoryItem[] = [];
    for (const uid of inputUids) {
      const item = this.items.get(uid);
      if (!item || item.inStorageUnitId) {
        return { ok: false, reason: `Item ${uid} not available in active inventory.` };
      }
      inputs.push(item);
    }

    const baseRarity = inputs[0].rarity;
    const baseStatTrak = inputs[0].statTrak;
    if (baseRarity === 'Covert' || baseRarity === 'Exceedingly Rare') {
      return { ok: false, reason: `Cannot trade up ${baseRarity} items.` };
    }
    if (inputs.some((i) => i.rarity !== baseRarity || i.statTrak !== baseStatTrak)) {
      return {
        ok: false,
        reason: 'All 10 items must share identical rarity tier and StatTrak status.',
      };
    }

    const nextRarityIdx = RARITY_LADDER.indexOf(baseRarity) + 1;
    const targetRarity = RARITY_LADDER[nextRarityIdx] ?? 'Covert';
    const avgWear = inputs.reduce((acc, it) => acc + it.wear, 0) / 10;
    const outWear = Number(Math.max(0.001, Math.min(0.99, avgWear * 0.85)).toFixed(5));

    // Consume all 10 input items atomically
    for (const uid of inputUids) {
      this.items.delete(uid);
    }

    const box = BUILTIN_CASES[0];
    const targetPool =
      box.pools[targetRarity as keyof CaseDropPool['pools']] ?? box.pools.Covert;
    const picked = targetPool[Math.floor(rng() * targetPool.length) % targetPool.length];

    const outputItem = this.addItem({
      weaponId: picked.weaponId,
      paintId: picked.paintId,
      paintName: picked.paintName,
      rarity: targetRarity,
      wear: outWear,
      seed: Math.floor(rng() * 1001),
      statTrak: baseStatTrak,
      statTrakKills: 0,
      stickers: [],
      keychains: [],
    });

    return { ok: true, outputItem };
  }

  public importInspectLink(linkOrGen: string): CoordinatorInventoryItem | null {
    const decoded = decodeCs2InspectLink(linkOrGen);
    if (!decoded) return null;
    const rarity = RARITY_LADDER[Math.max(0, Math.min(RARITY_LADDER.length - 1, decoded.rarity))] ?? 'Covert';
    return this.addItem({
      weaponId: decoded.weaponId,
      paintId: `${decoded.defindex}_${decoded.paintindex}`,
      paintName: `Inspect #${decoded.paintindex}`,
      rarity,
      wear: decoded.paintwear,
      seed: decoded.paintseed,
      statTrak: decoded.statTrak,
      statTrakKills: decoded.statTrakKills,
      ...(decoded.customName ? { nameTag: decoded.customName } : {}),
      stickers: decoded.stickers,
      keychains: decoded.keychains,
    });
  }
}
