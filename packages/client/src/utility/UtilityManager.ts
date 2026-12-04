import * as THREE from 'three';
import {
  MapBlockCollider,
  AABBCollider,
  MapBounds,
  SmokeOccluder,
  SpatialGrid,
  SMOKE_CELL_RADIUS,
  smokeCellDensity,
  hasLineOfSight,
  stepGrenadePhysics,
  buildVolumetricSmokeVoxels,
  carveSmokeBulletTunnel,
  disperseSmokeWithHE,
  type SmokeCarveWeaponKind,
} from '@garam/shared';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';
import { settingsStore } from '../core/SettingsStore.js';
import { BotEntity } from '../maps/DeCitadelMap.js';
import { AssetManager } from '../render/AssetManager.js';
import { kutuzaCatalog, getKutuzaUrls } from '../render/KutuzaAssetCatalog.js';
import { CS2GO_GRENADE_PATHS, resolveCs2goUrl } from '../render/CS2GoAssetCatalog.js';
import { SmokeRenderer, smokeSampleBudget } from './SmokeRenderer.js';
import { FireBillboardVisual } from './FireBillboardVisual.js';

export type UtilityType =
  | 'smoke-grenade'
  | 'flashbang'
  | 'he-grenade'
  | 'molotov'
  | 'incendiary'
  | 'decoy'
  | 'healthshot';
export type ThrowMode = 'long' | 'medium' | 'short';

export interface MolotovTickResult {
  nextAccumulator: number;
  ticks: number;
  damage: number;
}

/**
 * Pure FPS-independent burn tick accumulator for Molotov/Incendiary zones.
 * Emits discrete 10 HP ticks every 0.25s (= 40 DPS) regardless of frame rate (30–240+ FPS),
 * eliminating sub-integer rounding loss at high refresh rates.
 */
export function stepMolotovBurnAccumulator(
  accumulator: number,
  dt: number,
  tickInterval = 0.25,
  damagePerTick = 10
): MolotovTickResult {
  const safeDt = Math.max(0, dt);
  let nextAccumulator = accumulator + safeDt;
  let ticks = 0;
  while (nextAccumulator >= tickInterval) {
    nextAccumulator -= tickInterval;
    ticks++;
  }
  return {
    nextAccumulator,
    ticks,
    damage: ticks * damagePerTick,
  };
}

interface ThrownGrenade {
  id: string;
  type: UtilityType;
  mesh: THREE.Object3D;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fuseTime: number;
  isArmed: boolean;
  bounces: number;
}

export interface ActiveSmokeCloud {
  id: string;
  center: THREE.Vector3;
  radius: number;
  cells: THREE.Vector3[];
  holesUntilSec: Float32Array;
  clearedUntilSec: number;
  renderer: SmokeRenderer;
  spawnTime: number;
  duration: number;
  clearedHoleUntil: number;
}

interface MolotovFireZone {
  id: string;
  center: THREE.Vector3;
  radius: number;
  mesh: THREE.Object3D;
  visual?: FireBillboardVisual;
  light: THREE.PointLight | null;
  spawnTime: number;
  duration: number;
  burnAccum: number;
}

interface BlastPlumeVisual {
  visual: FireBillboardVisual;
  spawnTimeSec: number;
  durationSec: number;
}

interface ActiveDecoy {
  id: string;
  position: THREE.Vector3;
  mesh: THREE.Object3D;
  shotsRemaining: number;
  nextShotAt: number;
  weaponId: string;
}

export interface UtilityCallbacks {
  onFlashPlayer: (durationSec: number) => void;
  onPlayerDamage: (damage: number) => void;
  onKillfeed: (text: string) => void;
  onFlashbangExploded?: (flashPos: THREE.Vector3) => void;
}

const _camForward = new THREE.Vector3();
const _toFlash = new THREE.Vector3();
const _botEye = new THREE.Vector3();
const _stepPos = { x: 0, y: 0, z: 0 };
const _stepVel = { x: 0, y: 0, z: 0 };

export class UtilityManager {
  private scene: THREE.Scene;
  private audio: ProceduralAudio;
  private callbacks: UtilityCallbacks;

  private thrownGrenades: ThrownGrenade[] = [];
  private activeSmokeClouds: ActiveSmokeCloud[] = [];
  private activeFireZones: MolotovFireZone[] = [];
  private activeDecoys: ActiveDecoy[] = [];
  private activeBlastPlumes: BlastPlumeVisual[] = [];

