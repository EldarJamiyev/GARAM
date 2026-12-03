import { describe, it, expect } from 'vitest';
import {
  buildVolumetricSmokeVoxels,
  carveSmokeBulletTunnel,
  disperseSmokeWithHE,
  hasLineOfSight,
  SMOKE_CELL_RADIUS,
  SpatialGrid,
  createDefaultLoadoutDecks,
  equipWeaponInLoadoutDeck,
  type MapBlockCollider,
  type SmokeOccluder,
} from '../index.js';

describe('CS2 Responsive 3D Volumetric Smoke Voxels & 15-Slot Loadout Deck', () => {
  it('flood-fills corridors while strictly preventing bleed through a 0.2m concrete wall', () => {
    const thinWall: MapBlockCollider = {
      id: 'thin_wall',
      minX: 1.0,
      maxX: 1.2,
      minY: 0.0,
      maxY: 4.0,
      minZ: -8.0,
      maxZ: 8.0,
      material: 'CONCRETE',
    };
    const blocks = [thinWall];
    const grid = new SpatialGrid(blocks, 4);

    // Detonate smoke at x = 0.2 (0.8m west of the 0.2m wall)
    const cells = buildVolumetricSmokeVoxels({ x: 0.2, y: 0.0, z: 0.0 }, blocks, grid, {
      maxCells: 48,
      voxelStep: 0.9,
    });

    expect(cells.length).toBeGreaterThanOrEqual(30);
    // Zero voxels may cross to the east side (x >= 1.2) of the concrete wall
    for (const c of cells) {
      expect(c.x).toBeLessThan(1.0);
    }
  });

  it('carves wider/longer sightline tunnels with sniper rifles than pistols and opens LoS', () => {
    const cells = buildVolumetricSmokeVoxels({ x: 0, y: 0, z: 0 }, [], undefined, {
      maxCells: 48,
      voxelStep: 0.88,
    });
    const pistolHoles = new Float32Array(cells.length);
    const sniperHoles = new Float32Array(cells.length);

    const origin = { x: -8, y: 1.1, z: 0 };
    const dir = { x: 1, y: 0, z: 0 };
    const target = { x: 8, y: 1.1, z: 0 };

    const occluderBefore: SmokeOccluder = {
      center: { x: 0, y: 1.1, z: 0 },
      radius: 4.5,
      cells,
      cellRadius: SMOKE_CELL_RADIUS,
      holesUntilSec: sniperHoles,
      clearedDeltaSec: -1,
      clockSec: 10.0,
    };
    expect(hasLineOfSight(origin, target, [], [occluderBefore])).toBe(false);

    const pistolCarved = carveSmokeBulletTunnel(origin, dir, cells, pistolHoles, 10.0, 'pistol', 40);
    const sniperCarved = carveSmokeBulletTunnel(origin, dir, cells, sniperHoles, 10.0, 'sniper', 40);

    expect(sniperCarved).toBeGreaterThanOrEqual(pistolCarved);
    expect(sniperCarved).toBeGreaterThan(0);

    // Sightline through the sniper bullet tunnel is temporarily open at t = 10.2s
    const occluderOpen: SmokeOccluder = {
      ...occluderBefore,
      holesUntilSec: sniperHoles,
      clockSec: 10.2,
    };
    expect(hasLineOfSight(origin, target, [], [occluderOpen])).toBe(true);

    // By t = 10.35s pistol hole has sealed (0.24s hold), while sniper hole (0.68s hold) stays open
    const pistolAt35: SmokeOccluder = {
      ...occluderBefore,
      holesUntilSec: pistolHoles,
      clockSec: 10.35,
    };
    const sniperAt35: SmokeOccluder = {
      ...occluderBefore,
      holesUntilSec: sniperHoles,
      clockSec: 10.35,
    };
    expect(hasLineOfSight(origin, target, [], [pistolAt35])).toBe(false);
    expect(hasLineOfSight(origin, target, [], [sniperAt35])).toBe(true);
  });

  it('disperses smoke with HE blast only when blast has unobstructed LoS to smoke voxels', () => {
    const wall: MapBlockCollider = {
      id: 'shield_wall',
      minX: 1.4,
      maxX: 1.8,
      minY: 0,
      maxY: 4,
      minZ: -8,
      maxZ: 8,
      material: 'CONCRETE',
    };
    const blocks = [wall];
    const grid = new SpatialGrid(blocks, 4);
    const cells = buildVolumetricSmokeVoxels({ x: 0, y: 0, z: 0 }, blocks, grid, {
      maxCells: 40,
      voxelStep: 0.9,
    });

    // HE detonating behind the concrete wall at x = 2.6 cannot clear shielded smoke voxels
    const shieldedHoles = new Float32Array(cells.length);
    const shieldedRes = disperseSmokeWithHE(
      { x: 2.6, y: 0.6, z: 0 },
      { x: 0, y: 0.9, z: 0 },
      cells,
      shieldedHoles,
      20.0,
      blocks,
      grid
    );
    expect(shieldedRes.fullCloudCleared).toBe(false);
    expect(shieldedRes.clearedCellCount).toBe(0);

    // HE detonating inside the smoke cloud at x = 0.2 clears the full cloud for 2.5s
    const directHoles = new Float32Array(cells.length);
    const directRes = disperseSmokeWithHE(
      { x: 0.2, y: 0.6, z: 0 },
      { x: 0, y: 0.9, z: 0 },
      cells,
      directHoles,
      20.0,
      blocks,
      grid
    );
    expect(directRes.fullCloudCleared).toBe(true);
    expect(directRes.clearDurationSec).toBeCloseTo(2.5, 2);
  });

  it('enforces CS2 15-slot (5x3) Loadout Deck starter-pistol rules and simultaneous M4A4 + M4A1-S', () => {
    const decks = createDefaultLoadoutDecks();
    // Vanguard equips both M4A1-S ('vanguard-m4') and M4A4 simultaneously in the 5-slot rifle row
    expect(decks.Vanguard.rifles).toContain('vanguard-m4');
    expect(decks.Vanguard.rifles).toContain('m4a4');

    // Cannot overwrite starter pistol slot 0 with Desert Eagle
    expect(
      equipWeaponInLoadoutDeck(decks.Vanguard, 'Vanguard', 'pistols', 0, 'desert-eagle')
    ).toBe(false);

    // Can swap P2000 into starter slot 0 on Vanguard
    expect(
      equipWeaponInLoadoutDeck(decks.Vanguard, 'Vanguard', 'pistols', 0, 'p2000')
    ).toBe(true);
    expect(decks.Vanguard.pistols[0]).toBe('p2000');
    expect(decks.Vanguard.pistols[1]).toBe('usp-s');

    // Syndicate cannot equip CT-exclusive M4A4
    expect(
      equipWeaponInLoadoutDeck(decks.Syndicate, 'Syndicate', 'rifles', 2, 'm4a4')
    ).toBe(false);
  });
});
