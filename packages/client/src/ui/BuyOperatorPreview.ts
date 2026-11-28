import * as THREE from 'three';
import { OperatorRig } from '../render/OperatorRig.js';
import { resolveWorldWeaponSpec } from '../render/OperatorArmIK.js';
import { settingsStore } from '../core/SettingsStore.js';

export type BuyPreviewFaction = 'Vanguard' | 'Syndicate';
export type OperatorPreviewMode = 'buy' | 'lobby';

const DEFAULT_BUY_WEAPON: Record<BuyPreviewFaction, string> = {
  Vanguard: 'usp-s',
  Syndicate: 'glock-18',
};

const DEFAULT_LOBBY_WEAPON: Record<BuyPreviewFaction, string> = {
  Vanguard: 'm4a4',
  Syndicate: 'garam-47',
};

const LOBBY_ONLY_UTILITY_IDS = new Set([
  'smoke-grenade',
  'flashbang',
  'he-grenade',
  'molotov',
  'incendiary',
  'decoy',
]);

export function resolvePreviewWeaponId(
  faction: BuyPreviewFaction,
  weaponId?: string | null,
  mode: OperatorPreviewMode = 'buy'
): string {
  if (weaponId) {
    if (mode === 'buy' && LOBBY_ONLY_UTILITY_IDS.has(weaponId)) {
      return DEFAULT_BUY_WEAPON[faction];
    }
    if (resolveWorldWeaponSpec(weaponId)) {
      return weaponId;
    }
  }
  return mode === 'lobby' ? DEFAULT_LOBBY_WEAPON[faction] : DEFAULT_BUY_WEAPON[faction];
}

const LOBBY_STAGE_CAMERA = {
  fov: 30,
  pos: { x: 0, y: 1.22, z: 4.35 },
  target: { x: 0, y: 1.03, z: 0 },
  operatorHeight: 1.82,
} as const;

export interface LobbyStageFraming {
  fov: number;
  cameraPos: { x: number; y: number; z: number };
  cameraTarget: { x: number; y: number; z: number };
  rightX: number;
  shadowX: number;
  shadowZ: number;
  topNdc: number;
  bottomNdc: number;
}

/**
 * Pure framing solver aligning the 1.82m operator directly above `.lobby-rotate-pill` (`65.5%` X)
 * with clean headroom beneath the 56px topbar + sub-bar (`topNdc <= 0.70`) and boots planted near `94%` Y.
 */
export function computeLobbyStageFraming(aspect: number): LobbyStageFraming {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.25 ? aspect : 16 / 9;
  const halfH = LOBBY_STAGE_CAMERA.pos.z * Math.tan(THREE.MathUtils.degToRad(LOBBY_STAGE_CAMERA.fov * 0.5));
  const rightX = THREE.MathUtils.clamp(0.31 * halfH * safeAspect, 0.22, 0.92);

  const cam = new THREE.PerspectiveCamera(LOBBY_STAGE_CAMERA.fov, safeAspect, 0.1, 20);
  cam.position.set(LOBBY_STAGE_CAMERA.pos.x, LOBBY_STAGE_CAMERA.pos.y, LOBBY_STAGE_CAMERA.pos.z);
  cam.lookAt(LOBBY_STAGE_CAMERA.target.x, LOBBY_STAGE_CAMERA.target.y, LOBBY_STAGE_CAMERA.target.z);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const topPt = new THREE.Vector3(rightX, LOBBY_STAGE_CAMERA.operatorHeight, 0).project(cam);
  const botPt = new THREE.Vector3(rightX, 0, 0).project(cam);

  return {
    fov: LOBBY_STAGE_CAMERA.fov,
    cameraPos: { ...LOBBY_STAGE_CAMERA.pos },
    cameraTarget: { ...LOBBY_STAGE_CAMERA.target },
    rightX,
    shadowX: rightX - 0.06,
    shadowZ: -0.04,
    topNdc: topPt.y,
    bottomNdc: botPt.y,
  };
}

function createSoftGroundShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
  grad.addColorStop(0.0, 'rgba(16, 11, 7, 0.56)');
  grad.addColorStop(0.42, 'rgba(18, 12, 8, 0.24)');
  grad.addColorStop(0.75, 'rgba(18, 12, 8, 0.06)');
  grad.addColorStop(1.0, 'rgba(18, 12, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Renders a crisp standing 3D tactical operator using the existing WebGLRenderer
 * (zero second WebGL context, zero CSS backdrop-filter overhead).
 *
 * Supports two modes:
 * - `'buy'`: CS2 Buy Menu backdrop with dark orthographic scrim and right-margin framing.
 * - `'lobby'`: Main Menu sunlit DE_DUST2 hero showcase at ~65.5% screen X with interactive
 *   360-degree click-and-drag turntable rotation and live weapon/knife/operator hot-swapping.
 */
export class BuyOperatorPreview {
  public active = false;
  public mode: OperatorPreviewMode = 'buy';

  private readonly scrimScene: THREE.Scene;
  private readonly scrimCamera: THREE.OrthographicCamera;
  private readonly scrimQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  private readonly previewScene: THREE.Scene;
  private readonly previewCamera: THREE.PerspectiveCamera;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;
  private readonly groundDisc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly shadowTexture: THREE.CanvasTexture | null;

  private rigs: Partial<Record<BuyPreviewFaction, OperatorRig>> = {};
  private currentFaction: BuyPreviewFaction = 'Vanguard';
  private currentWeaponByFaction: Record<BuyPreviewFaction, string> = {
    Vanguard: DEFAULT_LOBBY_WEAPON.Vanguard,
    Syndicate: DEFAULT_LOBBY_WEAPON.Syndicate,
  };
  private lobbyWeaponOverride: string | null = null;

  // Interactive 360° turntable rotation state for Main Menu showcase
  private turntableYaw = -0.14;
  private targetTurntableYaw = -0.14;
  private isDisposed = false;

  constructor(envMap: THREE.Texture | null = null) {
    // 1. Fullscreen orthographic dark scrim over live 3D arena (used in Buy Menu mode only)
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

    // 2. Studio / sunlit standing operator stage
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

    this.shadowTexture = createSoftGroundShadowTexture();
    const groundGeo = new THREE.CircleGeometry(0.92, 40);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshBasicMaterial({
      color: this.shadowTexture ? 0xffffff : 0x100b07,
      map: this.shadowTexture,
      transparent: true,
      opacity: this.shadowTexture ? 0.78 : 0.34,
      depthWrite: false,
    });
    this.groundDisc = new THREE.Mesh(groundGeo, groundMat);
    this.groundDisc.scale.set(1.22, 1, 0.90);
    this.groundDisc.position.set(1.06, 0.003, -0.04);
    this.previewScene.add(this.groundDisc);
  }

  public setEnvironmentMap(envMap: THREE.Texture | null): void {
    this.previewScene.environment = envMap;
  }

  public setActive(active: boolean): void {
    this.active = active;
  }

  public setMode(mode: OperatorPreviewMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'lobby') {
      // Warm Mediterranean DE_DUST2 sunlight matching the sunlit sandstone backdrop
      this.previewCamera.fov = LOBBY_STAGE_CAMERA.fov;
      this.previewCamera.position.set(
        LOBBY_STAGE_CAMERA.pos.x,
        LOBBY_STAGE_CAMERA.pos.y,
        LOBBY_STAGE_CAMERA.pos.z
      );
      this.previewCamera.lookAt(
        LOBBY_STAGE_CAMERA.target.x,
        LOBBY_STAGE_CAMERA.target.y,
        LOBBY_STAGE_CAMERA.target.z
      );
      this.previewCamera.updateProjectionMatrix();
      this.fillLight.color.setHex(0xfff1dc);
      this.fillLight.groundColor.setHex(0x524234);
      this.fillLight.intensity = 1.25;
      this.keyLight.color.setHex(0xfff2dc);
      this.keyLight.intensity = 2.65;
      this.keyLight.position.set(2.8, 3.6, 2.6);
      this.rimLight.intensity = 1.35;
      this.groundDisc.material.opacity = this.shadowTexture ? 0.72 : 0.28;
    } else {
      this.previewCamera.fov = 34;
      this.previewCamera.position.set(0, 1.0, 3.42);
      this.previewCamera.lookAt(0, 0.96, 0);
      this.previewCamera.updateProjectionMatrix();
      this.fillLight.color.setHex(0xdbeafe);
      this.fillLight.groundColor.setHex(0x262930);
      this.fillLight.intensity = 1.18;
      this.keyLight.color.setHex(0xfff5e8);
      this.keyLight.intensity = 2.35;
      this.keyLight.position.set(2.4, 3.1, 2.8);
      this.rimLight.intensity = 1.45;
      this.groundDisc.material.opacity = this.shadowTexture ? 0.78 : 0.38;
    }
  }

  public setLobbyWeapon(weaponId: string | null): void {
    this.lobbyWeaponOverride = weaponId;
    if (weaponId && resolveWorldWeaponSpec(weaponId)) {
      const rig = this.rigs[this.currentFaction];
      this.currentWeaponByFaction[this.currentFaction] = weaponId;
      if (rig) {
        void rig.setWeapon(weaponId);
      }
    }
  }

  public setHoveredBuyItem(itemId: string | null): void {
    if (!itemId) return;
    if (resolveWorldWeaponSpec(itemId)) {
      const rig = this.rigs[this.currentFaction];
      if (rig && this.currentWeaponByFaction[this.currentFaction] !== itemId) {
        this.currentWeaponByFaction[this.currentFaction] = itemId;
        void rig.setWeapon(itemId);
      }
    }
  }

  public getLobbyWeaponId(): string | null {
    return this.lobbyWeaponOverride;
  }

  public addTurntableDelta(deltaPixelsX: number): void {
    this.targetTurntableYaw += deltaPixelsX * 0.0085;
  }

  public resetTurntable(): void {
    this.targetTurntableYaw = -0.14;
  }

  public getTurntableYaw(): number {
    return this.turntableYaw;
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
      rig.root.position.set(this.mode === 'lobby' ? 0.64 : 1.06, 0, 0);
      rig.root.rotation.set(0, this.mode === 'lobby' ? this.turntableYaw : -0.18, 0);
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
    if (this.mode === 'lobby') {
      this.rimLight.color.setHex(isVanguard ? 0xffe4c4 : 0xffbe76);
      // Smooth exponential turntable damping
      const alpha = 1 - Math.exp(-12 * Math.max(0.001, dt));
      this.turntableYaw += (this.targetTurntableYaw - this.turntableYaw) * alpha;
    } else {
      this.rimLight.color.setHex(isVanguard ? 0x72d6e3 : 0xe5b94c);
    }

    const effectiveWeaponInput = weaponId ?? (this.mode === 'lobby' ? this.lobbyWeaponOverride : null);
    const resolvedWeapon = resolvePreviewWeaponId(faction, effectiveWeaponInput, this.mode);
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

    rig.root.rotation.y = this.mode === 'lobby' ? this.turntableYaw : -0.18;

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
      yawOffset: this.mode === 'lobby' ? 0.0 : -0.05,
      cameraDistance: 3.4,
      isBehindCamera: false,
    });
  }

  public render(renderer: THREE.WebGLRenderer, width: number, height: number): void {
    if (!this.active || this.isDisposed || width <= 0 || height <= 0) return;

    const aspect = width / height;
    if (this.mode === 'buy') {
      renderer.clearDepth();
      renderer.render(this.scrimScene, this.scrimCamera);
      // Hide the side 3D operator on portrait / ultra-narrow viewports where the buy grid fills the screen
      if (aspect < 1.15) return;
    }

    if (Math.abs(this.previewCamera.aspect - aspect) > 0.001) {
      this.previewCamera.aspect = aspect;
      this.previewCamera.updateProjectionMatrix();
    }

    let rightX: number;
    if (this.mode === 'lobby') {
      const framing = computeLobbyStageFraming(aspect);
      rightX = framing.rightX;
      this.groundDisc.position.set(framing.shadowX, 0.003, framing.shadowZ);
    } else {
      rightX = THREE.MathUtils.clamp(aspect * 0.63, 0.94, 1.36);
      this.groundDisc.position.set(rightX - 0.06, 0.003, -0.04);
    }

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
    this.shadowTexture?.dispose();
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
