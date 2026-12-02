import { describe, expect, it } from 'vitest';
import { normalizeCs2goSkinCatalog } from '../render/CS2GoAssetCatalog.js';

describe('normalizeCs2goSkinCatalog', () => {
  it('groups the flat CS2 skin export by the application weapon slug', () => {
    const catalog = normalizeCs2goSkinCatalog([
      {
        id: '30_1462',
        weapon: 15,
        paint: 1462,
        name: 'Sultan',
        rarity: 'Mil-Spec Grade',
        image: '/skins/thumbs/30_1462.webp',
      },
      {
        id: '7_10006',
        weapon: 0,
        paint: 10006,
        name: 'Gold Arabesque',
        rarity: 'Covert',
        image: '/skins/thumbs/7_10006.webp',
      },
    ]);

    expect(catalog.weapons.tec9?.skins).toHaveLength(1);
    expect(catalog.weapons.tec9?.skins[0]).toMatchObject({
      id: '30_1462',
      name: 'Sultan',
      image: '/skins/thumbs/30_1462.webp',
    });
    expect(catalog.weapons['ak-47']?.skins[0]?.id).toBe('7_10006');
  });

  it('continues to accept the legacy weapon-keyed catalog format', () => {
    const catalog = normalizeCs2goSkinCatalog({
      weapons: {
        awp: { skins: [{ id: '9_1001', name: 'Test Finish' }] },
      },
    });

    expect(catalog.weapons.awp?.skins).toEqual([{ id: '9_1001', name: 'Test Finish' }]);
  });
});
