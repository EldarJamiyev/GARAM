import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { computeGrenadePreviewSamples, PracticeSuite } from '../match/PracticeSuite.js';

describe('CS2 Practice Suite — Trajectory Bounce Samples, Rethrow Last Grenade & Show Impacts', () => {
  it('computes grenade trajectory preview points, wall bounces, and landing coordinates', () => {
    const backWall = [
      {
        id: 'backboard',
        minX: -6,
        maxX: 6,
        minY: 0,
        maxY: 6,
        minZ: -8.5,
        maxZ: -7.5,
        material: 'CONCRETE' as const,
      },
    ];
    const sample = computeGrenadePreviewSamples(
      'smoke-grenade',
      'long',
      { x: 0, y: 1.65, z: 0 },
      { x: 0, y: 0.12, z: -0.992 },
      { x: 0, y: 0, z: 0 },
      backWall
    );

    expect(sample.points.length).toBeGreaterThan(10);
    expect(sample.bouncePoints.length).toBeGreaterThanOrEqual(1);
    // Rebounded off backboard at z = -7.5 back into the court (z > -7.5)
    expect(sample.landingPoint.z).toBeGreaterThan(-7.5);
  });

  it('records last thrown grenade for Rethrow and manages client/server impact debug boxes cleanly', () => {
    const scene = new THREE.Scene();
    const suite = new PracticeSuite(scene);
    suite.recordGrenadeThrow(
      'flashbang',
      'medium',
      new THREE.Vector3(2, 1.68, -4),
      new THREE.Vector3(0, 0.2, -0.98),
      new THREE.Vector3(1.5, 0, 0)
    );
    expect(suite.lastThrownGrenade?.type).toBe('flashbang');
    expect(suite.lastThrownGrenade?.mode).toBe('medium');

    suite.showImpacts = true;
    suite.spawnImpactPair({ x: 4, y: 1.2, z: -10 }, 1000);
    // previewGroup + 2 impact boxes (red client + blue server)
    expect(scene.children.length).toBe(3);

    suite.dispose();
    expect(scene.children.length).toBe(0);
  });
});
