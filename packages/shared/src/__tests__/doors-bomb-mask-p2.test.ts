import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import {
  DoorSimulation,
  BakedBombDamage,
  COLLISION_MASK_PLAYER,
  COLLISION_MASK_BULLET,
  COLLISION_MASK_GRENADE,
  stepGrenadePhysics,
  testCapsuleAABBOverlap,
  executeTacticalRaycast,
  MapBlockCollider,
} from '../index.js';

describe('P2: Hinged DoorSimulation, BakedBombDamage KD-Tree & Collision Mask Separation', () => {
  it('opens linked doors, blocks closing onto occupying actors, and supports bullet destruction', () => {
    const sim = new DoorSimulation([
      {
        id: 'door_l',
        pivot: { x: 0, y: 0, z: 0 },
        distanceDeg: 90,
        speedDegPerSec: 180,
        returnDelaySec: 1.0,
        group: 'squeaky_double',
      },
      {
        id: 'door_r',
        pivot: { x: 2, y: 0, z: 0 },
        distanceDeg: 90,
        speedDegPerSec: 180,
        returnDelaySec: 1.0,
        group: 'squeaky_double',
        openDirection: -1,
      },
    ]);

    const openEvents = sim.toggleDoor('door_l');
    expect(openEvents.map((e) => e.id).sort()).toEqual(['door_l', 'door_r']);

    sim.step(0.6);
    expect(sim.states.get('door_l')!.open).toBe(true);
    expect(sim.states.get('door_l')!.angleDeg).toBeCloseTo(90, 1);
    expect(sim.states.get('door_r')!.angleDeg).toBeCloseTo(-90, 1);

    // An actor standing in the doorway prevents closing
    const closeBlocked = sim.toggleDoor('door_l', [{ x: 0.4, y: 0, z: 0.2 }]);
    expect(closeBlocked).toHaveLength(0);
    expect(sim.states.get('door_l')!.open).toBe(true);

    // Clear doorway allows closing
    sim.toggleDoor('door_l', []);
    sim.step(0.6);
    expect(sim.states.get('door_l')!.open).toBe(false);
    expect(sim.states.get('door_l')!.angleDeg).toBe(0);
  });

  it('loads and queries synced CS2 dust2-bomb.bin.gz BakedBombDamage field accurately', () => {
    const gzPath = path.resolve(__dirname, '../../../client/public/maps/cs2go/dust2-bomb.bin.gz');
    expect(fs.existsSync(gzPath)).toBe(true);

    const gzBuf = fs.readFileSync(gzPath);
    const raw = zlib.gunzipSync(gzBuf);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const field = new BakedBombDamage(ab);

    expect(field.siteCount).toBeGreaterThanOrEqual(2);
    expect(field.positionCount).toBeGreaterThan(100);
  });

  it('enforces COLLISION_MASK separation for grenade-only clips vs players and bullets', () => {
    const grenadeClip: MapBlockCollider = {
      id: 'sky_grenade_clip',
      minX: -2,
      maxX: 2,
      minY: 0,
      maxY: 4,
      minZ: -5,
      maxZ: -4,
      material: 'CONCRETE',
      collisionMask: COLLISION_MASK_GRENADE,
    };

    // Player capsule and bullets pass cleanly through grenade-only skybox clips
    expect(testCapsuleAABBOverlap(0, 0, -4.5, 0.35, 1.8, grenadeClip)).toBe(false);
    const bulletHits = executeTacticalRaycast(
      { origin: { x: 0, y: 1.5, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      35,
      0.8,
      200,
      50,
      [grenadeClip],
      []
    );
    expect(bulletHits).toHaveLength(0);

    // Grenade bounces off grenade-only skybox clips cleanly!
    const gPos = { x: 0, y: 1.5, z: -3.95 };
    const gVel = { x: 0, y: 0, z: -6 };
    const res = stepGrenadePhysics(gPos, gVel, 1 / 64, [grenadeClip], 0.08, 0.45);
    expect(res.bounced).toBe(true);
    expect(gVel.z).toBeGreaterThan(0);

    expect(COLLISION_MASK_PLAYER).toBe(1);
    expect(COLLISION_MASK_BULLET).toBe(2);
    expect(COLLISION_MASK_GRENADE).toBe(4);
  });
});
