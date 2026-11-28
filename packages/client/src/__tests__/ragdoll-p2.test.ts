import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { OperatorRagdoll } from '../render/OperatorRagdoll.js';
import { OperatorRig } from '../render/OperatorRig.js';
import { MapBlockCollider } from '@garam/shared';

describe('P2: 128Hz OperatorRagdoll & Barycentric OperatorRig Lifecycle', () => {
  it('simulates 128Hz articulated bodies colliding with floor & walls and resets cleanly', () => {
    const torso = new THREE.Object3D();
    torso.position.set(0, 1.1, 0);
    const head = new THREE.Object3D();
    head.position.set(0, 1.66, 0);
    const root = new THREE.Group();
    root.add(torso, head);
    root.updateMatrixWorld(true);

    const ragdoll = new OperatorRagdoll(
      [
        { id: 'torso', bone: torso, radius: 0.18, mass: 20 },
        { id: 'head', bone: head, radius: 0.15, mass: 6 },
      ],
      [{ aId: 'torso', bId: 'head', maxSwingRad: 0.8 }],
      new THREE.Vector3(2, 0, -2),
      new THREE.Vector3(0, 0.5, -4),
      true,
      0
    );

    const wall: MapBlockCollider = {
      id: 'stop_wall',
      minX: -5,
      maxX: 5,
      minY: 0,
      maxY: 4,
      minZ: -1.2,
      maxZ: -0.8,
      material: 'CONCRETE',
    };

    for (let i = 0; i < 180; i++) {
      ragdoll.step(1 / 60, [wall]);
    }
    ragdoll.apply();

    // Floor & wall constraints keep bodies above ground y=0 and outside concrete wall face
    expect(ragdoll.bodies[0].position.y).toBeGreaterThanOrEqual(0.17);
    expect(ragdoll.bodies[1].position.y).toBeGreaterThanOrEqual(0.14);
    expect(ragdoll.sleeping).toBe(true);

    ragdoll.reset();
    expect(torso.position.y).toBeCloseTo(1.1, 4);
    expect(head.position.y).toBeCloseTo(1.66, 4);
  });

  it('drives OperatorRig stride phase via barycentric locomotion and enters/exits ragdoll on death/respawn', () => {
    const rig = new OperatorRig('Vanguard', 'Alpha', true);
    rig.setBillboardEnabled(false);

    const p0 = rig.getStridePhase();
    rig.update(0.1, {
      isMoving: true,
      speed: 5.5,
      isDead: false,
      healthRatio: 1,
      team: 'Vanguard',
      name: 'Alpha',
      velocity: { x: 0, z: -5.5 },
    });
    expect(rig.getStridePhase()).not.toBe(p0);

    rig.triggerDeath(new THREE.Vector3(0, 0.2, -1), true);
    for (let i = 0; i < 30; i++) {
      rig.update(1 / 60, {
        isMoving: false,
        speed: 0,
        isDead: true,
        healthRatio: 0,
        team: 'Vanguard',
        name: 'Alpha',
        blocks: [],
      });
    }

    // Respawning clears active ragdoll cleanly without leaking orientation
    rig.update(0.016, {
      isMoving: false,
      speed: 0,
      isDead: false,
      healthRatio: 1,
      team: 'Vanguard',
      name: 'Alpha',
    });
    expect(rig.root.rotation.x).toBe(0);
    rig.dispose();
  });
});
