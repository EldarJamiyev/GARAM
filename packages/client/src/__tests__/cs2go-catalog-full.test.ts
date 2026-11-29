import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CS2GO_WEAPON_LIST,
  CS2GO_KNIFE_LIST,
  CS2GO_GLOVE_FAMILIES,
  resolveCs2goUrl,
  resolveCs2goWeaponMapping,
  resolveCs2goKnifeMapping,
} from '../render/CS2GoAssetCatalog.js';

const ASSETS_PUBLIC = path.resolve(__dirname, '../../../../packages/assets/public');

describe('CS2GO Full Assets Catalog & Native Viewmodel Verification', () => {
  it('maps all 34 CS2 firearms, 22 knives, and 10 glove families', () => {
    expect(CS2GO_WEAPON_LIST).toHaveLength(34);
    expect(CS2GO_KNIFE_LIST).toHaveLength(22);
    expect(CS2GO_GLOVE_FAMILIES).toHaveLength(10);

    expect(resolveCs2goWeaponMapping('garam-47')?.slug).toBe('ak-47');
    expect(resolveCs2goWeaponMapping('vanguard-m4')?.slug).toBe('m4a1_s');
    expect(resolveCs2goWeaponMapping('sovereign-awp')?.slug).toBe('awp');
    expect(resolveCs2goKnifeMapping('karambit').icon).toBe('karambit');
    expect(resolveCs2goKnifeMapping('shadow_daggers').icon).toBe('shadow-daggers');
    expect(resolveCs2goUrl('/models/agents/view-hands.glb')).toBe('/cs2go-assets/models/agents/view-hands.glb');
  });

  it('verifies native hands, gloves, knives, music kits, skins, and maps exist in packages/assets/public', () => {
    expect(fs.existsSync(path.join(ASSETS_PUBLIC, 'models/agents/view-hands.glb'))).toBe(true);
    expect(fs.existsSync(path.join(ASSETS_PUBLIC, 'models/agents/roster/catalog.json'))).toBe(true);
    expect(fs.existsSync(path.join(ASSETS_PUBLIC, 'audio/music-kits/catalog.json'))).toBe(true);
    expect(fs.existsSync(path.join(ASSETS_PUBLIC, 'skins/catalog.json'))).toBe(true);
    expect(fs.existsSync(path.join(ASSETS_PUBLIC, 'skins/gloves/catalog.json'))).toBe(true);

    for (const g of CS2GO_GLOVE_FAMILIES) {
      expect(fs.existsSync(path.join(ASSETS_PUBLIC, `models/gloves/${g.itemId}.glb`))).toBe(true);
    }
    for (const k of CS2GO_KNIFE_LIST) {
      const p =
        k.cs2goIndex === 4
          ? path.join(ASSETS_PUBLIC, 'models/bayonet.glb')
          : path.join(ASSETS_PUBLIC, `models/animations/knives/${k.icon}.glb`);
      expect(fs.existsSync(p)).toBe(true);
    }
    for (const w of CS2GO_WEAPON_LIST) {
      expect(fs.existsSync(path.join(ASSETS_PUBLIC, `models/viewmodels/${w.slug}-hd.glb`))).toBe(true);
    }
  });
});
