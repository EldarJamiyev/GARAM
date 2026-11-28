import * as THREE from 'three';
import { OperatorRig } from '../render/OperatorRig.js';
import { WORLD_WEAPON_CATALOG } from '../render/OperatorArmIK.js';
import { settingsStore } from '../core/SettingsStore.js';

export type BuyPreviewFaction = 'Vanguard' | 'Syndicate';

const DEFAULT_FACTION_WEAPON: Record<BuyPreviewFaction, string> = {
  Vanguard: 'usp-s',
  Syndicate: 'glock-18',
};

export function resolvePreviewWeaponId(
  faction: BuyPreviewFaction,
  weaponId?: string | null
): string {
  if (weaponId && WORLD_WEAPON_CATALOG[weaponId]) {
    return weaponId;
  }
  return DEFAULT_FACTION_WEAPON[faction];
}

/**
 * Renders a crisp standing 3D tactical operator on the right side of the CS2-style
 * Buy Menu using the existing WebGLRenderer + an orthographic dark scrim quad
 * and studio 3-point lighting, avoiding any second WebGL context or CSS backdrop-filter.
 */
export class BuyOperatorPreview {
  public active = false;

  private readonly scrimScene: THREE.Scene;
  private readonly scrimCamera: THREE.OrthographicCamera;
  private readonly scrimQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  private readonly previewScene: THREE.Scene;
  private readonly previewCamera: THREE.PerspectiveCamera;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;
  private readonly groundDisc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

  private rigs: Partial<Record<BuyPreviewFaction, OperatorRig>> = {};
  private currentFaction: BuyPreviewFaction = 'Vanguard';
  private currentWeaponByFaction: Record<BuyPreviewFaction, string> = {
    Vanguard: DEFAULT_FACTION_WEAPON.Vanguard,
    Syndicate: DEFAULT_FACTION_WEAPON.Syndicate,
  };
  private isDisposed = false;

  constructor(envMap: THREE.Texture | null = null) {
    // 1. Fullscreen orthographic dark scrim over live 3D arena
    this.scrimScene = new THREE.Scene();
    this.scrimCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const scrimGeo = new THREE.PlaneGeometry(2, 2);
    const scrimMat = new THREE.MeshBasicMaterial({
      color: 0x070a0f,
      transparent: true,
      opacity: 0.58,
      depthTest: false,
      depthWrite: false,
    });
    this.scrimQuad = new THREE.Mesh(scrimGeo, scrimMat);
    this.scrimQuad.frustumCulled = false;
    this.scrimScene.add(this.scrimQuad);

    // 2. Studio-lit standing operator stage (right side of viewport)
    this.previewScene = new THREE.Scene();
    this.previewScene.environment = envMap;

    const aspect =
      typeof window !== 'undefined' ? window.innerWidth / Math.max(1, window.innerHeight) : 16 / 9;
    this.previewCamera = new THREE.PerspectiveCamera(34, aspect, 0.1, 20);
    this.previewCamera.position.set(0, 1.0, 3.42);
    this.previewCamera.lookAt(0, 0.96, 0);

    this.fillLight = new THREE.HemisphereLight(0xdbeafe, 0x262930, 1.18);
    this.previewScene.add(this.fillLight);

    this.keyLight = new THREE.DirectionalLight(0xfff5e8, 2.35);
    this.keyLight.position.set(2.4, 3.1, 2.8);
    this.previewScene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x7cc4ff, 1.45);
    this.rimLight.position.set(-2.6, 2.2, -2.4);
    this.previewScene.add(this.rimLight);

