import { describe, it, expect } from 'vitest';
import {
  executeTacticalRaycast,
  hasLineOfSight,
  SMOKE_CELL_RADIUS,
  SMOKE_RECOVERY_SEC,
  smokeCellDensity,
  computeWeaponSpread,
  createWeaponAccuracyState,
  advanceWeaponAccuracyState,
  applyFiringAccuracyPenalty,
  WEAPONS,
  MapBlockCollider,
  SmokeOccluder,
} from '../index.js';

function makeWall(id: string, zCenter: number, thickness: number, material: MapBlockCollider['material']): MapBlockCollider {
  return {
    id,
    minX: -4,
    maxX: 4,
    minY: 0,
    maxY: 4,
    minZ: zCenter - thickness * 0.5,
    maxZ: zCenter + thickness * 0.5,
    material,
  };
}

describe('P1: 4-Barrier Wallbang, Coplanar solidExit Dedup, Per-Cell Smoke & Retained Accuracy', () => {
  it('caps penetration at 4 walls and skips coplanar solidExit duplicate overlaps', () => {
    const blocks: MapBlockCollider[] = [
      makeWall('w1', -4, 0.2, 'WOOD_THIN'),
      makeWall('w1_overlap', -4.02, 0.2, 'WOOD_THIN'), // Overlapping solid volume should not burn extra barrier
      makeWall('w2', -8, 0.2, 'WOOD_THIN'),
      makeWall('w3', -12, 0.2, 'WOOD_THIN'),
      makeWall('w4', -16, 0.2, 'WOOD_THIN'),
      makeWall('w5', -20, 0.2, 'WOOD_THIN'),
    ];
    const target = {
      id: 'bot1',
      name: 'Bot',
      team: 'Syndicate' as const,
      center: { x: 0, y: 0, z: -24 },
      hasHelmet: false,
      armor: 0,
      isDead: false,
    };

    const hits = executeTacticalRaycast(
      { origin: { x: 0, y: 1.5, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      115,
      0.975,
      250,
      100,
      blocks,
      [target],
      0.99
    );

    const wallHits = hits.filter((h) => !h.targetId);
    // w1 (pen#1, w1_overlap skipped via solidExit), w2 (pen#2), w3 (pen#3), w4 (pen#4), w5 (stops on 5th)
    expect(wallHits.map((w) => w.blockId)).toEqual(['w1', 'w2', 'w3', 'w4', 'w5']);
    expect(hits.some((h) => h.targetId === 'bot1')).toBe(false);
  });

  it('opens symmetric LoS through individual punched smoke cells and recovers cleanly', () => {
    const smoke: SmokeOccluder = {
      center: { x: 0, y: 1.2, z: -10 },
      radius: 4.5,
      cells: [
        { x: 0, y: 1.5, z: -10 },
        { x: 3.0, y: 1.5, z: -10 },
      ],
      cellRadius: SMOKE_CELL_RADIUS,
      holesUntilSec: [10.0, 0],
      clearedDeltaSec: -1,
      clockSec: 10.0,
    };

    const eyeA = { x: 0, y: 1.5, z: 0 };
    const eyeB = { x: 0, y: 1.5, z: -20 };
    // At t = 10.0s, cell 0 density === 0 -> bullet hole grants clean LoS through center!
    expect(smokeCellDensity(10.0, 10.0, -1)).toBe(0);
    expect(hasLineOfSight(eyeA, eyeB, [], [smoke])).toBe(true);

    // After recovery elapses (10.0 + SMOKE_RECOVERY_SEC + 0.05), smoke closes LoS again
    smoke.clockSec = 10.0 + SMOKE_RECOVERY_SEC + 0.05;
    expect(hasLineOfSight(eyeA, eyeB, [], [smoke])).toBe(false);
  });

  it('retains per-weapon firing accuracy penalty that decays exponentially back to strict zero stationary spread', () => {
    const ak = WEAPONS['garam-47'];
    const acc = createWeaponAccuracyState();

    // Fresh stationary first shot is strictly pinpoint zero (0.0)
    expect(computeWeaponSpread(ak, 0.25, true, false, false, 0, acc.penalty)).toBe(0);

    applyFiringAccuracyPenalty(acc, ak, false);
    expect(acc.penalty).toBeGreaterThan(0);
    expect(computeWeaponSpread(ak, 0.25, true, false, false, 0, acc.penalty)).toBeGreaterThan(0);

    // Decay over 2 seconds restores stationary accuracy cleanly to 0
    advanceWeaponAccuracyState(acc, ak, 2.0, true, false);
    expect(acc.penalty).toBe(0);
    expect(computeWeaponSpread(ak, 0.25, true, false, false, 0, acc.penalty)).toBe(0);
  });
});
