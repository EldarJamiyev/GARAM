import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  MapVisibilityCuller,
  encodeVisibilityBits,
  collectVisibilityUnits,
  type MapVisibilityData,
} from '../render/MapVisibilityCuller.js';
import { DoorManager } from '../maps/DoorManager.js';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';

describe('P2: MapVisibilityCuller PVS & DoorManager', () => {
  it('hides invisible static meshes ONLY during main-pass draw and restores them in finally', () => {
    const scenery = new THREE.Group();
    const visibleWall = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial()
    );
    visibleWall.name = 'wall_visible';
    const hiddenWall = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial()
    );
    hiddenWall.name = 'wall_occluded';
    scenery.add(visibleWall, hiddenWall);

    const units = collectVisibilityUnits(scenery, []);
    expect(units.map((u) => u.key)).toEqual(['wall_visible#0', 'wall_occluded#0']);

    // Area 0 can see unit bit 0 (wall_visible#0), cannot see unit bit 1 (wall_occluded#0)
    const bits = new Uint8Array([0b00000001]);
    const data: MapVisibilityData = {
      version: 1,
      map: 'de_dust2',
      heights: [1.63],
      units: units.map((u) => u.key),
      areas: [1],
      sets: encodeVisibilityBits(bits),
      areaBounds: [{ minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -5, maxZ: 5 }],
    };

    const culler = MapVisibilityCuller.create(data, scenery, [])!;
    expect(culler).toBeDefined();

    let visibleInsideDraw = true;
    let hiddenInsideDraw = true;
    culler.render(new THREE.Vector3(0, 1.6, 0), true, () => {
      visibleInsideDraw = visibleWall.visible;
      hiddenInsideDraw = hiddenWall.visible;
    });

    expect(visibleInsideDraw).toBe(true);
    expect(hiddenInsideDraw).toBe(false);
    // Restored immediately after draw so raycasts & shadows never see culled state!
    expect(hiddenWall.visible).toBe(true);
    expect(culler.lastCulledCount).toBe(1);

    visibleWall.geometry.dispose();
    (visibleWall.material as THREE.Material).dispose();
    hiddenWall.geometry.dispose();
    (hiddenWall.material as THREE.Material).dispose();
  });

  it('rotates bound hinged doors smoothly via DoorManager', () => {
    const scene = new THREE.Scene();
    const audio = new ProceduralAudio();
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.1), new THREE.MeshBasicMaterial());
    doorMesh.name = 'a_door';
    doorMesh.position.set(1, 1, 0);
    scene.add(doorMesh);

    const mgr = new DoorManager(scene, audio);
    mgr.initForMap(
      [
        {
          id: 'a_door',
          pivot: { x: 0.5, y: 1, z: 0 },
          distanceDeg: 90,
          speedDegPerSec: 180,
          returnDelaySec: 2,
        },
      ],
      scene
    );

    const toggled = mgr.interact(new THREE.Vector3(0.5, 1, 1.5), new THREE.Vector3(0, 0, -1));
    expect(toggled).toBe(true);
    mgr.step(0.5);
    expect(mgr.getSimulation()!.states.get('a_door')!.angleDeg).toBeCloseTo(90, 1);

    mgr.dispose();
    doorMesh.geometry.dispose();
    (doorMesh.material as THREE.Material).dispose();
  });
});