  // Reusable materials, geometries & pooled PointLights (max 3 active fire lights to avoid shader stalls)
  private smokeMaterial: THREE.MeshStandardMaterial;
  private grenadeMat: THREE.MeshStandardMaterial;
  private fireMat: THREE.MeshBasicMaterial;
  private flameTongueMat: THREE.MeshBasicMaterial;
  private sharedPuffGeo: THREE.SphereGeometry;
  private sharedVolumetricCellGeo: THREE.SphereGeometry;
  private sharedGrenadeGeo: THREE.CylinderGeometry;
  private sharedFireGeo: THREE.CircleGeometry;
  private dummyPuff: THREE.Object3D = new THREE.Object3D();
  private lightPool: Array<{ light: THREE.PointLight; inUse: boolean }> = [];
  private mapBounds?: MapBounds;

  constructor(scene: THREE.Scene, audio: ProceduralAudio, callbacks: UtilityCallbacks) {
    this.scene = scene;
    this.audio = audio;
    this.callbacks = callbacks;
    this.sharedPuffGeo = new THREE.SphereGeometry(1.2, 10, 8);
    this.sharedVolumetricCellGeo = new THREE.SphereGeometry(SMOKE_CELL_RADIUS, 16, 12);
    this.sharedGrenadeGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.16, 12);
    this.sharedFireGeo = new THREE.CircleGeometry(3.4, 24);

