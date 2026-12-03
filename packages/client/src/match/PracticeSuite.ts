import * as THREE from 'three';
import {
  stepGrenadePhysics,
  type MapBlockCollider,
  type MapBounds,
  type SpatialGrid,
  type Vec3,
} from '@garam/shared';
import type { ThrowMode, UtilityType } from '../utility/UtilityManager.js';

export interface RecordedGrenadeThrow {
  type: UtilityType;
  mode: ThrowMode;
  origin: Vec3;
  direction: Vec3;
  playerVelocity: Vec3;
}

export interface GrenadePreviewSample {
  points: Vec3[];
  bouncePoints: Vec3[];
  landingPoint: Vec3;
}

/**
 * Computes deterministic CS2 grenade trajectory preview samples & bounce markers
 * using `@garam/shared`'s exact `stepGrenadePhysics` solver.
 */
export function computeGrenadePreviewSamples(
  type: UtilityType,
  mode: ThrowMode,
  eyePos: Vec3,
  viewDir: Vec3,
  playerVel: Vec3,
  blocks: MapBlockCollider[],
  spatialGrid?: SpatialGrid,
  bounds?: MapBounds
): GrenadePreviewSample {
  const speed = mode === 'short' ? 7.0 : mode === 'medium' ? 12.5 : 18.0;
  const fuseSec = type === 'molotov' || type === 'incendiary' ? 2.4 : type === 'decoy' ? 1.8 : 1.6;
  const detonateOnGround = type === 'molotov' || type === 'incendiary';

  const pos: Vec3 = {
    x: eyePos.x + viewDir.x * 0.5,
    y: eyePos.y + viewDir.y * 0.5,
    z: eyePos.z + viewDir.z * 0.5,
  };
  const vel: Vec3 = {
    x: viewDir.x * speed + playerVel.x * 0.7,
    y: viewDir.y * speed + playerVel.y * 0.7,
    z: viewDir.z * speed + playerVel.z * 0.7,
  };

  const dt = 1 / 64;
  const maxSteps = Math.ceil(fuseSec / dt);
  const points: Vec3[] = [{ ...pos }];
  const bouncePoints: Vec3[] = [];

  for (let i = 0; i < maxSteps; i++) {
    const res = stepGrenadePhysics(pos, vel, dt, blocks, 0.08, 0.45, 15.5, spatialGrid, bounds);
    if (i % 2 === 0) {
      points.push({ ...pos });
    }
    if (res.bounced) {
      bouncePoints.push({ ...pos });
    }
    if (detonateOnGround && res.hitGround) {
      points.push({ ...pos });
      break;
    }
  }

  return {
    points,
    bouncePoints,
    landingPoint: { ...pos },
  };
}

interface ImpactDebugBox {
  mesh: THREE.Mesh;
  expiresAtMs: number;
}

/**
 * CS2 Practice Suite Controller:
 * 1. Live 3D Grenade Trajectory Line + Landing Marker
 * 2. Picture-in-Picture (PiP) Grenade Camera (`sv_grenade_trajectory_prac_pipreview`)
 * 3. Rethrow Last Grenade (`sv_rethrow_last_grenade`)
 * 4. Client (Red) & Server (Blue) Bullet Impact Debug Boxes (`sv_showimpacts`)
 */
export class PracticeSuite {
  public lastThrownGrenade: RecordedGrenadeThrow | null = null;
  public pipEnabled = true;
  public showImpacts = false;

  private worldScene: THREE.Scene;
  private previewGroup = new THREE.Group();
  private trailLine: THREE.Line;
  private trailPositions: Float32Array;
  private landingMarker: THREE.Mesh;
  private pipCamera = new THREE.PerspectiveCamera(58, 16 / 10, 0.08, 450);
  private pipHudFrame: HTMLElement | null = null;
  private pipActiveThisFrame = false;

  private sharedImpactGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  private clientImpactMat = new THREE.MeshBasicMaterial({
    color: 0xff2929,
    transparent: true,
    opacity: 0.72,
  });
  private serverImpactMat = new THREE.MeshBasicMaterial({
    color: 0x2979ff,
    transparent: true,
    opacity: 0.72,
  });
  private activeImpactBoxes: ImpactDebugBox[] = [];

  constructor(worldScene: THREE.Scene) {
    this.worldScene = worldScene;
    this.previewGroup.name = 'cs2_practice_grenade_preview';
    this.previewGroup.visible = false;
    this.previewGroup.userData.ignoreBulletRaycast = true;

    this.trailPositions = new Float32Array(120 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    lineGeo.setDrawRange(0, 0);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.88,
    });
    this.trailLine = new THREE.Line(lineGeo, lineMat);
    this.trailLine.frustumCulled = false;
    this.trailLine.userData.ignoreBulletRaycast = true;
    this.previewGroup.add(this.trailLine);

