import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CS2GO_WEAPON_LIST,
  CS2GO_KNIFE_LIST,
  CS2GO_GLOVE_FAMILIES,
  CS2GO_GRENADE_PATHS,
  CS2GO_GRENADE_SLUGS,
  CS2GO_KNIFE_WORLD_FILE,
  CS2GO_WEAPON_AUDIO,
  CS2GO_SOURCE_AUDIO,
  getCs2goUtilityAudioUrl,
  resolveCs2goUrl,
  resolveCs2goWeaponMapping,
  resolveCs2goKnifeMapping,
} from '../render/CS2GoAssetCatalog.js';

const ASSETS_ROOT = path.resolve(__dirname, '../../../../packages/assets');
const ASSETS_PUBLIC = path.join(ASSETS_ROOT, 'public');
const ZIP_INDEX_PATH = path.join(ASSETS_ROOT, 'cs2go-zip-index.json');

const zipIndex: { files: Record<string, unknown> } = fs.existsSync(ZIP_INDEX_PATH)
  ? (JSON.parse(fs.readFileSync(ZIP_INDEX_PATH, 'utf8')) as { files: Record<string, unknown> })
  : { files: {} };

function hasCs2goAsset(relPath: string): boolean {
  const normalized = relPath.replace(/^\/+/, '').replace(/^cs2go-assets\//, '');
  return fs.existsSync(path.join(ASSETS_PUBLIC, normalized)) || Boolean(zipIndex.files[normalized]);
}

describe('CS2GO Full Assets Catalog & Release Verification (cs2go-assets-v1)', () => {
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

  it('verifies all 34 firearms, 22 knives (1P & 3P world), 10 glove families, 6 grenades, C4, 6 maps, effects, and catalogs exist in cs2go-assets-v1', () => {
    expect(hasCs2goAsset('models/agents/view-hands.glb')).toBe(true);
    expect(hasCs2goAsset('models/agents/roster/catalog.json')).toBe(true);
    expect(hasCs2goAsset('models/agents/inspects/catalog.json')).toBe(true);
    expect(hasCs2goAsset('audio/music-kits/catalog.json')).toBe(true);
    expect(hasCs2goAsset('skins/catalog.json')).toBe(true);
    expect(hasCs2goAsset('skins/gloves/catalog.json')).toBe(true);
    expect(hasCs2goAsset('effects/tracer-core.png')).toBe(true);
    expect(hasCs2goAsset('effects/tracer-glow.png')).toBe(true);
    expect(hasCs2goAsset('models/c4.glb')).toBe(true);
    expect(hasCs2goAsset('models/animations/c4/plant.glb')).toBe(true);
    expect(hasCs2goAsset('audio/acoustics/dust2-pathing.bin.gz')).toBe(true);

    for (const g of CS2GO_GLOVE_FAMILIES) {
      expect(hasCs2goAsset(`models/gloves/${g.itemId}.glb`)).toBe(true);
    }

    for (const k of CS2GO_KNIFE_LIST) {
      const p1p =
        k.cs2goIndex === 4
          ? 'models/bayonet.glb'
          : `models/animations/knives/${k.icon}.glb`;
      expect(hasCs2goAsset(p1p)).toBe(true);
      const worldFile = CS2GO_KNIFE_WORLD_FILE[k.id];
      expect(worldFile).toBeTruthy();
      expect(hasCs2goAsset(`models/agents/inspects/animations/world/knife/${worldFile}`)).toBe(true);
    }

    for (const w of CS2GO_WEAPON_LIST) {
      expect(hasCs2goAsset(`models/viewmodels/${w.slug}.glb`)).toBe(true);
      expect(hasCs2goAsset(`models/viewmodels/${w.slug}-hd.glb`)).toBe(true);
    }

    for (const rel of Object.values(CS2GO_GRENADE_PATHS)) {
      expect(hasCs2goAsset(rel)).toBe(true);
    }
    for (const slug of new Set(Object.values(CS2GO_GRENADE_SLUGS))) {
      expect(hasCs2goAsset(`models/grenades/clips/${slug}/draw.glb`)).toBe(true);
      expect(hasCs2goAsset(`models/grenades/clips/${slug}/throw_overhand.glb`)).toBe(true);
    }

    for (const mapSlug of ['dust2', 'mirage', 'inferno', 'nuke', 'vertigo', 'cache']) {
      expect(hasCs2goAsset(`models/maps/${mapSlug}.glb.gz`)).toBe(true);
      expect(hasCs2goAsset(`models/maps/${mapSlug}-sky.hdr`)).toBe(true);
      expect(hasCs2goAsset(`models/maps/${mapSlug}-radar.png`)).toBe(true);
      expect(hasCs2goAsset(`models/maps/${mapSlug}-visibility.json`)).toBe(true);
    }
    expect(hasCs2goAsset('models/maps/dust2-cables.glb.gz')).toBe(true);
    expect(hasCs2goAsset('models/maps/nuke-lower-radar.png')).toBe(true);
    expect(hasCs2goAsset('models/maps/vertigo-lower-radar.png')).toBe(true);
  });

  it('verifies all 34 firearm audio sets, source cues, utility audio, and catalog counts exist in cs2go-assets-v1', () => {
    expect(Object.keys(CS2GO_WEAPON_AUDIO)).toHaveLength(34);
    for (const spec of Object.values(CS2GO_WEAPON_AUDIO)) {
      for (const rel of [spec.fire, spec.distant, spec.draw, spec.clipout, spec.clipin, spec.bolt, spec.zoom]) {
        if (rel) expect(hasCs2goAsset(rel)).toBe(true);
      }
    }

    for (const val of Object.values(CS2GO_SOURCE_AUDIO)) {
      const list = Array.isArray(val) ? val : [val];
      for (const rel of list) {
        expect(hasCs2goAsset(rel)).toBe(true);
      }
    }

    const kinds = ['he', 'flash', 'smoke', 'molotov', 'incendiary', 'decoy'] as const;
    const events = ['draw', 'pin', 'throw', 'bounce', 'explode'] as const;
    for (const k of kinds) {
      for (const e of events) {
        expect(hasCs2goAsset(getCs2goUtilityAudioUrl(k, e))).toBe(true);
      }
    }

    const agents = JSON.parse(fs.readFileSync(path.join(ASSETS_PUBLIC, 'models/agents/roster/catalog.json'), 'utf8')) as unknown[];
    const kitsRaw = JSON.parse(fs.readFileSync(path.join(ASSETS_PUBLIC, 'audio/music-kits/catalog.json'), 'utf8')) as
      | unknown[]
      | { kits?: unknown[] };
    const kits = Array.isArray(kitsRaw) ? kitsRaw : (kitsRaw.kits ?? []);
    const skins = JSON.parse(fs.readFileSync(path.join(ASSETS_PUBLIC, 'skins/catalog.json'), 'utf8')) as unknown[];
    expect(agents.length).toBeGreaterThanOrEqual(140);
    expect(kits.length).toBeGreaterThanOrEqual(110);
    expect(skins.length).toBeGreaterThanOrEqual(2000);
  });
});
