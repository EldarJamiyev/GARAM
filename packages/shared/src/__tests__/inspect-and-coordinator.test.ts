import { describe, it, expect } from 'vitest';
import {
  encodeCs2InspectLink,
  decodeCs2InspectLink,
} from '../economy/InspectLinkCodec.js';
import { LocalGameCoordinator } from '../economy/LocalGameCoordinator.js';

describe('M3 InspectLinkCodec & LocalGameCoordinator', () => {
  it('encodes and decodes CS2 Econ protobuf inspect URLs and !gen commands cleanly', () => {
    const link = encodeCs2InspectLink({
      weaponId: 'garam-47',
      paintindex: 490,
      paintseed: 661,
      paintwear: 0.035,
      statTrak: true,
      statTrakKills: 1337,
      customName: 'Sovereign AK',
      stickers: [
        { slot: 0, stickerId: 76, wear: 0.1, rotation: 15, offsetX: 0.02, offsetY: -0.01 },
        { slot: 3, stickerId: 58, wear: 0.0 },
      ],
      keychains: [{ slot: 0, charmId: 12, pattern: 42 }],
    });

    expect(link.startsWith('steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20')).toBe(true);
    const decoded = decodeCs2InspectLink(link);
    expect(decoded).not.toBeNull();
    expect(decoded!.defindex).toBe(7);
    expect(decoded!.weaponId).toBe('garam-47');
    expect(decoded!.paintindex).toBe(490);
    expect(decoded!.paintseed).toBe(661);
    expect(decoded!.paintwear).toBeCloseTo(0.035, 3);
    expect(decoded!.statTrak).toBe(true);
    expect(decoded!.statTrakKills).toBe(1337);
    expect(decoded!.customName).toBe('Sovereign AK');
    expect(decoded!.stickers).toHaveLength(2);
    expect(decoded!.stickers[0].stickerId).toBe(76);
    expect(decoded!.keychains[0].charmId).toBe(12);

    const gen = decodeCs2InspectLink('!gen 9 344 100 0.012 76 0');
    expect(gen).not.toBeNull();
    expect(gen!.weaponId).toBe('sovereign-awp');
    expect(gen!.paintindex).toBe(344);
    expect(gen!.paintseed).toBe(100);
    expect(gen!.stickers[0].stickerId).toBe(76);
  });

  it('tracks StatTrak kills, Storage Units, Case Unbox weights, and 10-item Trade-Up Contracts', () => {
    const gc = new LocalGameCoordinator();
    const unit = gc.createStorageUnit('Tourney Vault');

    const craftedIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const item = gc.addItem({
        weaponId: 'glock-18',
        paintId: `4_${1400 + i}`,
        paintName: 'Block-18',
        rarity: 'Mil-Spec Grade',
        wear: 0.1,
        seed: 100 + i,
        statTrak: false,
        statTrakKills: 0,
        stickers: [],
        keychains: [],
      });
      craftedIds.push(item.uid);
    }

    const tradeRes = gc.executeTradeUpContract(craftedIds, () => 0.25);
    expect(tradeRes.ok).toBe(true);
    expect(tradeRes.outputItem?.rarity).toBe('Restricted');
    expect(tradeRes.outputItem?.wear).toBeCloseTo(0.085, 3);
    expect(gc.listInventory()).toHaveLength(1);

    const stItem = gc.addItem({
      weaponId: 'garam-47',
      paintId: '7_1427',
      paintName: 'Inheritance',
      rarity: 'Covert',
      wear: 0.02,
      seed: 44,
      statTrak: true,
      statTrakKills: 0,
      stickers: [],
      keychains: [],
    });
    expect(gc.recordKillForItem(stItem.uid)).toBe(1);
    expect(gc.recordKillForItem(stItem.uid)).toBe(2);

    expect(gc.moveToStorageUnit(unit.id, [stItem.uid])).toBe(1);
    expect(gc.listInventory(false).some((i) => i.uid === stItem.uid)).toBe(false);
    expect(gc.retrieveFromStorageUnit(unit.id, [stItem.uid])).toBe(1);
    expect(gc.listInventory(false).some((i) => i.uid === stItem.uid)).toBe(true);

    // Roll Exceedingly Rare gold knife (< 0.0026)
    const goldUnbox = gc.unboxCase('kilowatt_case', () => 0.001);
    expect(goldUnbox?.rolledRarity).toBe('Exceedingly Rare');
    expect(goldUnbox?.item.weaponId).toBe('garam-karambit');

    const imported = gc.importInspectLink('!gen 7 490 661 0.04');
    expect(imported?.weaponId).toBe('garam-47');
  });
});
