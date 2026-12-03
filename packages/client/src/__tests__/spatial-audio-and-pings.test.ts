import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  computeCornerDiffractionPath,
  classifyCalloutAcousticZone,
} from '../audio/SpatialAcoustics.js';
import { resolveContextualPing } from '../ui/TacticalPingSystem.js';
import { hasLineOfSight, type MapBlockCollider, type SmokeOccluder } from '@garam/shared';

describe('CS2 Portal/Corner Acoustic Diffraction, Zone Reverb & Contextual 3D Tactical Pings', () => {
  it('routes occluded audio around an L-shaped corridor wall corner through an open doorway', () => {
    // Wall block at z in [-0.6, 0.6], x in [-12, 1.5] leaving doorway open for x > 1.5
    const wall: MapBlockCollider = {
      id: 'corner_wall',
      minX: -12,
      maxX: 1.5,
      minY: 0,
      maxY: 4,
      minZ: -0.6,
      maxZ: 0.6,
      material: 'CONCRETE',
    };
    const obstructed = (a: THREE.Vector3, b: THREE.Vector3) => !hasLineOfSight(a, b, [wall], []);

    const listener = new THREE.Vector3(0, 1.6, -4);
    const source = new THREE.Vector3(0, 1.6, 4);

    const sol = computeCornerDiffractionPath(listener, source, obstructed);
    expect(sol.diffracted).toBe(true);
    // Apparent HRTF direction shifts +X toward the open doorway at x > 1.5!
    expect(sol.apparentPosition.x).toBeGreaterThan(1.2);
    expect(sol.cutoffHz).toBeGreaterThan(680);
    expect(sol.excessPathMeters).toBeGreaterThan(0);
  });

  it('classifies acoustic callout zones into authentic CS2 reverb profiles', () => {
    expect(classifyCalloutAcousticZone('CANAL').kind).toBe('water_canal');
    expect(classifyCalloutAcousticZone('B TUNNELS').kind).toBe('concrete_bunker');
    expect(classifyCalloutAcousticZone('SILO').kind).toBe('metallic_silo');
    expect(classifyCalloutAcousticZone('A SHORT').kind).toBe('stone_corridor');
    expect(classifyCalloutAcousticZone('A LONG').kind).toBe('open_courtyard');
  });

  it('resolves contextual pings while strictly preventing hostile pings through smoke or walls', () => {
    const smoke: SmokeOccluder = {
      center: { x: 0, y: 1.2, z: -10 },
      radius: 4.2,
    };
    const hiddenEnemy = [{ id: 'e1', name: 'Sniper', pos: { x: 0, y: 0, z: -18 }, isDead: false }];

    // Aiming directly at enemy behind active smoke -> MUST NOT reveal hostile, falls back to world location!
    const blockedPing = resolveContextualPing({
      origin: { x: 0, y: 1.65, z: 0 },
      direction: { x: 0, y: -0.04, z: -1 },
      blocks: [],
      smokeOccluders: [smoke],
      hostiles: hiddenEnemy,
      getCalloutName: () => 'MIDDLE',
    });
    expect(blockedPing.kind).toBe('location');

    // Clear smoke -> aiming at visible hostile marks 'hostile'
    const clearPing = resolveContextualPing({
      origin: { x: 0, y: 1.65, z: 0 },
      direction: { x: 0, y: -0.025, z: -1 },
      blocks: [],
      smokeOccluders: [],
      hostiles: hiddenEnemy,
      getCalloutName: () => 'MIDDLE',
    });
    expect(clearPing.kind).toBe('hostile');
    expect(clearPing.callout).toBe('MIDDLE');
  });
});
