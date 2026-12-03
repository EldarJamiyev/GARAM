import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractMaterialManifestUrls,
  pickPrimaryColorTextureHash,
  selectTextureStreamSource,
  sliceRgba8Mip,
  sliceCompressedMips,
  resolveMaterialTint,
  resolveUvTransform,
} from '../maps/Cs2goMapMaterialHydrator.js';
import { MAP_REGISTRY } from '@garam/shared';

describe('CS2GO Map Material Hydrator & Dust2/Mirage Release Integrity', () => {
  it('extracts deduplicated material manifest URLs from map/skybox config', () => {
    const urls = extractMaterialManifestUrls({
      environmentMaterials: '/models/maps/inferno-environment/source.json',
      complexMaterials: '/models/maps/inferno-common-complex/source.json',
      legacyMaterials: '/models/maps/inferno-legacy/source.json',
      glassMaterials: '/models/maps/inferno-glass/source.json',
      waterMaterials: '/models/maps/inferno-water-09/source.json',
      lightmappedMaterials: '/models/maps/inferno-lightmapped-08/source.json',
      skyWorld: '/models/maps/inferno-skybox/source.json',
    });
    expect(urls).toEqual([
      '/models/maps/inferno-environment/source.json',
      '/models/maps/inferno-common-complex/source.json',
      '/models/maps/inferno-legacy/source.json',
      '/models/maps/inferno-glass/source.json',
      '/models/maps/inferno-lightmapped-08/source.json',
      '/models/maps/inferno-water-09/source.json',
    ]);
  });

  it('picks primary color texture hash according to CS2GO shader priority', () => {
    expect(
      pickPrimaryColorTextureHash({
        textures: { g_tNormal: 'aaa', g_tColor1: 'bbb', g_tColor: 'ccc' },
      })
    ).toBe('ccc');
    expect(
      pickPrimaryColorTextureHash({
        textures: { g_tNormal1: 'aaa', g_tColor1: 'bbb', g_tColor2: 'ddd' },
      })
    ).toBe('bbb');
    expect(
      pickPrimaryColorTextureHash({
        textures: { g_tGlassDust: 'ggg' },
      })
    ).toBe('ggg');
    expect(pickPrimaryColorTextureHash({ textures: { g_tNormal: 'nnn' } })).toBeNull();
  });

  it('selects BC7/BC1 compressed stream on capable hardware and RGBA8 fallback on software GL', () => {
    const bc7Tex = {
      format: 'BC7',
      srgb: true,
      file: 'abc.bin.gz',
      mips: [{ width: 1024, height: 1024, bytes: 1048576 }],
      fallbackFile: 'abc.rgba8.gz',
      fallbackMips: [
        { width: 1024, height: 1024, bytes: 4194304 },
        { width: 512, height: 512, bytes: 1048576 },
      ],
    };

    const hw = selectTextureStreamSource(bc7Tex, {
      supportsBptc: true,
      supportsS3tc: true,
      isSoftwareGl: false,
    });
    expect(hw?.kind).toBe('compressed');
    expect(hw?.format).toBe('BC7');
    expect(hw?.file).toBe('abc.bin.gz');

    const sw = selectTextureStreamSource(bc7Tex, {
      supportsBptc: true,
      supportsS3tc: true,
      isSoftwareGl: true,
    });
    expect(sw?.kind).toBe('rgba8');
    expect(sw?.file).toBe('abc.rgba8.gz');
    expect(sw?.maxDim).toBe(512);

    const noBptc = selectTextureStreamSource(bc7Tex, {
      supportsBptc: false,
      supportsS3tc: true,
      isSoftwareGl: false,
    });
    expect(noBptc?.kind).toBe('rgba8');
    expect(noBptc?.maxDim).toBe(1024);
  });

  it('slices exact RGBA8 mip respecting maxDim and copies buffer to prevent memory retention', () => {
    const mip0 = 16 * 16 * 4;
    const mip1 = 8 * 8 * 4;
    const mip2 = 4 * 4 * 4;
    const raw = new Uint8Array(mip0 + mip1 + mip2);
    raw.fill(11, 0, mip0);
    raw.fill(77, mip0, mip0 + mip1);
    raw.fill(99, mip0 + mip1);

    const sliced = sliceRgba8Mip(
      raw,
      [
        { width: 16, height: 16, bytes: mip0 },
        { width: 8, height: 8, bytes: mip1 },
        { width: 4, height: 4, bytes: mip2 },
      ],
      8
    );
    expect(sliced).not.toBeNull();
    expect(sliced!.width).toBe(8);
    expect(sliced!.height).toBe(8);
    expect(sliced!.data.byteLength).toBe(mip1);
    expect(sliced!.data[0]).toBe(77);
    // Ensure sliced buffer is detached from full raw ArrayBuffer
    expect(sliced!.data.buffer.byteLength).toBe(mip1);
  });

  it('slices packed compressed mip chains cleanly without overrunning buffer', () => {
    const raw = new Uint8Array(128 + 32 + 16);
    const mips = sliceCompressedMips(raw, [
      { width: 16, height: 16, bytes: 128 },
      { width: 8, height: 8, bytes: 32 },
      { width: 4, height: 4, bytes: 16 },
      { width: 2, height: 2, bytes: 16 }, // exceeds buffer, must stop safely
    ]);
    expect(mips.length).toBe(3);
    expect(mips[0].data.byteLength).toBe(128);
    expect(mips[2].width).toBe(4);
  });

  it('resolves material tint and UV transform safely', () => {
    expect(resolveMaterialTint({ VectorParams: { g_vColorTint: [0.8, 0.7, 0.6, 1] } })).toEqual([
      0.8, 0.7, 0.6,
    ]);
    expect(resolveMaterialTint({ VectorParams: { g_vColorTint: [0, 0, 0, 1] } })).toEqual([1, 1, 1]);
    expect(
      resolveUvTransform({
        VectorParams: { g_vTexCoordScale1: [2, 3], g_vTexCoordOffset1: [0.25, -0.5] },
      })
    ).toEqual({ scaleX: 2, scaleY: 3, offsetX: 0.25, offsetY: -0.5 });
  });

  it('verifies de_dust2, de_mirage, and de_cache CS2GO maps exist on disk while pruned duplicate GLBs remain absent', () => {
    const mapsDir = path.resolve(__dirname, '../../../assets/public/models/maps');

    const activeMaps: Array<{ id: keyof typeof MAP_REGISTRY; slug: string; hasConfig: boolean }> = [
      { id: 'de_dust2', slug: 'dust2', hasConfig: false },
      { id: 'de_mirage', slug: 'mirage', hasConfig: true },
      { id: 'de_cache', slug: 'cache', hasConfig: true },
    ];

    for (const m of activeMaps) {
      const desc = MAP_REGISTRY[m.id];
      expect(desc.isGlbArena, `${m.id} must be isGlbArena: true`).toBe(true);
      expect(fs.existsSync(path.join(mapsDir, `${m.slug}.glb.gz`)), `${m.slug}.glb.gz missing`).toBe(true);
      expect(fs.existsSync(path.join(mapsDir, `${m.slug}-sky.hdr`)), `${m.slug}-sky.hdr missing`).toBe(true);
      if (m.hasConfig) {
        expect(
          fs.existsSync(path.join(mapsDir, `${m.slug}-config.json`)),
          `${m.slug}-config.json missing`
        ).toBe(true);
      }
    }

    for (const removedSlug of ['inferno', 'nuke', 'vertigo']) {
      expect(
        fs.existsSync(path.join(mapsDir, `${removedSlug}.glb.gz`)),
        `${removedSlug}.glb.gz should remain pruned`
      ).toBe(false);
    }
  });
});
