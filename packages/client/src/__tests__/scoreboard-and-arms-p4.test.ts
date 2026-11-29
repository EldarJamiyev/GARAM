import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  computeScoreboardHalves,
  orderScoreboardRows,
  buildScoreboardRowsHtml,
  type ScoreboardPlayerData,
} from '../ui/ScoreboardRenderer.js';
import {
  classifyCS2ArmMaterialRole,
  remasterCrimsonKarambitMesh,
} from '../viewmodel/ArmsTextureRemaster.js';
import { applyFactionGloveTint } from '../viewmodel/WeaponViewmodel.js';

function makePlayer(
  overrides: Partial<ScoreboardPlayerData> & {
    id: string;
    name: string;
    team: 'Vanguard' | 'Syndicate';
  }
): ScoreboardPlayerData {
  return {
    kills: 0,
    deaths: 0,
    assists: 0,
    adr: 85,
    cash: 3200,
    isAlive: true,
    ping: 16,
    ...overrides,
  };
}

describe('Source 2 Scoreboard & Remastered Hands/Karambit', () => {
  it('computes 1st and 2nd half breakdowns accurately from round history and score totals', () => {
    const firstHalfOnly = [
      { winner: 'Vanguard' as const },
      { winner: 'Vanguard' as const },
      { winner: 'Syndicate' as const },
      { winner: 'Vanguard' as const },
      { winner: 'Syndicate' as const },
    ];
    expect(computeScoreboardHalves(firstHalfOnly, 3, 2)).toEqual({
      ctFirst: 3,
      ctSecond: 0,
      tFirst: 2,
      tSecond: 0,
    });

    // Empty round history fallback splits cleanly at MR12
    expect(computeScoreboardHalves([], 14, 10)).toEqual({
      ctFirst: 12,
      ctSecond: 2,
      tFirst: 10,
      tSecond: 0,
    });
  });

  it('orders the local player on the central CT/T seam and renders Source 2 rows', () => {
    const vanguard = [
      makePlayer({ id: 'ct-1', name: 'Vanguard-Alpha', team: 'Vanguard', kills: 0, deaths: 0, weaponId: 'garam-karambit' }),
      makePlayer({ id: 'ct-2', name: 'Vanguard-Bravo', team: 'Vanguard', kills: 1, assists: 1, deaths: 1, isAlive: true }),
      makePlayer({ id: 'ct-3', name: 'Vanguard-Delta', team: 'Vanguard', isAlive: false }),
    ];
    const syndicate = [
      makePlayer({ id: 't-1', name: 'Syndicate-Viper', team: 'Syndicate', kills: 0, deaths: 0 }),
      makePlayer({ id: 'player', name: '★ Eldar Garamov (You)', team: 'Syndicate', kills: 2, deaths: 0, ping: 12, isLocal: true }),
      makePlayer({ id: 't-2', name: 'Syndicate-Nomad', team: 'Syndicate', kills: 1, deaths: 0, ping: 22 }),
    ];

    const ordered = orderScoreboardRows(vanguard, syndicate);
    expect(ordered.map((p) => p.id)).toEqual(['ct-1', 'ct-2', 'ct-3', 'player', 't-1', 't-2']);

    const html = buildScoreboardRowsHtml(vanguard, syndicate);
    expect(html).toContain('sb-row-local');
    expect(html).toContain('sb-row-dead');
    expect(html).toContain('Eldar Garamov (You)');
    expect(html).toContain('Garam Vanguard');
    expect(html).toContain('Obsidian Syndicate');
    expect(html).toContain('sb-ping-bars');
    expect(html).toContain('/ui/match/dead.svg');
  });

  it('respects explicit armMaterialRole metadata while preserving legacy heuristic tinting', () => {
    expect(classifyCS2ArmMaterialRole('modelsweaponsv_modelsarmsv', { armMaterialRole: 'skin' })).toBe('skin');
    expect(classifyCS2ArmMaterialRole('modelsweaponsv_modelsarmst', { armMaterialRole: 'glove' })).toBe('glove');
    expect(classifyCS2ArmMaterialRole('modelsweaponsv_modelsarmsv')).toBe('glove');
    expect(classifyCS2ArmMaterialRole('modelsweaponsv_modelsarmst')).toBe('skin');

    const remasteredRoot = new THREE.Group();
    const realSkin = new THREE.MeshStandardMaterial({ name: 'modelsweaponsv_modelsarmsv', color: 0xffffff });
    realSkin.userData.armMaterialRole = 'skin';
    const realGlove = new THREE.MeshStandardMaterial({ name: 'modelsweaponsv_modelsarmst', color: 0xffffff });
    realGlove.userData.armMaterialRole = 'glove';
    remasteredRoot.add(
      new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), realSkin),
      new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), realGlove)
    );

    const updated = applyFactionGloveTint(remasteredRoot, 'Vanguard');
    expect(updated).toBe(0);
    expect(realSkin.color.getHex()).toBe(0xffffff);
    expect(realGlove.color.getHex()).toBe(0xffffff);
  });

  it('splits Karambit vertex colors between dark charcoal grip and crimson blade', () => {
    const geom = new THREE.BoxGeometry(0.05, 1.0, 0.05, 1, 8, 1);
    const mat = new THREE.MeshStandardMaterial({ name: 'karambit', color: 0xffffff });
    const mesh = new THREE.Mesh(geom, mat);
    remasterCrimsonKarambitMesh(mesh);

    const colorAttr = geom.getAttribute('color');
    const posAttr = geom.getAttribute('position');
    expect(colorAttr).toBeDefined();
    expect(mat.vertexColors).toBe(true);

    let bladeRedCount = 0;
    let gripCharcoalCount = 0;
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const r = colorAttr.getX(i);
      const g = colorAttr.getY(i);
      if (y > 0.25 && r > 0.7 && g < 0.2) bladeRedCount++;
      if (y < -0.25 && r < 0.35 && g < 0.35) gripCharcoalCount++;
    }
    expect(bladeRedCount).toBeGreaterThan(0);
    expect(gripCharcoalCount).toBeGreaterThan(0);
  });
});