    const markerGeo = new THREE.SphereGeometry(0.18, 12, 10);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.82,
    });
    this.landingMarker = new THREE.Mesh(markerGeo, markerMat);
    this.landingMarker.userData.ignoreBulletRaycast = true;
    this.previewGroup.add(this.landingMarker);

    this.worldScene.add(this.previewGroup);
    this.ensurePipFrameDom();
  }

  private ensurePipFrameDom(): void {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('cs2-grenade-pip-frame');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cs2-grenade-pip-frame';
      el.style.cssText =
        'display:none;position:fixed;right:20px;top:92px;width:256px;height:160px;' +
        'border:1.5px solid rgba(52,211,153,0.8);border-radius:4px;pointer-events:none;z-index:38;' +
        'box-shadow:0 6px 18px rgba(0,0,0,0.55);';
      el.innerHTML =
        '<div style="background:rgba(10,16,24,0.82);color:#6ee7b7;font:700 10px \'Barlow Condensed\',sans-serif;letter-spacing:1.2px;padding:3px 8px;">GRENADE CAMERA · LINEUP PREVIEW</div>';
      (document.getElementById('ui-overlay') ?? document.body).appendChild(el);
    }
    this.pipHudFrame = el;
  }

  public recordGrenadeThrow(
    type: UtilityType,
    mode: ThrowMode,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    playerVelocity: THREE.Vector3
  ): void {
    this.lastThrownGrenade = {
      type,
      mode,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y, z: direction.z },
      playerVelocity: { x: playerVelocity.x, y: playerVelocity.y, z: playerVelocity.z },
    };
  }

  public spawnImpactPair(point: Vec3, nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()): void {
    if (!this.showImpacts) return;
    while (this.activeImpactBoxes.length >= 48) {
      const oldest = this.activeImpactBoxes.shift();
      if (oldest) this.worldScene.remove(oldest.mesh);
    }
    const clientMesh = new THREE.Mesh(this.sharedImpactGeo, this.clientImpactMat);
    clientMesh.position.set(point.x, point.y, point.z);
    clientMesh.userData.ignoreBulletRaycast = true;
    const serverMesh = new THREE.Mesh(this.sharedImpactGeo, this.serverImpactMat);
    serverMesh.position.set(point.x + 0.025, point.y + 0.015, point.z + 0.025);
    serverMesh.userData.ignoreBulletRaycast = true;
    this.worldScene.add(clientMesh, serverMesh);
    this.activeImpactBoxes.push(
      { mesh: clientMesh, expiresAtMs: nowMs + 4000 },
      { mesh: serverMesh, expiresAtMs: nowMs + 4000 }
    );
  }

  public update(
    practiceActive: boolean,
    holdingGrenadeType: UtilityType | null,
    throwMode: ThrowMode,
    camera: THREE.Camera,
    playerVel: Vec3,
    blocks: MapBlockCollider[],
    spatialGrid?: SpatialGrid,
    bounds?: MapBounds
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (let i = this.activeImpactBoxes.length - 1; i >= 0; i--) {
      if (nowMs >= this.activeImpactBoxes[i].expiresAtMs) {
        this.worldScene.remove(this.activeImpactBoxes[i].mesh);
        this.activeImpactBoxes.splice(i, 1);
      }
    }

    if (!practiceActive || !holdingGrenadeType || holdingGrenadeType === 'healthshot') {
      this.previewGroup.visible = false;
      this.pipActiveThisFrame = false;
      if (this.pipHudFrame) this.pipHudFrame.style.display = 'none';
      return;
    }

    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const sample = computeGrenadePreviewSamples(
      holdingGrenadeType,
      throwMode,
      { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      { x: dir.x, y: dir.y, z: dir.z },
      playerVel,
      blocks,
      spatialGrid,
      bounds
    );

    const count = Math.min(120, sample.points.length);
    for (let i = 0; i < count; i++) {
      const p = sample.points[i];
      this.trailPositions[i * 3] = p.x;
      this.trailPositions[i * 3 + 1] = p.y;
      this.trailPositions[i * 3 + 2] = p.z;
    }
    const posAttr = this.trailLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.trailLine.geometry.setDrawRange(0, count);

    this.landingMarker.position.set(
      sample.landingPoint.x,
      sample.landingPoint.y + 0.08,
      sample.landingPoint.z
    );
    this.previewGroup.visible = true;

    // Position PiP Grenade Camera elevated 3.8m back & 2.6m above landing point looking at detonation spot
    this.pipCamera.position.set(
      sample.landingPoint.x - dir.x * 3.8,
      sample.landingPoint.y + 2.6,
      sample.landingPoint.z - dir.z * 3.8
    );
    this.pipCamera.lookAt(sample.landingPoint.x, sample.landingPoint.y + 0.35, sample.landingPoint.z);
    this.pipCamera.updateMatrixWorld();
    this.pipActiveThisFrame = this.pipEnabled;
    if (this.pipHudFrame) {
      this.pipHudFrame.style.display = this.pipActiveThisFrame ? 'block' : 'none';
    }
  }

  /**
   * Renders the secondary Picture-in-Picture Grenade Camera inset after the main pass.
   */
  public renderPipOverlay(renderer: THREE.WebGLRenderer, viewportW: number, viewportH: number): void {
    if (!this.pipActiveThisFrame || viewportW < 640 || viewportH < 480) return;
    const pipW = 256;
    const pipH = 160;
    const pipX = viewportW - pipW - 20;
    const pipY = viewportH - 92 - pipH;

    const prevScissorTest = renderer.getScissorTest();
    renderer.autoClear = false;
    renderer.setViewport(pipX, pipY, pipW, pipH);
    renderer.setScissor(pipX, pipY, pipW, pipH);
    renderer.setScissorTest(true);
    renderer.clearDepth();
    renderer.render(this.worldScene, this.pipCamera);
    renderer.setScissorTest(prevScissorTest);
    renderer.setViewport(0, 0, viewportW, viewportH);
  }

  public dispose(): void {
    this.worldScene.remove(this.previewGroup);
    for (const b of this.activeImpactBoxes) this.worldScene.remove(b.mesh);
    this.activeImpactBoxes.length = 0;
    this.trailLine.geometry.dispose();
    (this.trailLine.material as THREE.Material).dispose();
    this.landingMarker.geometry.dispose();
    (this.landingMarker.material as THREE.Material).dispose();
    this.sharedImpactGeo.dispose();
    this.clientImpactMat.dispose();
    this.serverImpactMat.dispose();
  }
}
