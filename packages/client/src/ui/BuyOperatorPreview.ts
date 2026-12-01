import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WEAPONS } from '@garam/shared';
import { OperatorRig } from '../render/OperatorRig.js';
import { AssetManager } from '../render/AssetManager.js';
import {
  KUTUZA_KNIFE_CATALOG,
  KUTUZA_WEAPON_3P_ROTATION,
  getKutuzaUrls,
  kutuzaCatalog,
} from '../render/KutuzaAssetCatalog.js';
import { settingsStore } from '../core/SettingsStore.js';

export const BUY_PREVIEW_VALID_WEAPON_IDS: ReadonlySet<string> = new Set([
  ...Object.keys(WEAPONS),
  ...KUTUZA_KNIFE_CATALOG.map((k) => k.id),
]);

export type BuyPreviewMode = 'buy' | 'lobby';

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
 * Computes responsive 3D stage framing for the full-viewport Lobby Showcase so that:
 *  - Pedestal top surface (y = 0 = slabTopY) sits at NDC Y ~ -0.84 (matching the concrete slab pedestal in the warehouse)
 *  - Helmet crest (y = 1.82) sits at NDC Y ~ +0.63 (comfortably below the top profile/rank bar)
 *  - Pedestal horizontal center sits at ~65.5% screen width (NDC X ~ +0.31) on the right half of the screen
 */
export function computeLobbyStageFraming(aspect: number): LobbyStageFraming {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.4 ? aspect : 16 / 9;
  const fov = 36;
  const camY = 1.02;
  const camZ = 3.65;
  const targetY = 0.99;
  const targetZ = 0;

  const halfFovRad = THREE.MathUtils.degToRad(fov * 0.5);
  const tanHalfV = Math.tan(halfFovRad);
  const tanHalfH = tanHalfV * safeAspect;

  const targetNdcX = 0.31;
  const rightX = +(targetNdcX * camZ * tanHalfH).toFixed(4);

  const pitch = Math.atan2(targetY - camY, camZ - targetZ);
  const projectY = (worldY: number): number => {
    const dy = worldY - camY;
    const dz = -camZ;
    const camSpaceY = dy * Math.cos(pitch) + dz * Math.sin(pitch);
    const camSpaceZ = -dy * Math.sin(pitch) + dz * Math.cos(pitch);
    return camSpaceY / (-camSpaceZ * tanHalfV);
  };

  return {
    fov,
    cameraPos: { x: 0, y: camY, z: camZ },
    cameraTarget: { x: 0, y: targetY, z: targetZ },
    rightX,
    shadowX: rightX,
    shadowZ: 0.04,
    topNdc: +projectY(1.82).toFixed(4),
    bottomNdc: +projectY(0.0).toFixed(4),
  };
}

/**
 * Resolves which weapon or knife ID the 3D showcase operator should hold.
 */
export function resolvePreviewWeaponId(
  faction: 'Vanguard' | 'Syndicate',
  hoveredItemId: string | null,
  mode: BuyPreviewMode = 'buy'
): string {
  const defaultPrimary = faction === 'Syndicate' ? 'garam-47' : 'm4a4';
  if (!hoveredItemId) return defaultPrimary;
  if (mode === 'lobby' && KUTUZA_KNIFE_CATALOG.some((k) => k.id === hoveredItemId)) {
    return hoveredItemId;
  }
  const def = WEAPONS[hoveredItemId];
  if (!def) return defaultPrimary;
  if (def.category === 'grenade' || def.slot === 5) {
    return mode === 'lobby' ? hoveredItemId : faction === 'Syndicate' ? 'glock-18' : 'usp-s';
  }
  return def.id;
}

function createWeatheredConcreteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base warm-lit concrete tone matching the screenshot pedestal top
  const grad = ctx.createRadialGradient(240, 230, 30, 256, 256, 360);
  grad.addColorStop(0, '#a8a296');
  grad.addColorStop(0.5, '#858077');
  grad.addColorStop(0.85, '#585550');
  grad.addColorStop(1, '#3b3936');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle mottled concrete aggregate & weathering speckles
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 0.8 + rand() * 3.2;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark
      ? `rgba(28, 26, 24, ${(0.04 + rand() * 0.11).toFixed(3)})`
      : `rgba(215, 208, 196, ${(0.03 + rand() * 0.08).toFixed(3)})`;
    ctx.fillRect(x, y, r, r);
  }

  // Subtle weathered border bevel stain
  ctx.strokeStyle = 'rgba(22, 20, 18, 0.55)';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 498);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createWarehouseFloorTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#383a3d';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const w = 1 + rand() * 4;
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(18, 20, 23, 0.14)' : 'rgba(120, 118, 112, 0.08)';
    ctx.fillRect(x, y, w, w);
  }

  // Expansion joint lines
  ctx.strokeStyle = 'rgba(16, 18, 20, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function createTargetSheetTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#c8c5bc';
  ctx.fillRect(0, 0, 256, 256);
  const radii = [92, 68, 44, 22];
  const fills = ['#3e4145', '#8a8984', '#2c2f33', '#1a1c1e'];
  for (let i = 0; i < radii.length; i++) {
    ctx.beginPath();
    ctx.arc(128, 128, radii[i], 0, Math.PI * 2);
    ctx.fillStyle = fills[i];
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Renders the live 3D Tactical Operator, Weapon Showcase, Weathered Concrete Slab Pedestal,
 * Dimly Lit Military Warehouse Environment, and Floating Dust Motes:
 *  - Mode 'lobby': Full-viewport military warehouse with concrete slab pedestal (`pedestalGroup` at `y = slabTopY`),
 *                  standing 1.8m tactical character, angled weapon display rack, volumetric light beam,
 *                  floating dust motes, mouse-drag turntable rotation, and pointer parallax.
 *  - Mode 'buy'  : Right-side 38% viewport stage inside the [B] Buy Menu.
 */
export class BuyOperatorPreview {
  public readonly previewScene: THREE.Scene;
  public readonly previewCamera: THREE.PerspectiveCamera;
  /** Top surface Y coordinate of the weathered concrete slab pedestal (`y = 0` in stage space). */
  public readonly slabTopY = 0;
  /** Dedicated Three.js anchor group snapped precisely to the top surface (`y = slabTopY`) of the concrete pedestal. */
  public readonly pedestalGroup: THREE.Group;

  private readonly vanguardRig: OperatorRig;
  private readonly syndicateRig: OperatorRig;
  private readonly contactShadow: THREE.Mesh;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;
  private readonly spotLight: THREE.SpotLight;

  private readonly pedestalSlabGroup: THREE.Group;
  private readonly warehouseGroup: THREE.Group;
  private readonly weaponShowcaseGroup: THREE.Group;
  private readonly weaponMountSlot: THREE.Group;
  private readonly customCharacterSlot: THREE.Group;
  private readonly dustMotesPoints: THREE.Points;
  private readonly dustBasePositions: Float32Array;

  private activeFaction: 'Vanguard' | 'Syndicate' = 'Vanguard';
  private hoveredItemId: string | null = null;
  private lobbyWeaponId: string | null = null;
  private currentShowcaseWeaponId = '';
  private showcaseWeaponToken = 0;
  private customCharacterActive = false;
  private customWeaponActive = false;
  private mode: BuyPreviewMode = 'buy';
  private elapsed = 0;
  private turntableYaw = 0;
  private turntableVelocity = 0;
  private parallaxTargetX = 0;
  private parallaxTargetY = 0;
  private parallaxCurrentX = 0;
  private parallaxCurrentY = 0;
  private isActive = false;

  constructor(envMap: THREE.Texture | null = null) {
    this.previewScene = new THREE.Scene();
    if (envMap) {
      this.previewScene.environment = envMap;
    }

    this.previewCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
    this.previewCamera.position.set(0, 1.0, 3.35);
    this.previewCamera.lookAt(0, 0.94, 0);

    // Dimly lit military warehouse lighting: low ambient (0.25), strong high-window key light, and warm amber rim light
    this.fillLight = new THREE.HemisphereLight(0x7d8fa6, 0x111317, 0.25);
    this.previewScene.add(this.fillLight);

    // Suppress bright desert PMREM environment map washout so warehouse shadows stay deep and moody
    (this.previewScene as unknown as { environmentIntensity?: number }).environmentIntensity = 0.16;

    // Strong cool-white / warm-overcast directional light streaming from the high right-side industrial windows
    this.keyLight = new THREE.DirectionalLight(0xeef4ff, 3.25);
    this.keyLight.position.set(5.4, 5.2, 1.8);
    this.keyLight.castShadow = true;
    this.previewScene.add(this.keyLight);

    // Warm amber rim light on the character and weapon stand so they pop off the dark background
    this.rimLight = new THREE.DirectionalLight(0xf29b38, 2.15);
    this.rimLight.position.set(-2.8, 2.3, -2.0);
    this.previewScene.add(this.rimLight);

    // Overhead warehouse window beam cone focused onto the rectangular concrete pedestal top
    this.spotLight = new THREE.SpotLight(0xfff1dc, 3.8, 18, Math.PI * 0.22, 0.68, 1.25);
    this.spotLight.position.set(3.4, 5.2, 1.4);
    this.previewScene.add(this.spotLight);
    this.previewScene.add(this.spotLight.target);

    // 1. Dimly lit Military Warehouse background environment
    this.warehouseGroup = this.buildWarehouseEnvironment();
    this.previewScene.add(this.warehouseGroup);

    // 2. Thick Rectangular Beveled Concrete Slab Pedestal (2.6m wide x 0.28m tall x 2.2m deep, top surface at y = slabTopY = 0)
    this.pedestalSlabGroup = this.buildConcretePedestalSlab();
    this.previewScene.add(this.pedestalSlabGroup);

    // 3. Dedicated Pedestal Anchor Group snapped to y = slabTopY (0)
    this.pedestalGroup = new THREE.Group();
    this.pedestalGroup.name = 'pedestalGroup';
    this.pedestalGroup.position.set(0.83, this.slabTopY, 0);
    this.previewScene.add(this.pedestalGroup);

    // Subtle rectangular boot-level contact shadow (NO circular disc)
    const shadowGeo = new THREE.PlaneGeometry(0.68, 0.44);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050608,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(-0.14, 0.002, 0.04);
    this.pedestalGroup.add(this.contactShadow);

    // Tactical Operators (Vanguard CT & Syndicate T) anchored on pedestalGroup at y = 0 (slabTopY)
    this.vanguardRig = new OperatorRig(
      'Vanguard',
      'Vanguard-Preview',
      false,
      settingsStore.settings.preferredAgentVanguard
    );
    this.vanguardRig.setShowcaseMode(true);
    this.vanguardRig.setBillboardEnabled(false);

    this.syndicateRig = new OperatorRig(
      'Syndicate',
      'Syndicate-Preview',
      false,
      settingsStore.settings.preferredAgentSyndicate
    );
    this.syndicateRig.setShowcaseMode(true);
    this.syndicateRig.setBillboardEnabled(false);

    this.vanguardRig.root.position.set(-0.18, 0, 0.04);
    this.syndicateRig.root.position.set(-0.18, 0, 0.04);
    this.syndicateRig.root.visible = false;

    this.pedestalGroup.add(this.vanguardRig.root);
    this.pedestalGroup.add(this.syndicateRig.root);

    // Custom GLB Character Slot (used when setShowcaseCharacter(glbUrl) is called)
    this.customCharacterSlot = new THREE.Group();
    this.customCharacterSlot.name = 'customCharacterSlot';
    this.customCharacterSlot.position.set(-0.18, 0, 0.04);
    this.pedestalGroup.add(this.customCharacterSlot);

    // 4. Adjacent 3D Weapon Showcase Stand & Weapon Model on the right side of the concrete slab
    const showcase = this.buildWeaponShowcaseStand();
    this.weaponShowcaseGroup = showcase.standGroup;
    this.weaponMountSlot = showcase.mountSlot;
    this.pedestalGroup.add(this.weaponShowcaseGroup);

    // 5. Floating Dust Motes in the warehouse spotlight beam
    const dust = this.buildFloatingDustMotes(220);
    this.dustMotesPoints = dust.points;
    this.dustBasePositions = dust.basePositions;
    this.previewScene.add(this.dustMotesPoints);

    // Populate initial showcase weapon on the pedestal weapon stand
    this.updateShowcaseWeaponMesh('m4a4');

    // Expose global helper hook for swapping custom GLB character/weapon models onto the concrete pedestal
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__garamMenuShowcase = {
        pedestalGroup: this.pedestalGroup,
        slabTopY: this.slabTopY,
        setShowcaseCharacter: (glbUrl: string) => this.setShowcaseCharacter(glbUrl),
        setShowcaseWeapon: (glbUrl: string) => this.setShowcaseWeapon(glbUrl),
        resetDefaultCharacter: () => this.resetDefaultCharacter(),
      };
    }
  }

  private buildConcretePedestalSlab(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'weatheredConcretePedestal';
    const concreteTex = createWeatheredConcreteTexture();

    // Top surface sits flush at y = 0 (slabTopY) — weathered lighter concrete top caught by window light
    const topCapMat = new THREE.MeshStandardMaterial({
      color: concreteTex ? 0xc8c2b6 : 0x969086,
      map: concreteTex,
      roughness: 0.76,
      metalness: 0.05,
      envMapIntensity: 0.18,
    });
    // Dark concrete vertical side faces & chamfered rim for high-contrast 3D slab thickness
    const sideSlabMat = new THREE.MeshStandardMaterial({
      color: 0x22252a,
      map: concreteTex,
      roughness: 0.9,
      metalness: 0.08,
      envMapIntensity: 0.12,
    });
    const lowerPlinthMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.94,
      metalness: 0.08,
      envMapIntensity: 0.1,
    });

    // Upper beveled rectangular concrete slab cap (2.60m wide x 0.05m tall x 2.20m deep, y: -0.05 .. 0.00)
    const capH = 0.05;
    const capGeo = new THREE.BoxGeometry(2.6, capH, 2.2);
    const capMesh = new THREE.Mesh(capGeo, [
      sideSlabMat,
      sideSlabMat,
      topCapMat,
      lowerPlinthMat,
      sideSlabMat,
      sideSlabMat,
    ]);
    capMesh.position.set(0, -capH * 0.5, 0);
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    group.add(capMesh);

    // Main thick rectangular concrete slab block (2.54m wide x 0.23m tall x 2.14m deep, y: -0.28 .. -0.05)
    const bodyH = 0.23;
    const bodyGeo = new THREE.BoxGeometry(2.54, bodyH, 2.14);
    const bodyMesh = new THREE.Mesh(bodyGeo, [
      sideSlabMat,
      sideSlabMat,
      sideSlabMat,
      lowerPlinthMat,
      sideSlabMat,
      sideSlabMat,
    ]);
    bodyMesh.position.set(0, -capH - bodyH * 0.5, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // Dark recessed rectangular shadow skirt on the warehouse floor (y = -0.278)
    const skirtGeo = new THREE.PlaneGeometry(2.92, 2.52);
    const skirtMat = new THREE.MeshBasicMaterial({
      color: 0x030406,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.rotation.x = -Math.PI / 2;
    skirtMesh.position.set(0, -0.278, 0);
    group.add(skirtMesh);

    // Match the 3/4 angled perspective of the rectangular concrete slab in the reference screenshot
    group.rotation.y = -0.52;
    return group;
  }

  private buildWarehouseEnvironment(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'militaryWarehouseBackdrop';
    const floorY = -0.28;

    // 1. Dark weathered concrete warehouse floor
    const floorTex = createWarehouseFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      color: floorTex ? 0x35383e : 0x22252a,
      map: floorTex,
      roughness: 0.88,
      metalness: 0.08,
      envMapIntensity: 0.12,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, floorY, -8);
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    // 2. Deep charcoal concrete warehouse walls & ceiling
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x101318,
      roughness: 0.94,
      metalness: 0.1,
      envMapIntensity: 0.1,
    });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(44, 16), wallMat);
    backWall.position.set(0, floorY + 8, -18.5);
    group.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(36, 16), wallMat);
    leftWall.rotation.y = Math.PI * 0.5;
    leftWall.position.set(-14, floorY + 8, -8);
    group.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(36, 16), wallMat);
    rightWall.rotation.y = -Math.PI * 0.5;
    rightWall.position.set(11.5, floorY + 8, -8);
    group.add(rightWall);

    // 3. Industrial steel vertical columns & roof trusses
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x0c0e12,
      roughness: 0.68,
      metalness: 0.52,
      envMapIntensity: 0.14,
    });
    for (const colX of [-8.5, -1.2, 6.2]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, 14, 0.42), steelMat);
      col.position.set(colX, floorY + 7, -18.2);
      group.add(col);
    }
    for (const trussZ of [-5.5, -10.5, -15.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(26, 0.36, 0.32), steelMat);
      beam.position.set(-1, floorY + 7.2, trussZ);
      group.add(beam);
    }

    // 4. Glowing high clerestory factory windows on upper-right wall (matching screenshot light source)
    const windowGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf4f7ff,
    });
    const mullionMat = new THREE.MeshBasicMaterial({
      color: 0x1c2026,
    });
    const buildWindowBank = (zCenter: number, width: number) => {
      const bank = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.35), windowGlowMat);
      bank.add(pane);
      const cols = 8;
      for (let i = 1; i < cols; i++) {
        const x = -width * 0.5 + (width / cols) * i;
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.38, 0.04), mullionMat);
        vBar.position.set(x, 0, 0.02);
        bank.add(vBar);
      }
      const hBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, 0.04), mullionMat);
      hBar.position.set(0, 0, 0.02);
      bank.add(hBar);

      bank.rotation.y = -Math.PI * 0.48;
      bank.position.set(9.8, floorY + 5.15, zCenter);
      return bank;
    };
    group.add(buildWindowBank(-11.8, 5.2));
    group.add(buildWindowBank(-6.0, 4.6));

    // 5. Volumetric sunbeam shaft slanting from upper-right windows onto the concrete pedestal
    const beamGeo = new THREE.ConeGeometry(3.4, 9.5, 24, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe9c8,
      transparent: true,
      opacity: 0.042,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lightBeam = new THREE.Mesh(beamGeo, beamMat);
    lightBeam.position.set(3.2, 2.6, -2.2);
    lightBeam.rotation.z = 0.58;
    lightBeam.rotation.x = 0.22;
    group.add(lightBeam);

    // 6. Stacked dark olive-drab military supply crates on the left midground
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0x1d221a,
      roughness: 0.88,
      metalness: 0.12,
      envMapIntensity: 0.12,
    });
    const crateSpecs: Array<[number, number, number, number, number, number, number]> = [
      [-4.2, floorY + 0.38, -6.2, 1.15, 0.76, 0.82, 0.12],
      [-3.0, floorY + 0.34, -5.8, 0.96, 0.68, 0.78, -0.08],
      [-3.8, floorY + 1.05, -6.1, 0.92, 0.62, 0.74, 0.05],
      [-5.3, floorY + 0.45, -7.0, 1.25, 0.9, 0.95, 0.18],
      [-2.1, floorY + 0.32, -6.5, 0.88, 0.64, 0.72, -0.15],
    ];
    for (const [cx, cy, cz, sx, sy, sz, ry] of crateSpecs) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), crateMat);
      crate.position.set(cx, cy, cz);
      crate.rotation.y = ry;
      group.add(crate);
    }

    // 7. Firing-range bullseye target boards in the center-back (matching screenshot background)
    const targetTex = createTargetSheetTexture();
    const woodFrameMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a1c,
      roughness: 0.88,
      envMapIntensity: 0.12,
    });
    const sheetMat = new THREE.MeshStandardMaterial({
      color: 0x9e9b93,
      map: targetTex,
      roughness: 0.85,
      envMapIntensity: 0.1,
    });
    for (const tx of [-1.45, 0.35]) {
      const stand = new THREE.Group();
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.18, 0.06), woodFrameMat);
      board.position.y = 0.85;
      stand.add(board);

      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.88), sheetMat);
      sheet.position.set(0, 0.88, 0.036);
      stand.add(sheet);

      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.45, 0.06), woodFrameMat);
      legL.position.set(-0.36, 0.72, 0);
      stand.add(legL);
      const legR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.45, 0.06), woodFrameMat);
      legR.position.set(0.36, 0.72, 0);
      stand.add(legR);

      stand.position.set(tx, floorY, -13.2);
      group.add(stand);
    }

    // 8. Military tactical Humvee silhouettes on the right midground
    const vehicleMat = new THREE.MeshStandardMaterial({
      color: 0x1c201a,
      roughness: 0.82,
      metalness: 0.18,
      envMapIntensity: 0.12,
    });
    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0x0d0f12,
      roughness: 0.92,
      envMapIntensity: 0.08,
    });
    const buildTacticalVehicle = (vx: number, vz: number, vyaw: number) => {
      const veh = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 4.1), vehicleMat);
      hull.position.y = 0.78;
      veh.add(hull);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.72, 2.2), vehicleMat);
      cab.position.set(0, 1.52, -0.2);
      veh.add(cab);
      const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 16);
      wheelGeo.rotateZ(Math.PI * 0.5);
      for (const [wx, wz] of [
        [-1.05, 1.28],
        [1.05, 1.28],
        [-1.05, -1.28],
        [1.05, -1.28],
      ]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.42, wz);
        veh.add(w);
      }
      veh.position.set(vx, floorY, vz);
      veh.rotation.y = vyaw;
      return veh;
    };
    group.add(buildTacticalVehicle(3.3, -9.8, -0.46));
    group.add(buildTacticalVehicle(5.6, -5.8, -0.18));

    return group;
  }

  private buildWeaponShowcaseStand(): { standGroup: THREE.Group; mountSlot: THREE.Group } {
    const standGroup = new THREE.Group();
    standGroup.name = 'weaponShowcaseStand';
    // Positioned on the right side of the concrete slab pedestal (y = 0 = slabTopY)
    standGroup.position.set(0.52, 0, 0.16);
    standGroup.rotation.y = -0.38;

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x1e232a,
      roughness: 0.38,
      metalness: 0.78,
    });
    const amberMat = new THREE.MeshBasicMaterial({
      color: 0xe59a2e,
    });

    // Heavy beveled steel base plate resting on the concrete slab
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.028, 0.32), metalMat);
    basePlate.position.set(0, 0.014, 0);
    standGroup.add(basePlate);

    // Amber accent light bar along the front edge of the weapon stand base
    const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.008, 0.012), amberMat);
    accentStrip.position.set(0, 0.029, 0.155);
    standGroup.add(accentStrip);

    // Twin angled tactical cradle struts supporting the showcase weapon
    for (const sx of [-0.18, 0.18]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.56, 0.045), metalMat);
      strut.position.set(sx, 0.29, -0.02);
      strut.rotation.x = 0.12;
      standGroup.add(strut);

      const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.09), metalMat);
      cradle.position.set(sx, 0.57, -0.05);
      standGroup.add(cradle);
    }

    // Crossbar & telemetry plaque between the struts
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.025), metalMat);
    crossbar.position.set(0, 0.34, 0.01);
    standGroup.add(crossbar);

    const mountSlot = new THREE.Group();
    mountSlot.name = 'weaponShowcaseMountSlot';
    mountSlot.position.set(0, 0.64, -0.02);
    mountSlot.rotation.set(0.08, Math.PI * 0.5, 0.12);
    standGroup.add(mountSlot);

    return { standGroup, mountSlot };
  }

  private createFallbackShowcaseRifle(): THREE.Group {
    const g = new THREE.Group();
    const gunMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      roughness: 0.35,
      metalness: 0.82,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xc8882a,
      roughness: 0.32,
      metalness: 0.68,
    });
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.42), gunMat);
    g.add(receiver);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.075, 0.28), gunMat);
    handguard.position.set(0, 0.01, -0.32);
    g.add(handguard);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 12), gunMat);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.02, -0.52);
    g.add(barrel);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.24), gunMat);
    stock.position.set(0, -0.01, 0.31);
    g.add(stock);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.19, 0.075), accentMat);
    mag.position.set(0, -0.13, -0.05);
    mag.rotation.x = 0.22;
    g.add(mag);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.055, 0.12), accentMat);
    optic.position.set(0, 0.082, -0.02);
    g.add(optic);
    return g;
  }

  private updateShowcaseWeaponMesh(weaponId: string): void {
    if (this.customWeaponActive) return;
    if (this.currentShowcaseWeaponId === weaponId && this.weaponMountSlot.children.length > 0) {
      return;
    }
    this.currentShowcaseWeaponId = weaponId;

    // Clear previous showcase weapon mesh
    while (this.weaponMountSlot.children.length > 0) {
      const child = this.weaponMountSlot.children[0];
      this.weaponMountSlot.remove(child);
    }

    // Mount immediate high-craft procedural fallback rifle while async GLB loads
    const fallback = this.createFallbackShowcaseRifle();
    this.weaponMountSlot.add(fallback);

    const token = ++this.showcaseWeaponToken;
    void kutuzaCatalog
      .getWeaponEntry(weaponId)
      .then((entry) => {
        if (!entry || token !== this.showcaseWeaponToken || this.customWeaponActive) return null;
        return AssetManager.getInstance().loadModelWithFallback(getKutuzaUrls(entry), {
          targetLength: 0.78,
          rotationEuler: KUTUZA_WEAPON_3P_ROTATION,
          castShadow: true,
          receiveShadow: true,
        });
      })
      .then((loaded) => {
        if (!loaded) return;
        if (token !== this.showcaseWeaponToken || this.customWeaponActive) {
          AssetManager.disposeObject3D(loaded);
          return;
        }
        while (this.weaponMountSlot.children.length > 0) {
          this.weaponMountSlot.remove(this.weaponMountSlot.children[0]);
        }
        this.weaponMountSlot.add(loaded);
      })
      .catch(() => {
        // Fallback tactical carbine stays mounted
      });
  }

  private buildFloatingDustMotes(count: number): {
    points: THREE.Points;
    basePositions: Float32Array;
  } {
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const x = -0.6 + rand() * 3.6;
      const y = -0.15 + rand() * 2.85;
      const z = -2.2 + rand() * 3.4;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xffeacc,
      size: 0.022,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.name = 'warehouseDustMotes';
    return { points, basePositions };
  }

  /**
   * Loads a custom 3D character `.glb` model via GLTFLoader, scales it to ~1.80m standing height,
   * and snaps its bounding-box bottom-center strictly to `y = 0` (`slabTopY`) inside `pedestalGroup`.
   */
  public async setShowcaseCharacter(glbUrl: string): Promise<THREE.Object3D> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(glbUrl);
    const model = gltf.scene || gltf.scenes[0];

    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const targetHeight = 1.8;
    const scale = size.y > 0.001 ? targetHeight / size.y : 1;
    model.scale.multiplyScalar(scale);

    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());

    // Snap bottom-center of bounding box to y = 0 (slabTopY) in pedestalGroup
    model.position.x -= center.x;
    model.position.y -= scaledBox.min.y;
    model.position.z -= center.z;

    model.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    while (this.customCharacterSlot.children.length > 0) {
      const prev = this.customCharacterSlot.children[0];
      this.customCharacterSlot.remove(prev);
      AssetManager.disposeObject3D(prev, true);
    }

    this.customCharacterSlot.add(model);
    this.customCharacterActive = true;
    this.vanguardRig.root.visible = false;
    this.syndicateRig.root.visible = false;
    return model;
  }

  /**
   * Restores the default faction tactical operator rig on the concrete pedestal.
   */
  public resetDefaultCharacter(): void {
    this.customCharacterActive = false;
    while (this.customCharacterSlot.children.length > 0) {
      const prev = this.customCharacterSlot.children[0];
      this.customCharacterSlot.remove(prev);
      AssetManager.disposeObject3D(prev, true);
    }
    this.vanguardRig.root.visible = this.activeFaction === 'Vanguard';
    this.syndicateRig.root.visible = this.activeFaction === 'Syndicate';
  }

  /**
   * Loads a custom 3D weapon `.glb` model via GLTFLoader, normalizes its length,
   * and mounts it onto the weapon showcase stand on the concrete pedestal (`pedestalGroup`).
   */
  public async setShowcaseWeapon(glbUrl: string): Promise<THREE.Object3D> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(glbUrl);
    const model = gltf.scene || gltf.scenes[0];

    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetLen = 0.86;
    model.scale.multiplyScalar(targetLen / maxDim);

    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());
    model.position.sub(center);

    model.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    while (this.weaponMountSlot.children.length > 0) {
      const prev = this.weaponMountSlot.children[0];
      this.weaponMountSlot.remove(prev);
      AssetManager.disposeObject3D(prev, true);
    }

    this.weaponMountSlot.add(model);
    this.customWeaponActive = true;
    return model;
  }

  public setPointerParallax(normX: number, normY: number): void {
    this.parallaxTargetX = THREE.MathUtils.clamp(normX, -1, 1);
    this.parallaxTargetY = THREE.MathUtils.clamp(normY, -1, 1);
  }

  public setEnvironment(envMap: THREE.Texture | null): void {
    this.previewScene.environment = envMap;
  }

  public setMode(mode: BuyPreviewMode): void {
    this.mode = mode;
    const isLobby = mode === 'lobby';
    this.warehouseGroup.visible = isLobby;
    this.pedestalSlabGroup.visible = isLobby;
    this.weaponShowcaseGroup.visible = isLobby;
    this.dustMotesPoints.visible = isLobby;
    this.previewScene.background = isLobby ? new THREE.Color(0x090b0f) : null;
    this.previewScene.fog = isLobby ? new THREE.FogExp2(0x0a0d12, 0.042) : null;
  }

  public getMode(): BuyPreviewMode {
    return this.mode;
  }

  public setActive(active: boolean): void {
    this.isActive = active;
    if (!active) {
      this.hoveredItemId = null;
      this.turntableYaw = 0;
      this.turntableVelocity = 0;
    }
  }

  public get active(): boolean {
    return this.isActive;
  }

  public setHoveredBuyItem(itemId: string | null): void {
    this.hoveredItemId = itemId;
  }

  public setLobbyWeapon(weaponId: string | null): void {
    this.lobbyWeaponId = weaponId;
    if (weaponId) {
      this.customWeaponActive = false;
      this.updateShowcaseWeaponMesh(weaponId);
    }
  }

  public getLobbyWeaponId(): string | null {
    return this.lobbyWeaponId;
  }

  public addTurntableDelta(deltaPixelsX: number): void {
    if (!Number.isFinite(deltaPixelsX)) return;
    const deltaRad = deltaPixelsX * 0.0085;
    this.turntableYaw += deltaRad;
    this.turntableVelocity = deltaRad * 0.35;
  }

  public setAgentModel(faction: 'Vanguard' | 'Syndicate', agentId: string): void {
    if (faction === 'Syndicate') {
      this.syndicateRig.setPreferredAgent('Syndicate', agentId);
    } else {
      this.vanguardRig.setPreferredAgent('Vanguard', agentId);
    }
  }

  public update(
    dt: number,
    faction: 'Vanguard' | 'Syndicate',
    fallbackActiveWeaponId: string | null = null
  ): void {
    if (!this.isActive) return;
    this.elapsed += Math.min(dt, 0.1);
    this.activeFaction = faction;

    // Smooth inertia damping for horizontal mouse-drag turntable rotation
    if (Math.abs(this.turntableVelocity) > 0.00005) {
      this.turntableYaw += this.turntableVelocity;
      this.turntableVelocity *= Math.exp(-8.5 * Math.min(dt, 0.05));
    } else {
      this.turntableVelocity = 0;
    }

    // Smooth camera pointer parallax
    const lerpFactor = 1 - Math.exp(-6.0 * Math.min(dt, 0.05));
    this.parallaxCurrentX += (this.parallaxTargetX - this.parallaxCurrentX) * lerpFactor;
    this.parallaxCurrentY += (this.parallaxTargetY - this.parallaxCurrentY) * lerpFactor;

    const isSyndicate = faction === 'Syndicate';
    if (!this.customCharacterActive) {
      this.vanguardRig.root.visible = !isSyndicate;
      this.syndicateRig.root.visible = isSyndicate;
    }

    const activeRig = isSyndicate ? this.syndicateRig : this.vanguardRig;
    const sourceItem =
      this.mode === 'lobby' ? this.lobbyWeaponId : (this.hoveredItemId ?? fallbackActiveWeaponId);
    const resolvedWeapon = resolvePreviewWeaponId(faction, sourceItem, this.mode);
    void activeRig.setWeapon(resolvedWeapon);
    activeRig.update(dt, {
      isMoving: false,
      speed: 0,
      isCrouching: false,
      isDead: false,
      healthRatio: 1.0,
      team: faction,
      name: '',
    });

    if (this.mode === 'lobby') {
      this.updateShowcaseWeaponMesh(resolvedWeapon);

      // Gently animate floating dust motes in the warehouse spotlight beam
      const posAttr = this.dustMotesPoints.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = this.dustBasePositions[i * 3];
        const by = this.dustBasePositions[i * 3 + 1];
        const bz = this.dustBasePositions[i * 3 + 2];
        const phase = i * 0.73;
        const ny = ((by + this.elapsed * 0.045 + (i % 7) * 0.02) % 2.85) - 0.15;
        const nx = bx + Math.sin(this.elapsed * 0.55 + phase) * 0.08;
        const nz = bz + Math.cos(this.elapsed * 0.48 + phase) * 0.06;
        posAttr.setXYZ(i, nx, ny, nz);
      }
      posAttr.needsUpdate = true;
    }

    const baseYaw = -0.28;
    const subtleSway = Math.sin(this.elapsed * 0.75) * 0.035;
    this.pedestalGroup.rotation.y = baseYaw + this.turntableYaw + subtleSway;
  }

  public render(
    renderer: THREE.WebGLRenderer,
    viewportWidth: number,
    viewportHeight: number
  ): void {
    if (!this.isActive || viewportWidth <= 0 || viewportHeight <= 0) return;

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    if (this.mode === 'lobby') {
      const aspect = viewportWidth / Math.max(1, viewportHeight);
      const framing = computeLobbyStageFraming(aspect);
      const lobbyCamY = 1.46;
      const lobbyCamZ = 4.35;
      const lobbyTargetY = 0.72;
      const pedestalX = +(framing.rightX * (lobbyCamZ / framing.cameraPos.z)).toFixed(4);

      this.previewCamera.fov = framing.fov;
      this.previewCamera.aspect = aspect;
      this.previewCamera.position.set(
        framing.cameraPos.x + this.parallaxCurrentX * 0.09,
        lobbyCamY + this.parallaxCurrentY * 0.05,
        lobbyCamZ
      );
      this.previewCamera.lookAt(
        framing.cameraTarget.x + this.parallaxCurrentX * 0.04,
        lobbyTargetY + this.parallaxCurrentY * 0.03,
        framing.cameraTarget.z
      );
      this.previewCamera.updateProjectionMatrix();

      // Anchor both the rectangular concrete slab pedestal and pedestalGroup at (pedestalX, slabTopY, 0)
      this.pedestalSlabGroup.position.set(pedestalX, this.slabTopY, 0);
      this.pedestalGroup.position.set(pedestalX, this.slabTopY, 0);
      this.spotLight.target.position.set(pedestalX, this.slabTopY + 0.65, 0);
      this.spotLight.target.updateMatrixWorld(true);

      this.vanguardRig.root.position.set(-0.18, 0, 0.04);
      this.syndicateRig.root.position.set(-0.18, 0, 0.04);
      this.customCharacterSlot.position.set(-0.18, 0, 0.04);

      renderer.setViewport(0, 0, viewportWidth, viewportHeight);
      renderer.setScissorTest(false);
      renderer.clearDepth();
      renderer.render(this.previewScene, this.previewCamera);
    } else {
      const stageX = Math.floor(viewportWidth * 0.62);
      const stageW = Math.max(1, viewportWidth - stageX);
      const stageH = viewportHeight;

      this.previewCamera.fov = 34;
      this.previewCamera.aspect = stageW / Math.max(1, stageH);
      this.previewCamera.position.set(0, 1.0, 3.35);
      this.previewCamera.lookAt(0, 0.94, 0);
      this.previewCamera.updateProjectionMatrix();

      this.pedestalGroup.position.set(0, 0, 0);
      this.vanguardRig.root.position.set(0, 0, 0);
      this.syndicateRig.root.position.set(0, 0, 0);

      renderer.setViewport(stageX, 0, stageW, stageH);
      renderer.setScissor(stageX, 0, stageW, stageH);
      renderer.setScissorTest(true);
      renderer.clearDepth();
      renderer.render(this.previewScene, this.previewCamera);

      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, viewportWidth, viewportHeight);
    }

    renderer.autoClear = prevAutoClear;
  }

  public dispose(): void {
    this.vanguardRig.dispose();
    this.syndicateRig.dispose();
    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
    this.dustMotesPoints.geometry.dispose();
    (this.dustMotesPoints.material as THREE.Material).dispose();
    AssetManager.disposeObject3D(this.pedestalSlabGroup, true);
    AssetManager.disposeObject3D(this.warehouseGroup, true);
    AssetManager.disposeObject3D(this.weaponShowcaseGroup, true);
    AssetManager.disposeObject3D(this.customCharacterSlot, true);
  }
}