    // Pre-allocate 3 pooled fire PointLights once at startup
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xff6611, 0, 12);
      light.visible = false;
      this.scene.add(light);
      this.lightPool.push({ light, inUse: false });
    }

    const smokeCanvas = document.createElement('canvas');
    smokeCanvas.width = 128;
    smokeCanvas.height = 128;
    const sCtx = smokeCanvas.getContext('2d')!;
    const grad = sCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(235, 228, 216, 0.96)'); // CS2 warm sunlit cream core
    grad.addColorStop(0.45, 'rgba(185, 192, 202, 0.85)'); // mid-tone dispersion
    grad.addColorStop(0.85, 'rgba(114, 128, 145, 0.38)'); // cool slate shadow edge
    grad.addColorStop(1, 'rgba(100, 110, 125, 0.0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 128, 128);

    const smokeTex = new THREE.CanvasTexture(smokeCanvas);

    this.smokeMaterial = new THREE.MeshStandardMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      roughness: 0.95,
      metalness: 0.0,
      color: 0xebe4d8,
    });

    this.grenadeMat = new THREE.MeshStandardMaterial({
      color: 0x243229,
      roughness: 0.5,
      metalness: 0.6,
    });

    this.fireMat = new THREE.MeshBasicMaterial({
      color: 0xff4408,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });

    const flameCanvas = document.createElement('canvas');
    flameCanvas.width = 128;
    flameCanvas.height = 256;
    const fCtx = flameCanvas.getContext('2d')!;
    const fGrad = fCtx.createLinearGradient(64, 256, 64, 0);
    fGrad.addColorStop(0.0, 'rgba(255, 245, 200, 0.96)');
    fGrad.addColorStop(0.3, 'rgba(255, 130, 20, 0.88)');
    fGrad.addColorStop(0.7, 'rgba(210, 40, 10, 0.65)');
    fGrad.addColorStop(1.0, 'rgba(100, 10, 0, 0.0)');
    fCtx.fillStyle = fGrad;
    fCtx.fillRect(0, 0, 128, 256);
    const flameTex = new THREE.CanvasTexture(flameCanvas);
    this.flameTongueMat = new THREE.MeshBasicMaterial({
      map: flameTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private acquireFireLight(pos: THREE.Vector3): THREE.PointLight | null {
    const slot = this.lightPool.find((p) => !p.inUse);
    if (!slot) return null;
    slot.inUse = true;
    slot.light.position.set(pos.x, pos.y + 1.2, pos.z);
    slot.light.intensity = 2.2;
    slot.light.visible = true;
    return slot.light;
  }

  private releaseFireLight(light: THREE.PointLight | null): void {
    if (!light) return;
    const slot = this.lightPool.find((p) => p.light === light);
    if (slot) {
      slot.inUse = false;
      slot.light.intensity = 0;
      slot.light.visible = false;
    }
  }

  public setMapBounds(bounds: MapBounds): void {
    this.mapBounds = bounds;
  }

  public resetRound(): void {
    for (const g of this.thrownGrenades) {
      this.scene.remove(g.mesh);
    }
    this.thrownGrenades = [];

    for (const smoke of this.activeSmokeClouds) {
      this.scene.remove(smoke.renderer.batch);
      smoke.renderer.dispose();
    }
    this.activeSmokeClouds = [];

    for (const fire of this.activeFireZones) {
      if (fire.visual) {
        fire.mesh.remove(fire.visual.mesh);
        fire.visual.dispose();
      }
      this.scene.remove(fire.mesh);
      this.releaseFireLight(fire.light);
    }
    this.activeFireZones = [];

    for (const plume of this.activeBlastPlumes) {
      this.scene.remove(plume.visual.mesh);
      plume.visual.dispose();
    }
    this.activeBlastPlumes = [];

    for (const decoy of this.activeDecoys) {
      this.scene.remove(decoy.mesh);
    }
    this.activeDecoys = [];
  }

  public throwGrenade(
    type: UtilityType,
    eyePos: THREE.Vector3,
    viewDir: THREE.Vector3,
    playerVelocity: THREE.Vector3,
    mode: ThrowMode
  ): void {
    let speed = 18.0;
    if (mode === 'short') speed = 7.0;
    else if (mode === 'medium') speed = 12.5;

    const initialVelocity = viewDir
      .clone()
      .multiplyScalar(speed)
      .addScaledVector(playerVelocity, 0.7);

    const grenadeGroup = new THREE.Group();
    const fallbackMesh = new THREE.Mesh(this.sharedGrenadeGeo, this.grenadeMat);
    fallbackMesh.castShadow = true;
    grenadeGroup.add(fallbackMesh);
    grenadeGroup.position.copy(eyePos).addScaledVector(viewDir, 0.5);
    this.scene.add(grenadeGroup);
    this.audio.playGrenadeThrow(type === 'healthshot' ? 'smoke-grenade' : type);

    void (async () => {
      const targetLen = type === 'molotov' ? 0.28 : 0.14;
      const am = AssetManager.getInstance();
      const cs2Path = CS2GO_GRENADE_PATHS[type];
      let glb = cs2Path
        ? await am.loadModelWithFallback([resolveCs2goUrl(cs2Path)], {
            targetLength: targetLen,
            centerPivot: true,
            envMapIntensity: 1.5,
          })
        : null;
      if (!glb) {
        const entry = await kutuzaCatalog.getWeaponEntry(type);
        const fallbackUrls = [...(entry ? getKutuzaUrls(entry) : []), '/models/grenade.glb'];
        glb = await am.loadModelWithFallback(fallbackUrls, {
          targetLength: targetLen,
          centerPivot: true,
          envMapIntensity: 1.5,
        });
      }
      if (!glb || !grenadeGroup.parent) return;
      fallbackMesh.visible = false;
      grenadeGroup.add(glb);
    })();

    const mesh = grenadeGroup;

    this.thrownGrenades.push({
      id: Math.random().toString(36).substring(2, 9),
      type,
      mesh,
      position: mesh.position.clone(),
      velocity: initialVelocity,
      fuseTime: type === 'molotov' || type === 'incendiary' ? 5.0 : type === 'decoy' ? 1.8 : 1.6,
      isArmed: true,
      bounces: 0,
    });
  }

  public update(
    dt: number,
    _colliders: AABBCollider[],
    blocks: MapBlockCollider[],
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    bots: BotEntity[],
    spatialGrid?: SpatialGrid
  ): void {
    const now = performance.now();

    // 1. Simulate Thrown Grenades via shared 3D closest-point AABB physics (multi-tier y=0.0, 2.1, 4.9 parity)
    for (let i = this.thrownGrenades.length - 1; i >= 0; i--) {
      const g = this.thrownGrenades[i];
      g.fuseTime -= dt;

      // Subtle aerodynamic drag matching CS2 throw arc feel
      const drag = Math.max(0.5, 1 - 0.14 * dt);
      _stepPos.x = g.position.x;
      _stepPos.y = g.position.y;
      _stepPos.z = g.position.z;
      _stepVel.x = g.velocity.x * drag;
      _stepVel.y = g.velocity.y;
      _stepVel.z = g.velocity.z * drag;

      const stepRes = stepGrenadePhysics(
        _stepPos,
        _stepVel,
        dt,
        blocks,
        0.08,
        0.45,
        15.5,
        spatialGrid,
        this.mapBounds
      );

      g.position.set(_stepPos.x, _stepPos.y, _stepPos.z);
      g.velocity.set(_stepVel.x, _stepVel.y, _stepVel.z);

      if (stepRes.hitGround && (g.type === 'molotov' || g.type === 'incendiary')) {
        this.detonateMolotov(g.position, g.type === 'incendiary');
        this.scene.remove(g.mesh);
        this.thrownGrenades.splice(i, 1);
        continue;
      }

      if (stepRes.bounced && g.bounces < 4) {
        g.bounces++;
        if (g.type !== 'healthshot') {
          this.audio.playGrenadeBounce(g.type, g.position, playerPos, blocks);
        }
      }

      g.mesh.position.copy(g.position);
      g.mesh.rotation.x += g.velocity.z * dt * 2.5;
      g.mesh.rotation.z += g.velocity.x * dt * 2.5;

      if (g.fuseTime <= 0) {
        this.detonateGrenade(g, blocks, playerPos, camera, bots, spatialGrid);
        this.scene.remove(g.mesh);
        this.thrownGrenades.splice(i, 1);
      }
    }

    // 2. Update Volumetric Raymarched Smoke Clouds
    const nowSec = now / 1000;
    const sampleBudget = smokeSampleBudget(this.activeSmokeClouds.length, false);
    for (let i = this.activeSmokeClouds.length - 1; i >= 0; i--) {
      const smoke = this.activeSmokeClouds[i];
      const age = (now - smoke.spawnTime) / 1000;

      if (age > smoke.duration) {
        this.scene.remove(smoke.renderer.batch);
        smoke.renderer.dispose();
        this.activeSmokeClouds.splice(i, 1);
        continue;
      }

      const bloomFade = Math.min(1.0, age / 0.55);
      const tailFade = age > smoke.duration - 2.0 ? Math.max(0, (smoke.duration - age) / 2.0) : 1.0;
      const fade = bloomFade * tailFade;
      const clearedDelta = smoke.clearedUntilSec > 0 ? smoke.clearedUntilSec - nowSec : -1;

      // Feed nearest active Molotov flame or HE blast plume into smoke subsurface scattering
      let nearestLightPos: THREE.Vector3 | null = null;
      let nearestLightIntensity = 0;
      for (let f = 0; f < this.activeFireZones.length; f++) {
        const fz = this.activeFireZones[f];
        const dist = fz.center.distanceTo(smoke.center);
        if (dist < 8.5) {
          const strength = (1.0 - dist / 8.5) * 2.2;
          if (strength > nearestLightIntensity) {
            nearestLightIntensity = strength;
            nearestLightPos = fz.center;
          }
        }
      }
      smoke.renderer.setDynamicLight(nearestLightPos, nearestLightIntensity);
      smoke.renderer.update(
        age,
        fade,
        nowSec,
        smoke.holesUntilSec,
        clearedDelta,
        sampleBudget
      );
    }

    // 2b. Update HE Blast Plume Billboards
    for (let i = this.activeBlastPlumes.length - 1; i >= 0; i--) {
      const plume = this.activeBlastPlumes[i];
      const pAge = nowSec - plume.spawnTimeSec;
      if (pAge >= plume.durationSec) {
        this.scene.remove(plume.visual.mesh);
        plume.visual.dispose();
        this.activeBlastPlumes.splice(i, 1);
      } else {
        const pFade = Math.max(0, 1 - pAge / plume.durationSec);
        plume.visual.update(pAge, pFade);
      }
    }

    // 3. Update Molotov Fire Zones (FPS-independent 0.25s discrete burn ticks = 40 DPS at any refresh rate)
    for (let i = this.activeFireZones.length - 1; i >= 0; i--) {
      const fire = this.activeFireZones[i];
      const age = (now - fire.spawnTime) / 1000;

      if (age > fire.duration) {
        if (fire.visual) {
          fire.mesh.remove(fire.visual.mesh);
          fire.visual.dispose();
        }
        this.scene.remove(fire.mesh);
        this.releaseFireLight(fire.light);
        this.activeFireZones.splice(i, 1);
        continue;
      }

      if (fire.visual) {
        const fireFade = age > fire.duration - 0.8 ? Math.max(0, (fire.duration - age) / 0.8) : 1.0;
        fire.visual.update(age, fireFade);
      }

      if (fire.light) {
        fire.light.intensity = 1.8 + Math.sin(now * 0.02) * 0.6;
      }

      const burnStep = stepMolotovBurnAccumulator(fire.burnAccum, dt, 0.25, 10);
      fire.burnAccum = burnStep.nextAccumulator;

      if (burnStep.damage > 0) {
        const dxP = playerPos.x - fire.center.x;
        const dzP = playerPos.z - fire.center.z;
        if (dxP * dxP + dzP * dzP <= fire.radius * fire.radius && Math.abs(playerPos.y - fire.center.y) <= 2.2) {
          this.callbacks.onPlayerDamage(burnStep.damage);
        }

        for (const bot of bots) {
          if (bot.isDead) continue;
          const dxB = bot.mesh.position.x - fire.center.x;
          const dzB = bot.mesh.position.z - fire.center.z;
          if (
            dxB * dxB + dzB * dzB <= fire.radius * fire.radius &&
            Math.abs(bot.mesh.position.y - fire.center.y) <= 2.2
          ) {
            bot.health = Math.max(0, bot.health - burnStep.damage);
            if (bot.health <= 0) {
              bot.isDead = true;
              this.callbacks.onKillfeed(`🔥 Incendiary eliminated ${bot.name}`);
            }
          }
        }
      }
    }
    // 4. Tick Active Decoy Grenades (emit periodic fake gunfire bursts then pop)
    for (let i = this.activeDecoys.length - 1; i >= 0; i--) {
      const decoy = this.activeDecoys[i];
      if (now >= decoy.nextShotAt) {
        if (decoy.shotsRemaining > 0) {
          this.audio.playGunshot(decoy.weaponId, decoy.position, playerPos, blocks, false);
          decoy.shotsRemaining--;
          decoy.nextShotAt = now + 1100 + Math.random() * 850;
        } else {
          this.audio.playGrenadeExplosion(decoy.position);
          this.scene.remove(decoy.mesh);
          this.activeDecoys.splice(i, 1);
        }
      }
    }
  }

  private detonateGrenade(
    g: ThrownGrenade,
    blocks: MapBlockCollider[],
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    bots: BotEntity[],
    spatialGrid?: SpatialGrid
  ): void {
    if (g.type === 'smoke-grenade') {
      this.detonateSmoke(g.position, blocks, spatialGrid);
    } else if (g.type === 'flashbang') {
      this.detonateFlashbang(g.position, blocks, camera, bots, spatialGrid);
    } else if (g.type === 'he-grenade') {
      this.detonateHE(g.position, blocks, playerPos, bots, spatialGrid);
    } else if (g.type === 'molotov' || g.type === 'incendiary') {
      this.detonateMolotov(g.position, g.type === 'incendiary');
    } else if (g.type === 'decoy') {
      this.deployDecoy(g.position);
    }
  }

  private deployDecoy(pos: THREE.Vector3): void {
    const marker = new THREE.Mesh(this.sharedGrenadeGeo, this.grenadeMat);
    marker.position.set(pos.x, Math.max(0.08, pos.y + 0.08), pos.z);
    this.scene.add(marker);
    this.activeDecoys.push({
      id: Math.random().toString(36).substring(2, 9),
      position: pos.clone(),
      mesh: marker,
      shotsRemaining: 5,
      nextShotAt: performance.now() + 250,
      weaponId: Math.random() > 0.5 ? 'garam-47' : 'm4a4',
    });
  }

  private detonateSmoke(
    pos: THREE.Vector3,
    blocks: MapBlockCollider[] = [],
    spatialGrid?: SpatialGrid
  ): void {
    this.audio.playSmokeDeploy();

    for (let i = this.activeFireZones.length - 1; i >= 0; i--) {
      const f = this.activeFireZones[i];
      if (pos.distanceTo(f.center) <= 4.8) {
        this.audio.playMolotovExtinguish(f.center);
        if (f.visual) {
          f.mesh.remove(f.visual.mesh);
          f.visual.dispose();
        }
        this.scene.remove(f.mesh);
        this.releaseFireLight(f.light);
        this.activeFireZones.splice(i, 1);
        this.callbacks.onKillfeed('💨 Smoke extinguished fire zone');
      }
    }

    const voxels = buildVolumetricSmokeVoxels(
      { x: pos.x, y: pos.y, z: pos.z },
      blocks,
      spatialGrid,
      { maxCells: 52, voxelStep: 0.92 }
    );
    const cells: THREE.Vector3[] = voxels.map((v) => new THREE.Vector3(v.x, v.y, v.z));

    const renderer = new SmokeRenderer(cells, this.sharedVolumetricCellGeo);
    const now = performance.now();
    const holesUntilSec = new Float32Array(cells.length);
    renderer.update(0, 0.05, now / 1000, holesUntilSec, -1, 4);
    this.scene.add(renderer.batch);

    this.activeSmokeClouds.push({
      id: Math.random().toString(36).substring(2, 9),
      center: pos.clone(),
      radius: 4.6,
      cells,
      holesUntilSec,
      clearedUntilSec: -1,
      renderer,
      spawnTime: now,
      duration: 18.0,
      clearedHoleUntil: 0,
    });
  }

  /**
   * Punches temporary CS2-style bullet peepholes through any smoke cell intersected
   * by a fired bullet ray, synchronized identically between SmokeRenderer & hasLineOfSight.
   */
  public punchSmokeHole(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 65,
    weaponKind: SmokeCarveWeaponKind = 'rifle'
  ): number {
    if (this.activeSmokeClouds.length === 0) return 0;
    const nowSec = performance.now() / 1000;
    let punched = 0;

    for (const smoke of this.activeSmokeClouds) {
      punched += carveSmokeBulletTunnel(
        origin,
        dir,
        smoke.cells,
        smoke.holesUntilSec,
        nowSec,
        weaponKind,
        maxDist
      );
    }
    return punched;
  }

  private detonateFlashbang(
    flashPos: THREE.Vector3,
    blocks: MapBlockCollider[],
    camera: THREE.PerspectiveCamera,
    bots: BotEntity[],
    spatialGrid?: SpatialGrid
  ): void {
    this.audio.playFlashbangDetonate();
    this.callbacks.onFlashbangExploded?.(flashPos);

    const eyePos = camera.position;
    const distToPlayer = eyePos.distanceTo(flashPos);
    const smokeOccluders = this.getActiveSmokeOccluders();

    if (distToPlayer <= 32) {
      const hasLOS = hasLineOfSight(eyePos, flashPos, blocks, smokeOccluders, spatialGrid);
      if (hasLOS) {
        camera.getWorldDirection(_camForward);
        _toFlash.subVectors(flashPos, eyePos).normalize();
        const dot = _camForward.dot(_toFlash);
        const distFactor = Math.max(0, 1 - distToPlayer / 32);
        const blindDuration = (0.35 + 2.85 * Math.pow(Math.max(0, dot), 1.6)) * distFactor;

        if (blindDuration > 0.15) {
          this.callbacks.onFlashPlayer(blindDuration);
        }
      }
    }

    for (const bot of bots) {
      if (bot.isDead) continue;
      _botEye.set(bot.mesh.position.x, bot.mesh.position.y + 1.68, bot.mesh.position.z);
      const dist = _botEye.distanceTo(flashPos);
      if (dist <= 28) {
        if (hasLineOfSight(_botEye, flashPos, blocks, smokeOccluders, spatialGrid)) {
          const nowMs = performance.now();
          bot.lastShotTime = nowMs + 2500;
          bot.lastFlashedUntilMs = nowMs + 3500;
          bot.lastFlashedByName = settingsStore.settings.callsign || 'Operator';
          bot.lastFlashedByTeam = settingsStore.settings.faction;
        }
      }
    }
  }

  private detonateHE(
    pos: THREE.Vector3,
    blocks: MapBlockCollider[],
    playerPos: THREE.Vector3,
    bots: BotEntity[],
    spatialGrid?: SpatialGrid
  ): void {
    this.audio.playGrenadeExplosion();

    const now = performance.now();
    const nowSec = now / 1000;
    const plume = new FireBillboardVisual('blast', [pos]);
    this.scene.add(plume.mesh);
    this.activeBlastPlumes.push({ visual: plume, spawnTimeSec: nowSec, durationSec: 0.75 });

    for (const smoke of this.activeSmokeClouds) {
      const disp = disperseSmokeWithHE(
        pos,
        smoke.center,
        smoke.cells,
        smoke.holesUntilSec,
        nowSec,
        blocks,
        spatialGrid
      );
      if (disp.fullCloudCleared) {
        smoke.clearedHoleUntil = now + disp.clearDurationSec * 1000;
        smoke.clearedUntilSec = nowSec + disp.clearDurationSec;
        this.callbacks.onKillfeed('💥 HE Grenade dispersed tactical smoke');
      } else if (disp.clearedCellCount > 0) {
        smoke.renderer.setDynamicLight(pos, 3.2, 1.0, 0.62, 0.24);
        this.callbacks.onKillfeed('💥 HE Grenade carved smoke sightline');
      }
    }

    const distToPlayer = playerPos.distanceTo(pos);
    if (distToPlayer <= 7.2) {
      if (hasLineOfSight(playerPos, pos, blocks, [], spatialGrid)) {
        const damageRatio = Math.max(0, 1 - distToPlayer / 7.2);
        const dmg = Math.round(damageRatio * 85);
        this.callbacks.onPlayerDamage(dmg);
      }
    }

    for (const bot of bots) {
      if (bot.isDead) continue;
      const dist = bot.mesh.position.distanceTo(pos);
      if (dist <= 7.2) {
        if (hasLineOfSight(bot.mesh.position, pos, blocks, [], spatialGrid)) {
          const damageRatio = Math.max(0, 1 - dist / 7.2);
          const dmg = Math.round(damageRatio * 85);
          bot.health = Math.max(0, bot.health - dmg);
          if (bot.health <= 0) {
            bot.isDead = true;
            this.callbacks.onKillfeed(`💥 HE Grenade eliminated ${bot.name}`);
          }
        }
      }
    }
  }

  private detonateMolotov(pos: THREE.Vector3, isIncendiary = false): void {
    this.audio.playMolotovDetonate(pos, undefined, [], isIncendiary);

    const radius = 3.4;
    const fireGroup = new THREE.Group();
    fireGroup.position.set(pos.x, Math.max(0.04, pos.y + 0.04), pos.z);

    // Ground scorched fire pool decal
    const fireDecal = new THREE.Mesh(this.sharedFireGeo, this.fireMat);
    fireDecal.rotation.x = -Math.PI / 2;
    fireGroup.add(fireDecal);

    // Bounded single-draw crossed billboard flame shader (zero clipping near frustum edges)
    const flamePositions: THREE.Vector3[] = [];
    for (let f = 0; f < 14; f++) {
      const angle = (f / 14) * Math.PI * 2;
      const r = 0.5 + (f % 3) * ((radius - 0.9) * 0.42);
      flamePositions.push(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    }
    const visual = new FireBillboardVisual('fire', flamePositions);
    fireGroup.add(visual.mesh);

    this.scene.add(fireGroup);

    const light = this.acquireFireLight(pos);

    this.activeFireZones.push({
      id: Math.random().toString(36).substring(2, 9),
      center: pos.clone(),
      radius,
      mesh: fireGroup,
      visual,
      light,
      spawnTime: performance.now(),
      duration: 7.0,
      burnAccum: 0,
    });
  }

  public getActiveSmokeOccluders(): SmokeOccluder[] {
    const now = performance.now();
    const nowSec = now / 1000;
    const occluders: SmokeOccluder[] = [];

    for (const smoke of this.activeSmokeClouds) {
      if (now < smoke.clearedHoleUntil) continue;
      occluders.push({
        center: { x: smoke.center.x, y: smoke.center.y, z: smoke.center.z },
        radius: smoke.radius,
        cells: smoke.cells,
        cellRadius: SMOKE_CELL_RADIUS,
        holesUntilSec: smoke.holesUntilSec,
        clearedDeltaSec: smoke.clearedUntilSec > 0 ? smoke.clearedUntilSec - nowSec : -1,
        clockSec: nowSec,
      });
    }

    return occluders;
  }

  public getActiveProjectilePosition(): THREE.Vector3 | null {
    if (this.thrownGrenades.length === 0) return null;
    const latest = this.thrownGrenades[this.thrownGrenades.length - 1];
    return latest.position.clone();
  }
}
