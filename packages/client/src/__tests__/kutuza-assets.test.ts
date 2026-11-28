import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { AssetManager } from '../render/AssetManager.js';
import {
  KutuzaManifest,
  KUTUZA_OPERATOR_POOLS,
  KUTUZA_KNIFE_CATALOG,
  KUTUZA_BULLET_CALIBER_MODELS,
  KUTUZA_MISC_MODELS,
  KUTUZA_OPERATOR_ROTATION,
  KUTUZA_WEAPON_1P_ROTATION,
  KUTUZA_WEAPON_3P_ROTATION,
  getAllReferencedKutuzaIds,
  getKutuzaUrls,
  pickKutuzaOperatorId,
  resolveKutuzaModelById,
  resolveKutuzaWeaponEntry,
} from '../render/KutuzaAssetCatalog.js';
import {
  WEAPON_AUDIO_CATALOG,
  KNIFE_AUDIO_FAMILIES,
  FOOTSTEP_AUDIO_POOLS,
  getAllCatalogAudioPaths,
  getWeaponPreloadPaths,
} from '../audio/CS2AudioCatalog.js';
import { canonicalizeWorldWeapon } from '../render/OperatorArmIK.js';

interface NodeFsSubset {
  readFileSync(path: string, encoding: 'utf8'): string;
  existsSync(path: string): boolean;
}

function urlToLocalPath(u: URL): string {
  const p = decodeURIComponent(u.pathname);
  return /^\/[A-Za-z]:/.test(p) ? p.slice(1) : p;
}

const NODE_FS_MODULE = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS_MODULE)) as NodeFsSubset;

const KUTUZA_MANIFEST_PATH = urlToLocalPath(
  new URL('../../public/models/kutuza-manifest.json', import.meta.url)
);
const AUDIO_MANIFEST_PATH = urlToLocalPath(
  new URL('../../public/audio/audio-manifest.json', import.meta.url)
);