    const groundGeo = new THREE.CircleGeometry(0.56, 32);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshBasicMaterial({
      color: 0x040609,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.groundDisc = new THREE.Mesh(groundGeo, groundMat);
    this.groundDisc.position.set(1.06, 0.005, 0);
    this.previewScene.add(this.groundDisc);
  }

  public setEnvironmentMap(envMap: THREE.Texture | null): void {
    this.previewScene.environment = envMap;
  }

  public setActive(active: boolean): void {
    this.active = active;
  }

  public setAgentModel(faction: BuyPreviewFaction, agentId: string): void {
    const existing = this.rigs[faction];
    if (existing) {
      this.previewScene.remove(existing.root);
      existing.dispose();
      delete this.rigs[faction];
    }
    if (this.active && faction === this.currentFaction && !this.isDisposed) {
      this.ensureRig(faction, agentId);
    }
  }

  private ensureRig(faction: BuyPreviewFaction, explicitAgentId?: string): OperatorRig {
    let rig = this.rigs[faction];
    if (!rig) {
      const preferredKutuzaId =
        explicitAgentId ||
        (faction === 'Vanguard'
          ? settingsStore.settings.preferredAgentVanguard || 'ct_sas_ctm_sas'
          : settingsStore.settings.preferredAgentSyndicate || 't_phoenix_tm_phoenix');
      rig = new OperatorRig(faction, '', false, preferredKutuzaId);
      rig.setShowcaseMode(true);
      rig.setBillboardEnabled(false);
      rig.root.position.set(1.06, 0, 0);
      rig.root.rotation.set(0, -0.18, 0);
      rig.root.visible = faction === this.currentFaction;
      this.previewScene.add(rig.root);
      this.rigs[faction] = rig;
      void rig.setWeapon(this.currentWeaponByFaction[faction]);
    }
    return rig;
  }

  public update(dt: number, faction: BuyPreviewFaction, weaponId?: string | null): void {
    if (!this.active || this.isDisposed) return;

    this.currentFaction = faction;
    const isVanguard = faction === 'Vanguard';
    this.rimLight.color.setHex(isVanguard ? 0x72d6e3 : 0xe5b94c);

    const resolvedWeapon = resolvePreviewWeaponId(faction, weaponId);
    const rig = this.ensureRig(faction);

    for (const key of ['Vanguard', 'Syndicate'] as const) {
      const candidate = this.rigs[key];
      if (candidate) {
        candidate.root.visible = key === faction;
      }
    }

    if (this.currentWeaponByFaction[faction] !== resolvedWeapon) {
      this.currentWeaponByFaction[faction] = resolvedWeapon;
      void rig.setWeapon(resolvedWeapon);
    }

    rig.update(dt, {
      isMoving: false,
      speed: 0,
      isDead: false,
      healthRatio: 1,
      team: faction,
      name: '',
      isCrouching: false,
      isReloading: false,
      pitch: 0.02,
      yawOffset: -0.05,
      cameraDistance: 3.4,
      isBehindCamera: false,
    });
  }

  public render(renderer: THREE.WebGLRenderer, width: number, height: number): void {
    if (!this.active || this.isDisposed || width <= 0 || height <= 0) return;

    const aspect = width / height;
    renderer.clearDepth();
    renderer.render(this.scrimScene, this.scrimCamera);

    // Hide the side 3D operator on portrait / ultra-narrow viewports where the grid fills the screen
    if (aspect < 1.15) return;

    if (Math.abs(this.previewCamera.aspect - aspect) > 0.001) {
      this.previewCamera.aspect = aspect;
      this.previewCamera.updateProjectionMatrix();
    }

    // Keep right-side framing balanced across 16:9, 16:10, and ultrawide viewports
    const rightX = THREE.MathUtils.clamp(aspect * 0.63, 0.94, 1.36);
    this.groundDisc.position.x = rightX;
    const activeRig = this.rigs[this.currentFaction];
    if (activeRig) {
      activeRig.root.position.x = rightX;
    }

    renderer.clearDepth();
    renderer.render(this.previewScene, this.previewCamera);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.active = false;
    this.scrimQuad.geometry.dispose();
    this.scrimQuad.material.dispose();
    this.groundDisc.geometry.dispose();
    this.groundDisc.material.dispose();
    for (const key of ['Vanguard', 'Syndicate'] as const) {
      const rig = this.rigs[key];
      if (rig) {
        this.previewScene.remove(rig.root);
        rig.dispose();
        delete this.rigs[key];
      }
    }
    this.previewScene.environment = null;
  }
}
