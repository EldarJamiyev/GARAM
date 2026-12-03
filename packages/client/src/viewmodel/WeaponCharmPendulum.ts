import * as THREE from 'three';
import { AssetManager } from '../render/AssetManager.js';

export interface CharmPendulumState {
  angleX: number;
  angleZ: number;
  velX: number;
  velZ: number;
}

export function createCharmPendulumState(): CharmPendulumState {
  return { angleX: 0, angleZ: 0, velX: 0, velZ: 0 };
}

const MAX_CHARM_ANGLE_RAD = 0.82;
const SPRING_STIFFNESS = 68.0;
const SPRING_DAMPING = 7.4;

/**
 * Zero-allocation 2D spring-damped physical pendulum integrator for CS2 Weapon Charms.
 * Driven by viewmodel angular sway, movement acceleration, and recoil impulse.
 */
export function stepWeaponCharmPendulum(
  state: CharmPendulumState,
  dt: number,
  impulseX: number,
  impulseY: number,
  impulseZ: number
): CharmPendulumState {
  const safeDt = Math.max(0.0001, Math.min(dt, 0.05));
  const substeps = safeDt > 0.018 ? 2 : 1;
  const h = safeDt / substeps;

  for (let s = 0; s < substeps; s++) {
    const effStiffness = SPRING_STIFFNESS + Math.max(-24, Math.min(36, impulseY * 4.5));
    const accX = -effStiffness * state.angleX - SPRING_DAMPING * state.velX + impulseZ * 14.0;
    const accZ = -effStiffness * state.angleZ - SPRING_DAMPING * state.velZ - impulseX * 14.0;

    state.velX += accX * h;
    state.velZ += accZ * h;
    state.angleX += state.velX * h;
    state.angleZ += state.velZ * h;

    if (state.angleX > MAX_CHARM_ANGLE_RAD) {
      state.angleX = MAX_CHARM_ANGLE_RAD;
      if (state.velX > 0) state.velX *= -0.25;
    } else if (state.angleX < -MAX_CHARM_ANGLE_RAD) {
      state.angleX = -MAX_CHARM_ANGLE_RAD;
      if (state.velX < 0) state.velX *= -0.25;
    }

    if (state.angleZ > MAX_CHARM_ANGLE_RAD) {
      state.angleZ = MAX_CHARM_ANGLE_RAD;
      if (state.velZ > 0) state.velZ *= -0.25;
    } else if (state.angleZ < -MAX_CHARM_ANGLE_RAD) {
      state.angleZ = -MAX_CHARM_ANGLE_RAD;
      if (state.velZ < 0) state.velZ *= -0.25;
    }
  }

  return state;
}

/**
 * CS2 CNC-Machined Picatinny Swivel + Milled Titanium Ordnance Tag Attachment.
 * Loads `/models/cosmetics/tactical_charm.glb` (authored in Blender with beveled CNC lugs
 * & forged split-ring) with a clean hard-surface fallback if offline/headless.
 */
export class WeaponCharmAttachment {
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly state = createCharmPendulumState();
  public readonly charmId: string;
  private disposed = false;
  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];

  constructor(charmId: string) {
    this.charmId = charmId;
    this.root.name = `cs2_weapon_charm_${charmId}`;
    this.bodyPivot.position.set(0, -0.006, 0);
    this.root.add(this.bodyPivot);

    this.buildFallbackHardware();
    void this.loadBlenderCharmGlb();
  }

  private buildFallbackHardware(): void {
    const lugGeo = new THREE.BoxGeometry(0.011, 0.006, 0.009);
    const ringGeo = new THREE.TorusGeometry(0.0044, 0.001, 8, 16);
    const tagGeo = new THREE.BoxGeometry(0.017, 0.028, 0.003);

    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x2a2e35,
      metalness: 0.92,
      roughness: 0.28,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: this.charmId.includes('gold') ? 0xb58938 : 0x6b7280,
      metalness: 0.9,
      roughness: 0.24,
    });

    this.ownedGeometries.push(lugGeo, ringGeo, tagGeo);
    this.ownedMaterials.push(gunmetalMat, titaniumMat);

    const lug = new THREE.Mesh(lugGeo, gunmetalMat);
    lug.name = 'fallback_lug';
    lug.position.set(0, 0.003, 0);
    const ring = new THREE.Mesh(ringGeo, gunmetalMat);
    ring.name = 'fallback_ring';
    ring.position.set(0, -0.002, 0);
    this.root.add(lug, ring);

    const tag = new THREE.Mesh(tagGeo, titaniumMat);
    tag.name = 'fallback_tag';
    tag.position.set(0, -0.016, 0);
    this.bodyPivot.add(tag);
  }

  private async loadBlenderCharmGlb(): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    try {
      const glb = await AssetManager.getInstance().loadModel('/models/cosmetics/tactical_charm.glb', {
        envMapIntensity: 1.4,
      });
      if (this.disposed || !glb) return;

      const bodyNode = glb.getObjectByName('charm_body');
      const fallbackLug = this.root.getObjectByName('fallback_lug');
      const fallbackRing = this.root.getObjectByName('fallback_ring');
      const fallbackTag = this.bodyPivot.getObjectByName('fallback_tag');
      if (fallbackLug) fallbackLug.visible = false;
      if (fallbackRing) fallbackRing.visible = false;
      if (fallbackTag) fallbackTag.visible = false;

      if (bodyNode) {
        bodyNode.position.set(0, 0, 0);
        this.bodyPivot.add(bodyNode);
      }
      this.root.add(glb);
    } catch {
      // Retain clean CNC gunmetal fallback in headless/offline environments
    }
  }

  public update(dt: number, impulseX: number, impulseY: number, impulseZ: number): void {
    stepWeaponCharmPendulum(this.state, dt, impulseX, impulseY, impulseZ);
    this.bodyPivot.rotation.set(this.state.angleX, 0, this.state.angleZ);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
  }
}
