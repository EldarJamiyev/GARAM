import * as THREE from 'three';
import { DoorActorBounds, DoorDefinition, DoorSimulation } from '@garam/shared';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';

interface BoundDoorVisual {
  def: DoorDefinition;
  pivotGroup: THREE.Group;
  axis: THREE.Vector3;
  baseQuat: THREE.Quaternion;
}

const _rotQuat = new THREE.Quaternion();

/**
 * Client 3D hinged door controller binding GLB or procedural door leaves to `DoorSimulation`
 * with spatial door audio cues and actor obstruction safety.
 */
export class DoorManager {
  private sim: DoorSimulation | null = null;
  private visuals = new Map<string, BoundDoorVisual>();
  private scene: THREE.Scene;
  private audio: ProceduralAudio;

  constructor(scene: THREE.Scene, audio: ProceduralAudio) {
    this.scene = scene;
    this.audio = audio;
  }

  public initForMap(
    definitions: readonly DoorDefinition[],
    rootGroup: THREE.Object3D
  ): void {
    this.dispose();
    if (definitions.length === 0) return;
    this.sim = new DoorSimulation(definitions);

    for (const def of definitions) {
      const targetObj = rootGroup.getObjectByName(def.id);
      const pivotGroup = new THREE.Group();
      pivotGroup.name = `door_pivot_${def.id}`;
      pivotGroup.position.set(def.pivot.x, def.pivot.y, def.pivot.z);
      if (targetObj && targetObj.parent) {
        const parent = targetObj.parent;
        parent.add(pivotGroup);
        pivotGroup.attach(targetObj);
      } else {
        this.scene.add(pivotGroup);
      }
      const axis = new THREE.Vector3(
        def.axis?.x ?? 0,
        def.axis?.y ?? 1,
        def.axis?.z ?? 0
      ).normalize();
      this.visuals.set(def.id, {
        def,
        pivotGroup,
        axis,
        baseQuat: pivotGroup.quaternion.clone(),
      });
    }
  }

  public interact(
    eyePos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    actors: readonly DoorActorBounds[] = []
  ): boolean {
    if (!this.sim) return false;
    const hitId = this.sim.findNearestInteractable(
      { x: eyePos.x, y: eyePos.y, z: eyePos.z },
      { x: forwardDir.x, y: forwardDir.y, z: forwardDir.z }
    );
    if (!hitId) return false;
    const events = this.sim.toggleDoor(hitId, actors);
    for (const ev of events) {
      if (ev.kind === 'startOpen' || ev.kind === 'startClose') {
        this.audio.playFireModeSwitch();
      }
    }
    return events.length > 0;
  }

  public step(dt: number, actors: readonly DoorActorBounds[] = []): void {
    if (!this.sim) return;
    const events = this.sim.step(dt, actors);
    void events;

    this.sim.states.forEach((st, id) => {
      const vis = this.visuals.get(id);
      if (!vis) return;
      vis.pivotGroup.visible = !st.destroyed;
      const rad = THREE.MathUtils.degToRad(st.angleDeg);
      _rotQuat.setFromAxisAngle(vis.axis, rad);
      vis.pivotGroup.quaternion.copy(vis.baseQuat).multiply(_rotQuat);
    });
  }

  public resetRound(): void {
    this.sim?.reset();
    this.step(0, []);
  }

  public getSimulation(): DoorSimulation | null {
    return this.sim;
  }

  public dispose(): void {
    this.visuals.clear();
    this.sim = null;
  }
}
