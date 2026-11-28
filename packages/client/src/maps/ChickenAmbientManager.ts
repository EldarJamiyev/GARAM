import * as THREE from 'three';
import { AssetManager } from '../render/AssetManager.js';
import {
  kutuzaCatalog,
  getKutuzaUrls,
  KUTUZA_MISC_MODELS,
} from '../render/KutuzaAssetCatalog.js';

interface AmbientChicken {
  group: THREE.Group;
  homePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  wanderRadius: number;
  speed: number;
  pauseTimer: number;
  bobPhase: number;
  fleeTimer: number;
}

const DUST2_CHICKEN_SPAWNS: Array<{ x: number; y: number; z: number; radius: number }> = [
  { x: -7.5, y: 0.0, z: 33.5, radius: 4.0 }, // T Spawn plaza
  { x: -4.0, y: 0.0, z: 12.0, radius: 3.5 }, // Top Mid / Suicide
  { x: 18.5, y: 0.0, z: 22.0, radius: 3.5 }, // Outside Long Doors
  { x: -24.0, y: 0.0, z: -21.0, radius: 3.5 }, // B Courtyard
];

/**
 * Spawns and animates iconic CS2 Dust2 roaming chickens using the Kutuza
 * `chicken.glb` asset with lightweight wandering, pecking, and gunshot scatter.
 */
export class ChickenAmbientManager {
  private scene: THREE.Scene;
  private root: THREE.Group;
  private chickens: AmbientChicken[] = [];
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'dust2_ambient_chickens';
    this.scene.add(this.root);
    this.spawnChickens();
  }

  private buildProceduralFallbackChicken(): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d5, roughness: 0.85, metalness: 0.05 });
    const combMat = new THREE.MeshStandardMaterial({ color: 0xc82b2b, roughness: 0.6 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.6 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bodyMat);
    body.scale.set(1.0, 0.85, 1.3);
    body.position.set(0, 0.22, 0);
    g.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), bodyMat);
    head.position.set(0, 0.34, 0.13);
    g.add(head);

    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.06), combMat);
    comb.position.set(0, 0.42, 0.13);
    g.add(comb);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.06, 6), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.33, 0.22);
    g.add(beak);
    return g;
  }

  private spawnChickens(): void {
    for (let i = 0; i < DUST2_CHICKEN_SPAWNS.length; i++) {
      const sp = DUST2_CHICKEN_SPAWNS[i];
      const group = new THREE.Group();
      group.position.set(sp.x, sp.y, sp.z);
      const fallback = this.buildProceduralFallbackChicken();
      fallback.name = 'procedural_chicken_fallback';
      group.add(fallback);
      this.root.add(group);

      this.chickens.push({
        group,
        homePos: new THREE.Vector3(sp.x, sp.y, sp.z),
        targetPos: new THREE.Vector3(sp.x, sp.y, sp.z),
        wanderRadius: sp.radius,
        speed: 0.95 + (i % 2) * 0.25,
        pauseTimer: 0.5 + i * 0.7,
        bobPhase: i * 1.4,
        fleeTimer: 0,
      });
    }

    void kutuzaCatalog.getModelEntry(KUTUZA_MISC_MODELS.chicken).then(async (entry) => {
      if (!entry || this.disposed) return;
      const urls = getKutuzaUrls(entry);
      const am = AssetManager.getInstance();
      for (const chicken of this.chickens) {
        if (this.disposed) return;
        const glb = await am.loadModelWithFallback(urls, {
          targetLength: 0.46,
          centerAtFeet: true,
          envMapIntensity: 1.2,
          castShadow: false,
          receiveShadow: false,
        });
        if (!glb || this.disposed) continue;
        glb.traverse((c) => {
          c.userData.isSharedGlb = true;
        });
        const fb = chicken.group.getObjectByName('procedural_chicken_fallback');
        if (fb) {
          chicken.group.remove(fb);
          AssetManager.disposeObject3D(fb, false);
        }
        chicken.group.add(glb);
      }
    });
  }

  public scareNear(pos: THREE.Vector3, radius = 14): void {
    for (const c of this.chickens) {
      const dx = c.group.position.x - pos.x;
      const dz = c.group.position.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius && dist > 0.05) {
        const inv = 1 / dist;
        c.targetPos.set(
          c.homePos.x + Math.max(-c.wanderRadius, Math.min(c.wanderRadius, dx * inv * c.wanderRadius)),
          c.homePos.y,
          c.homePos.z + Math.max(-c.wanderRadius, Math.min(c.wanderRadius, dz * inv * c.wanderRadius))
        );
        c.fleeTimer = 2.4;
        c.pauseTimer = 0;
      }
    }
  }

  public update(dt: number): void {
    if (this.disposed || this.chickens.length === 0) return;
    for (const c of this.chickens) {
      if (c.fleeTimer > 0) {
        c.fleeTimer = Math.max(0, c.fleeTimer - dt);
      }
      if (c.pauseTimer > 0) {
        c.pauseTimer -= dt;
        // Subtle pecking dip while paused
        c.bobPhase += dt * 4.5;
        c.group.rotation.x = Math.max(0, Math.sin(c.bobPhase) * 0.24);
        if (c.pauseTimer <= 0) {
          const angle = Math.random() * Math.PI * 2;
          const r = Math.random() * c.wanderRadius;
          c.targetPos.set(
            c.homePos.x + Math.cos(angle) * r,
            c.homePos.y,
            c.homePos.z + Math.sin(angle) * r
          );
        }
        continue;
      }

      c.group.rotation.x = 0;
      const dx = c.targetPos.x - c.group.position.x;
      const dz = c.targetPos.z - c.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.22) {
        c.pauseTimer = 1.4 + Math.random() * 2.2;
        continue;
      }

      const activeSpeed = c.fleeTimer > 0 ? c.speed * 2.4 : c.speed;
      const step = Math.min(dist, activeSpeed * dt);
      c.group.position.x += (dx / dist) * step;
      c.group.position.z += (dz / dist) * step;
      c.group.rotation.y = Math.atan2(dx, dz);
      c.bobPhase += dt * (c.fleeTimer > 0 ? 18 : 9);
      c.group.position.y = c.homePos.y + Math.abs(Math.sin(c.bobPhase)) * 0.04;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.scene.remove(this.root);
    for (const c of this.chickens) {
      AssetManager.disposeObject3D(c.group, false);
    }
    this.chickens.length = 0;
  }
}