describe('Kutuza CS2 3D & Local Audio Asset Integration', () => {
  const kutuzaManifest = JSON.parse(
    fsMod.readFileSync(KUTUZA_MANIFEST_PATH, 'utf8')
  ) as KutuzaManifest;

  const audioManifest = JSON.parse(fsMod.readFileSync(AUDIO_MANIFEST_PATH, 'utf8')) as {
    totalFiles: number;
    groups: Record<string, string[]>;
  };

  it('indexes all 163 Kutuza GLBs and resolves every GARAM weapon, grenade, and C4', () => {
    expect(kutuzaManifest.totalGlbs).toBe(163);
    expect(kutuzaManifest.models.length).toBe(163);

    const requiredWeapons = [
      'garam-47',
      'vanguard-m4',
      'm4a4',
      'mp9',
      'sovereign-awp',
      'desert-eagle',
      'usp-s',
      'glock-18',
      'garam-karambit',
      'clarion-famas',
      'defender-galil',
      'schmidt-scout',
      'p90',
      'leone-m3',
      'xm1014',
      'dual-elites',
      'mp5-navy',
      'smoke-grenade',
      'flashbang',
      'he-grenade',
      'molotov',
      'pulse-core',
    ];

    for (const weaponId of requiredWeapons) {
      const entry = resolveKutuzaWeaponEntry(kutuzaManifest, weaponId);
      expect(entry, `Missing Kutuza model mapping for ${weaponId}`).not.toBeNull();
      const urls = getKutuzaUrls(entry!);
      expect(urls.length).toBe(2);
      expect(urls[0]).toContain('https://raw.githubusercontent.com/EldarJamiyev/GARAM/assets-glb/');
      expect(urls[1]).toContain('https://cdn.jsdelivr.net/gh/EldarJamiyev/GARAM@assets-glb/');
    }
  });

  it('resolves every curated Vanguard and Syndicate Kutuza operator variant deterministically', () => {
    for (const team of ['Vanguard', 'Syndicate'] as const) {
      for (const id of KUTUZA_OPERATOR_POOLS[team]) {
        const entry = resolveKutuzaModelById(kutuzaManifest, id);
        expect(entry, `Missing Kutuza operator entry ${id}`).not.toBeNull();
        expect(entry!.category).toBe('characters');
        expect(entry!.subcategory).toBe(
          team === 'Vanguard' ? 'counter-terrorist' : 'terrorist'
        );
      }
    }

    expect(pickKutuzaOperatorId('Vanguard', '', 'ct_sas_ctm_sas')).toBe('ct_sas_ctm_sas');
    expect(pickKutuzaOperatorId('Syndicate', '', 't_phoenix_tm_phoenix')).toBe(
      't_phoenix_tm_phoenix'
    );
    expect(pickKutuzaOperatorId('Vanguard', 'BOT Alpha')).toBe(
      pickKutuzaOperatorId('Vanguard', 'BOT Alpha')
    );

    const botVariants = new Set(
      ['BOT Alpha', 'BOT Bravo', 'BOT Charlie', 'BOT Delta', 'BOT Echo', 'BOT Foxtrot'].map((n) =>
        pickKutuzaOperatorId('Vanguard', n)
      )
    );
    expect(botVariants.size).toBeGreaterThanOrEqual(3);
  });

  it('achieves 100% coverage of all 163 Kutuza GLBs (34 firearms, 22 knives, 6 grenades, 10 bullets/casings, 6 props, 85 operators)', () => {
    expect(kutuzaManifest.totalGlbs).toBe(163);
    expect(kutuzaManifest.models.length).toBe(163);
    expect(KUTUZA_KNIFE_CATALOG.length).toBe(22);
    expect(Object.keys(KUTUZA_BULLET_CALIBER_MODELS).length).toBe(5);
    expect(Object.keys(KUTUZA_MISC_MODELS).length).toBe(6);
    expect(KUTUZA_OPERATOR_POOLS.Vanguard.length).toBe(36);
    expect(KUTUZA_OPERATOR_POOLS.Syndicate.length).toBe(49);

    const manifestIds = new Set(kutuzaManifest.models.map((m) => m.id));
    const referencedIds = new Set(getAllReferencedKutuzaIds());

    const unreferencedGlbs = [...manifestIds].filter((id) => !referencedIds.has(id));
    const unknownGlbs = [...referencedIds].filter((id) => !manifestIds.has(id));

    expect(unreferencedGlbs, `Unreferenced Kutuza GLBs: ${unreferencedGlbs.join(', ')}`).toEqual([]);
    expect(unknownGlbs, `Unknown referenced GLBs: ${unknownGlbs.join(', ')}`).toEqual([]);
    expect(referencedIds.size).toBe(163);
  });

  it('achieves 100% coverage of all 1,106 audio files in audio-manifest.json and verifies every file exists on disk', () => {
    expect(audioManifest.totalFiles).toBe(1106);

    const manifestSet = new Set<string>();
    for (const list of Object.values(audioManifest.groups)) {
      for (const p of list) manifestSet.add(p);
    }

    const catalogPaths = getAllCatalogAudioPaths();
    const catalogSet = new Set(catalogPaths);

    const unreferencedAudio = [...manifestSet].filter((p) => !catalogSet.has(p));
    const unknownAudio = [...catalogSet].filter((p) => !manifestSet.has(p));

    expect(
      unreferencedAudio,
      `Unreferenced audio files (${unreferencedAudio.length}): ${unreferencedAudio.slice(0, 20).join(', ')}`
    ).toEqual([]);
    expect(
      unknownAudio,
      `Unknown catalog audio files (${unknownAudio.length}): ${unknownAudio.slice(0, 20).join(', ')}`
    ).toEqual([]);
    expect(catalogSet.size).toBe(1106);

    for (const audioPath of catalogPaths) {
      const diskPath = urlToLocalPath(
        new URL(`../../public/${audioPath.replace(/^\//, '')}`, import.meta.url)
      );
      expect(fsMod.existsSync(diskPath), `Missing audio file on disk: ${diskPath}`).toBe(true);
    }

    // All 35 firearm/equipment audio entries, 9 knife families, and 10 footstep surfaces
    expect(Object.keys(WEAPON_AUDIO_CATALOG).length).toBeGreaterThanOrEqual(35);
    expect(Object.keys(KNIFE_AUDIO_FAMILIES).length).toBe(9);
    expect(Object.keys(FOOTSTEP_AUDIO_POOLS).length).toBe(10);
    expect(getWeaponPreloadPaths('clarion-famas').length).toBeGreaterThanOrEqual(4);
    expect(getWeaponPreloadPaths('aug').length).toBeGreaterThanOrEqual(4);
    expect(getWeaponPreloadPaths('r8-revolver').length).toBeGreaterThanOrEqual(4);
  });

  it('normalizes Kutuza +X firearms (including wide Dual Berettas) to canonical 1P (-Z) and 3P (+Z) using explicit muzzle bone', () => {
    const buildSyntheticDualBerettas = () => {
      const inner = new THREE.Group();
      // Two side-by-side pistols spaced 0.55m across Z, barrels pointing +X (length 0.26m)
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.55));
      mesh.position.set(0.12, 0.04, -0.25);
      inner.add(mesh);

      const handR = new THREE.Object3D();
      handR.name = 'weapon_hand_r';
      handR.position.set(0.0, 0.0, 0.0);
      const muzzle = new THREE.Object3D();
      muzzle.name = 'muzzle';
      muzzle.position.set(0.22, 0.08, 0.0);
      handR.add(muzzle);
      inner.add(handR);
      return inner;
    };

    // 1P Viewmodel orientation -> barrel strictly along -Z
    const wrapper1P = new THREE.Group();
    const inner1P = buildSyntheticDualBerettas();
    inner1P.rotation.set(...KUTUZA_WEAPON_1P_ROTATION);
    wrapper1P.add(inner1P);
    const meta1P = AssetManager.normalizeGLB(wrapper1P, inner1P, {
      targetLength: 0.52,
      anchorBoneName: 'weapon_hand_r',
    });
    expect(meta1P.anchorBoneFound).toBe(true);
    expect(meta1P.barrelAxisLocal.z).toBe(-1);
    expect(meta1P.muzzleTipLocal.z).toBeLessThan(-0.15);

    // 3P World orientation -> barrel strictly along +Z
    const wrapper3P = new THREE.Group();
    const inner3P = buildSyntheticDualBerettas();
    inner3P.rotation.set(...KUTUZA_WEAPON_3P_ROTATION);
    wrapper3P.add(inner3P);
    const meta3P = AssetManager.normalizeGLB(wrapper3P, inner3P, {
      targetLength: 0.50,
      anchorBoneName: 'weapon_hand_r',
    });
    expect(meta3P.barrelAxisLocal.z).toBe(1);
    expect(meta3P.muzzleTipLocal.z).toBeGreaterThan(0.15);

    const canonical = canonicalizeWorldWeapon(wrapper3P);
    canonical.updateMatrixWorld(true);
    expect((wrapper3P.userData.barrelAxisLocal as THREE.Vector3).z).toBe(1);
  });

  it('normalizes Kutuza +X operator skeleton to canonical GARAM character space (+Z forward, +X left, feet at Y=0)', () => {
    const wrapper = new THREE.Group();
    const inner = new THREE.Group();
    // Synthetic Kutuza operator: depth along X (0.57m), height along Y (2.0m), arm span along Z (1.23m)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.57, 2.0, 1.23));
    body.position.set(0, 1.0, 0);
    inner.add(body);

    const handL = new THREE.Object3D();
    handL.name = 'hand_l';
    handL.position.set(-0.03, 1.12, -0.54);
    const handR = new THREE.Object3D();
    handR.name = 'hand_r';
    handR.position.set(-0.03, 1.12, 0.54);
    const ballL = new THREE.Object3D();
    ballL.name = 'ball_l';
    ballL.position.set(0.05, 0.03, -0.15);
    const ankleL = new THREE.Object3D();
    ankleL.name = 'ankle_l';
    ankleL.position.set(-0.09, 0.11, -0.11);
    inner.add(handL, handR, ballL, ankleL);

    inner.rotation.set(...KUTUZA_OPERATOR_ROTATION);
    wrapper.add(inner);

    const meta = AssetManager.normalizeGLB(wrapper, inner, {
      targetHeight: 1.82,
      centerAtFeet: true,
    });
    expect(meta.normalizedBounds.min.y).toBeCloseTo(0, 3);
    expect(meta.normalizedBounds.max.y).toBeCloseTo(1.82, 2);

    const posHandL = new THREE.Vector3();
    const posHandR = new THREE.Vector3();
    const posBallL = new THREE.Vector3();
    const posAnkleL = new THREE.Vector3();
    handL.getWorldPosition(posHandL);
    handR.getWorldPosition(posHandR);
    ballL.getWorldPosition(posBallL);
    ankleL.getWorldPosition(posAnkleL);

    // Canonical GARAM space: Left is +X, Right is -X, Toes (ball) ahead of Heel (ankle) along +Z
    expect(posHandL.x).toBeGreaterThan(0.35);
    expect(posHandR.x).toBeLessThan(-0.35);
    expect(posBallL.z).toBeGreaterThan(posAnkleL.z + 0.08);
  });
});
