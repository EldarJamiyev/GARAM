import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AssetManager } from './AssetManager.js';
import { PostProcessPipeline } from './PostProcessPipeline.js';
import { ViewmodelLighting } from './ViewmodelLighting.js';
import { computeViewmodelFov, VIEWMODEL_NEAR_PLANE } from '../viewmodel/ViewmodelRig.js';
import { BuyOperatorPreview } from '../ui/BuyOperatorPreview.js';
import { MapVisibilityCuller } from './MapVisibilityCuller.js';
import { FirstPersonBodyRig, type FirstPersonBodyPose } from './FirstPersonBodyRig.js';
import { getCs2goMapSkyHdrUrl } from './CS2GoAssetCatalog.js';
import type { Cs2goMapConfig } from '../maps/Cs2goMapMaterialHydrator.js';

import { QualityTier, FpsLimit, settingsStore } from '../core/SettingsStore.js';

const _renderSizeScratch = new THREE.Vector2();

export const DUST2_LOBBY_CAMERA = {
  fov: 62,
  position: { x: 4.2, y: 3.65, z: -56.2 },
  target: { x: 26.0, y: 5.3, z: -57.2 },
} as const;

const SOFTWARE_RENDERER_RE = /swiftshader|microsoft basic render|basic render|llvmpipe|softpipe|software/i;

export function isSoftwareRendererString(rendererStr: string): boolean {
  return SOFTWARE_RENDERER_RE.test(rendererStr);
}

export function probeSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbgInfo
      ? String(gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoftwareRendererString(rendererStr);
  } catch {
    return false;
  }
}

export class SceneManager {
  public worldScene: THREE.Scene;
  public worldCamera: THREE.PerspectiveCamera;
  public viewmodelScene: THREE.Scene;
  public viewmodelCamera: THREE.PerspectiveCamera;
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public skyMesh: THREE.Mesh;
  public horizonMesh: THREE.InstancedMesh;
  public envMap: THREE.Texture;
  public postProcess: PostProcessPipeline;
  public viewmodelLighting: ViewmodelLighting;
  public readonly buyPreview: BuyOperatorPreview;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private vmEnvRenderTarget: THREE.WebGLRenderTarget | null = null;
  private renderer: THREE.WebGLRenderer;
  public isSoftwareGl = false;
  public readonly supportsBptc: boolean;
  public readonly supportsS3tc: boolean;
  public readonly isFallbackReflect: boolean;
  private mapVisibility: MapVisibilityCuller | null = null;
  public activeQualityTier: QualityTier = 'HIGH';
  public currentDpr = 1;
  public fpsLimit: FpsLimit = 'VSYNC';
  private shadowDirty = true;
  private shadowAccum = 0;
  public onAfterRenderOverlay?: (renderer: THREE.WebGLRenderer, width: number, height: number) => void;
  private msgChannel: MessageChannel | null = null;
  private pendingFrameCb: ((now: number) => void) | null = null;
  private pacingTargetCb: ((now: number) => void) | null = null;
  private pacingTimerId: number | null = null;
  private lastPacedFrameMs = 0;
  private playerFeetShadow: THREE.Mesh;
  public readonly firstPersonBody: FirstPersonBodyRig;
  private activeLobbyCamera: {
    fov: number;
    position: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
  } = {
    fov: DUST2_LOBBY_CAMERA.fov,
    position: { ...DUST2_LOBBY_CAMERA.position },
    target: { ...DUST2_LOBBY_CAMERA.target },
  };

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    // Detect software WebGL (SwiftShader / Microsoft Basic Render / llvmpipe) to prevent shadow-pass stalls
    const gl = renderer.getContext();
    const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbgInfo
      ? String(gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    this.isSoftwareGl = isSoftwareRendererString(rendererStr);
    this.supportsBptc = Boolean(gl.getExtension('EXT_texture_compression_bptc'));
    this.supportsS3tc = Boolean(gl.getExtension('WEBGL_compressed_texture_s3tc'));
    this.isFallbackReflect = this.isSoftwareGl || !this.supportsBptc;

    renderer.info.autoReset = true;
    renderer.shadowMap.autoUpdate = false;

    if (this.isSoftwareGl) {
      this.currentDpr = 0.75;
      renderer.setPixelRatio(0.75);
      renderer.shadowMap.enabled = false;
    }

    AssetManager.getInstance().setMaxAnisotropy(
      this.isSoftwareGl ? 4 : renderer.capabilities.getMaxAnisotropy()
    );
    AssetManager.getInstance().enableTextureTranscoding(renderer);

    // 1. World Scene & Camera with crisp CS_OFFICE winter daylight atmospheric perspective
    this.worldScene = new THREE.Scene();
    this.worldScene.fog = new THREE.FogExp2(0xd6e1ec, 0.0032);
    this.worldCamera = new THREE.PerspectiveCamera(90, window.innerWidth / window.innerHeight, 0.05, 2400);

    // 2. Viewmodel Scene & Camera (Dual-pass at CS2 Default 60 deg FOV, max 66 deg narrow, near 0.05m)
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelCamera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      VIEWMODEL_NEAR_PLANE,
      10
    );
    this.updateViewmodelProjection(window.innerWidth, window.innerHeight);

    // 3. PMREM Image-Based Lighting (IBL) — Dedicated RoomEnvironment studio HDR for crisp CS2 viewmodel PBR
    this.envRenderTarget = this.generateProceduralPMREM(renderer);
    this.envMap = this.envRenderTarget.texture;
    this.worldScene.environment = this.envMap;
    this.vmEnvRenderTarget = this.generateViewmodelRoomPMREM(renderer);
    this.viewmodelScene.environment = this.vmEnvRenderTarget.texture;
    if (!this.isSoftwareGl) {
      this.loadHdrEnvironment(renderer);
    }

    // 4. Crisp CS_OFFICE Winter Sun + Bright Sky Bounce GI
    this.hemiLight = new THREE.HemisphereLight(0xc2d8f0, 0x707882, 0.92);
    this.worldScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff6ea, 1.95);
    this.sunLight.position.set(42, 58, -38);
    this.sunLight.target.position.set(0, 1.4, 0);
    this.worldScene.add(this.sunLight.target);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 210;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.035;

    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.worldScene.add(this.sunLight);

    // Subtle cool sky bounce fill on shadowed faces so operator silhouettes pop cleanly
    const fillLight = new THREE.DirectionalLight(0x9cc4f0, 0.35);
    fillLight.position.set(-42, 24, -38);
    this.worldScene.add(fillLight);

    // Freeze static world light matrices (eliminates per-frame light matrix multiplications)
    this.hemiLight.updateMatrixWorld(true);
    this.hemiLight.matrixAutoUpdate = false;
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.target.matrixAutoUpdate = false;
    this.sunLight.updateMatrixWorld(true);
    this.sunLight.matrixAutoUpdate = false;
    fillLight.updateMatrixWorld(true);
    fillLight.matrixAutoUpdate = false;

    // Subtle balanced hemisphere ambient on viewmodelScene (3-point directional rig owned by ViewmodelLighting)
    const vmHemi = new THREE.HemisphereLight(0xe4eefc, 0x6a5844, 0.58);
    this.viewmodelScene.add(vmHemi);
    vmHemi.updateMatrixWorld(true);
    vmHemi.matrixAutoUpdate = false;

    // 5. Atmospheric Rayleigh/Mie Sky Dome with soft bloomed solar aureole
    this.skyMesh = this.buildAtmosphericSky();
    this.worldScene.add(this.skyMesh);

    // 6. Distant Sunlit Mediterranean Skyline + Industrial Foundry Cranes (1 draw call)
    this.horizonMesh = this.buildDistantHorizon();
    this.worldScene.add(this.horizonMesh);

    // 7. CS2 Post-Processing Optical Pipeline (GTAO crevice contact shadows + filmic bloom)
    this.postProcess = new PostProcessPipeline(renderer, this.worldScene, this.worldCamera, this.isSoftwareGl);

    // 8. Dynamic Viewmodel Zone Lighting Controller
    this.viewmodelLighting = new ViewmodelLighting(this.viewmodelScene);

    // 9. Subtle First-Person Grounded Contact Shadow Disc (visible when looking down at feet)
    const feetShadowGeo = new THREE.CircleGeometry(0.42, 20);
    feetShadowGeo.rotateX(-Math.PI / 2);
    const feetShadowMat = new THREE.MeshBasicMaterial({
      color: 0x090b0f,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.playerFeetShadow = new THREE.Mesh(feetShadowGeo, feetShadowMat);
    this.playerFeetShadow.position.set(0, 0.02, 0);
    this.playerFeetShadow.castShadow = false;
    this.playerFeetShadow.receiveShadow = false;
    this.worldScene.add(this.playerFeetShadow);

    this.firstPersonBody = new FirstPersonBodyRig();
    this.firstPersonBody.root.visible = false;
    this.worldScene.add(this.firstPersonBody.root);

    // 10. CS2 Buy Menu Full-Body Operator Showcase & World Scrim Pass
    this.buyPreview = new BuyOperatorPreview(this.vmEnvRenderTarget.texture);
  }

  private generateProceduralPMREM(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const pmremGen = new THREE.PMREMGenerator(renderer);
    pmremGen.compileEquirectangularShader();

    const envScene = new THREE.Scene();

    const geo = new THREE.SphereGeometry(100, 32, 16);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#103c75');
    grad.addColorStop(0.46, '#5c9ad0');
    grad.addColorStop(0.74, '#eadac4');
    grad.addColorStop(0.82, '#7d6952');
    grad.addColorStop(1.0, '#362c22');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Soft radial sun bloom for metallic viewmodel specular reflections
    const sunGrad = ctx.createRadialGradient(356, 68, 4, 356, 68, 56);
    sunGrad.addColorStop(0.0, 'rgba(255, 250, 238, 1.0)');
    sunGrad.addColorStop(0.32, 'rgba(255, 224, 175, 0.72)');
    sunGrad.addColorStop(1.0, 'rgba(255, 210, 150, 0.0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(290, 10, 130, 120);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;

    const envMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide });
    const envMesh = new THREE.Mesh(geo, envMat);
    envScene.add(envMesh);

    const envTarget = pmremGen.fromScene(envScene);

    envScene.remove(envMesh);
    geo.dispose();
    envMat.dispose();
    tex.dispose();
    pmremGen.dispose();

    return envTarget;
  }

  private generateViewmodelRoomPMREM(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const pmremGen = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const vmEnvTarget = pmremGen.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmremGen.dispose();
    return vmEnvTarget;
  }

  private activeHdrUrl = '';

  private loadHdrEnvironment(renderer: THREE.WebGLRenderer, url = getCs2goMapSkyHdrUrl('de_dust2')): void {
    if (this.activeHdrUrl === url) return;
    this.activeHdrUrl = url;
    new RGBELoader().load(
      url,
      (texture) => {
        if (this.activeHdrUrl !== url) {
          texture.dispose();
          return;
        }
        const pmremGen = new THREE.PMREMGenerator(renderer);
        pmremGen.compileEquirectangularShader();
        const envTarget = pmremGen.fromEquirectangular(texture);
        texture.dispose();
        pmremGen.dispose();

        if (this.envRenderTarget) {
          this.envRenderTarget.dispose();
        } else if (this.envMap) {
          this.envMap.dispose();
        }
        this.envRenderTarget = envTarget;
        this.envMap = envTarget.texture;
        this.worldScene.environment = this.envMap;
      },
      undefined,
      () => {
        // Fallback procedural PMREM already active
      }
    );
  }

  public loadMapHdrEnvironment(mapId: string): void {
    if (this.isSoftwareGl) return;
    this.loadHdrEnvironment(this.renderer, getCs2goMapSkyHdrUrl(mapId));
  }

  private buildAtmosphericSky(): THREE.Mesh {
    const skyGeo = new THREE.SphereGeometry(1800, 32, 24);

    const vShader = `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

    const fShader = `
      uniform vec3 sunPosition;
      varying vec3 vWorldPosition;

      void main() {
        vec3 dir = normalize(vWorldPosition);
        float y = dir.y;

        // Bright Source 2 Mediterranean daylight sky gradient (crisp azure zenith -> warm sunlit horizon)
        vec3 zenithColor = vec3(0.16, 0.42, 0.76);
        vec3 midSkyColor = vec3(0.42, 0.68, 0.90);
        vec3 horizonColor = vec3(0.92, 0.87, 0.79);
        vec3 groundColor = vec3(0.46, 0.39, 0.31);

        vec3 sky = mix(horizonColor, midSkyColor, smoothstep(0.0, 0.26, max(y, 0.0)));
        sky = mix(sky, zenithColor, smoothstep(0.20, 0.86, max(y, 0.0)));
        if (y < 0.0) {
          sky = mix(horizonColor, groundColor, clamp(-y * 6.0, 0.0, 1.0));
        }

        // Subtle procedural wispy Mediterranean cirrus clouds
        float cloudUV = atan(dir.z, dir.x) * 3.0;
        float cloudBand = smoothstep(0.08, 0.34, y) * (1.0 - smoothstep(0.45, 0.78, y));
        float wisp = sin(cloudUV * 2.1 + y * 9.0) * cos(cloudUV * 3.7 - y * 6.0) * 0.5 + 0.5;
        sky = mix(sky, vec3(0.95, 0.91, 0.85), cloudBand * smoothstep(0.62, 0.94, wisp) * 0.16);

        // Realistic tight solar disc + crisp Mie corona (eliminating blown-out white sun blob)
        vec3 sunDir = normalize(sunPosition);
        float sunDot = max(dot(dir, sunDir), 0.0);
        float solarDisc = smoothstep(0.9990, 0.9997, sunDot) * 1.8;
        float mieCore = pow(sunDot, 180.0) * 0.45;
        float mieAureole = pow(sunDot, 42.0) * 0.14;
        float mieGlow = pow(sunDot, 14.0) * 0.06;
        float warmHorizon = pow(1.0 - clamp(abs(y), 0.0, 1.0), 5.0) * 0.16;

        vec3 finalColor = sky
          + vec3(1.0, 0.98, 0.90) * solarDisc
          + vec3(1.0, 0.92, 0.78) * mieCore
          + vec3(1.0, 0.84, 0.62) * (mieAureole + mieGlow)
          + vec3(0.94, 0.82, 0.68) * warmHorizon;
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `;

    const skyMat = new THREE.ShaderMaterial({
      vertexShader: vShader,
      fragmentShader: fShader,
      uniforms: {
        sunPosition: { value: this.sunLight.position },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });

    return new THREE.Mesh(skyGeo, skyMat);
  }

  /**
   * Distant sunlit Mediterranean city skyline + industrial foundry cranes on +X side (1 draw call)
   */
  private buildDistantHorizon(): THREE.InstancedMesh {
    const numBaseStructures = 56;
    const craneParts = 12; // 4 distant steel cranes (mast + jib + counter-jib) behind B Foundry (+X)
    const totalInstances = numBaseStructures * 2 + craneParts;
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const horizonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      fog: true,
    });

    const instanced = new THREE.InstancedMesh(unitBox, horizonMat, totalInstances);
    instanced.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const warmPalette = [0xc2b097, 0xb8a58b, 0xcab89d, 0xa8967e, 0xbc9f84];
    const industrialPalette = [0x6e7b88, 0x5c6976, 0x7a8590, 0x64707d];
    const radius = 195;

    for (let i = 0; i < numBaseStructures; i++) {
      const seed = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = seed - Math.floor(seed);
      const seed2 = Math.sin(i * 78.233) * 19341.1234;
      const r2 = seed2 - Math.floor(seed2);

      const angle = (i / numBaseStructures) * Math.PI * 2;
      const dist = radius + (r1 - 0.5) * 38;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const isFoundrySide = x > 55;

      let sx: number;
      let sy: number;
      let sz: number;

      if (r1 < 0.52) {
        sx = 20 + r2 * 24;
        sy = 12 + r1 * 18;
        sz = 18 + r2 * 18;
      } else if (r1 < 0.82) {
        sx = 13 + r2 * 14;
        sy = 20 + r2 * 16;
        sz = 13 + r2 * 12;
      } else {
        // Tall Mediterranean bell tower / spire / industrial silo
        sx = 7 + r2 * 5;
        sy = 30 + r2 * 16;
        sz = 7 + r2 * 5;
      }

      dummy.position.set(x, sy * 0.5 - 4, z);
      dummy.rotation.set(0, r2 * Math.PI, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      instanced.setMatrixAt(i * 2, dummy.matrix);
      const pal = isFoundrySide ? industrialPalette : warmPalette;
      tint.setHex(pal[i % pal.length]);
      instanced.setColorAt(i * 2, tint);

      // Terraced rooftop parapet / pitched bell-tower crown
      const upperSx = sx * (0.44 + r1 * 0.24);
      const upperSy = 5 + r2 * 11;
      const upperSz = sz * (0.44 + r2 * 0.24);
      dummy.position.set(x, sy - 4 + upperSy * 0.5, z);
      dummy.scale.set(upperSx, upperSy, upperSz);
      dummy.updateMatrix();
      instanced.setMatrixAt(i * 2 + 1, dummy.matrix);
      tint.setHex(isFoundrySide ? industrialPalette[(i + 1) % industrialPalette.length] : 0xb38466);
      instanced.setColorAt(i * 2 + 1, tint);
    }

    // 4 Distant Industrial Foundry Tower Cranes on East (+X) Skyline
    let idx = numBaseStructures * 2;
    const craneSpecs = [
      { x: 148, z: -48, h: 46, yaw: 0.45 },
      { x: 162, z: -12, h: 52, yaw: -0.32 },
      { x: 155, z: 26, h: 42, yaw: 0.85 },
      { x: 138, z: -78, h: 38, yaw: -0.65 },
    ];
    for (const c of craneSpecs) {
      // Mast
      dummy.position.set(c.x, c.h * 0.5 - 4, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(2.4, c.h, 2.4);
      dummy.updateMatrix();
      instanced.setMatrixAt(idx, dummy.matrix);
      tint.setHex(0x8a5b3e);
      instanced.setColorAt(idx++, tint);

      // Horizontal Jib
      dummy.position.set(c.x + Math.cos(c.yaw) * 10, c.h - 4.5, c.z - Math.sin(c.yaw) * 10);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(34, 2.0, 2.0);
      dummy.updateMatrix();
      instanced.setMatrixAt(idx, dummy.matrix);
      tint.setHex(0x9a6948);
      instanced.setColorAt(idx++, tint);

      // Operator Cab / Counterweight
      dummy.position.set(c.x - Math.cos(c.yaw) * 8, c.h - 5.5, c.z + Math.sin(c.yaw) * 8);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(6.5, 4.0, 3.6);
      dummy.updateMatrix();
      instanced.setMatrixAt(idx, dummy.matrix);
      tint.setHex(0x525d68);
      instanced.setColorAt(idx++, tint);
    }

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    return instanced;
  }

  /**
   * Configures warm golden Counter-Strike 2 (Source 2) Mediterranean daylight for Dust 2:
   * ~34 deg angled warm gold sunlight against cool slate-blue sky shadows and sunlit sandstone haze.
   */
  public configureDust2Atmosphere(): void {
    this.horizonMesh.visible = false;
    this.worldScene.fog = new THREE.FogExp2(0xd9c8b0, 0.0042);
    this.hemiLight.color.setHex(0x78aee8);
    this.hemiLight.groundColor.setHex(0x8f6b47);
    this.hemiLight.intensity = 0.58;

    this.sunLight.color.setHex(0xffe1ad);
    this.sunLight.intensity = 3.1;
    this.sunLight.position.set(62, 46, 36);
    this.sunLight.target.position.set(-22, 3.5, 6);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.updateMatrixWorld(true);

    const d = 64;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.viewmodelLighting.setMapStyle('de_dust2');
    this.invalidateShadows();
  }

  /**
   * Configures crisp CS_OFFICE winter daylight atmosphere and enables distant city/foundry horizon.
   */
  public configureOfficeAtmosphere(): void {
    this.horizonMesh.visible = true;
    this.worldScene.fog = new THREE.FogExp2(0xd6e1ec, 0.0028);
    this.hemiLight.color.setHex(0xc6dcf4);
    this.hemiLight.groundColor.setHex(0x7c8590);
    this.hemiLight.intensity = 0.96;

    this.sunLight.color.setHex(0xfff8ee);
    this.sunLight.intensity = 2.15;
    this.sunLight.position.set(42, 58, -38);
    this.sunLight.target.position.set(0, 1.4, 0);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.updateMatrixWorld(true);

    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.viewmodelLighting.setMapStyle('cs_office');
    this.invalidateShadows();
  }

  public configureNukeAtmosphere(): void {
    this.horizonMesh.visible = false;
    this.worldScene.fog = new THREE.FogExp2(0xcbd6e2, 0.0014);
    this.hemiLight.color.setHex(0x8fc0e8);
    this.hemiLight.groundColor.setHex(0x5a6169);
    this.hemiLight.intensity = 0.88;

    this.sunLight.color.setHex(0xfff4df);
    this.sunLight.intensity = 2.65;
    this.sunLight.position.set(52, 60, -28);
    this.sunLight.target.position.set(4, 2.0, -4);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.updateMatrixWorld(true);

    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.viewmodelLighting.setMapStyle('de_nuke');
    this.invalidateShadows();
  }

  public configureInfernoAtmosphere(): void {
    this.horizonMesh.visible = false;
    this.worldScene.fog = new THREE.FogExp2(0xdad2c4, 0.0014);
    this.hemiLight.color.setHex(0x89bbe8);
    this.hemiLight.groundColor.setHex(0x886e54);
    this.hemiLight.intensity = 0.82;

    this.sunLight.color.setHex(0xffe9c8);
    this.sunLight.intensity = 2.9;
    this.sunLight.position.set(58, 48, 34);
    this.sunLight.target.position.set(0, 1.5, 0);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.updateMatrixWorld(true);

    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.viewmodelLighting.setMapStyle('de_inferno');
    this.invalidateShadows();
  }

  public configureSnowAtmosphere(): void {
    this.horizonMesh.visible = false;
    this.worldScene.fog = new THREE.FogExp2(0xd9ecff, 0.0045);
    this.hemiLight.color.setHex(0xd9ecff);
    this.hemiLight.groundColor.setHex(0xb8cbe0);
    this.hemiLight.intensity = 1.05;

    this.sunLight.color.setHex(0xf4f9ff);
    this.sunLight.intensity = 2.25;
    this.sunLight.position.set(32, 54, -26);
    this.sunLight.target.position.set(0, 1.0, 0);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.updateMatrixWorld(true);

    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.viewmodelLighting.setMapStyle('fy_snow');
    this.invalidateShadows();
  }

  public configureMapAtmosphere(mapId: string): void {
    if (mapId === 'cs_office' || mapId === 'cs_office_glb') {
      this.configureOfficeAtmosphere();
      this.horizonMesh.visible = false;
    } else if (mapId === 'cs_assault' || mapId === 'cs_italy' || mapId === 'de_mirage') {
      this.configureDust2Atmosphere();
      this.horizonMesh.visible = false;
    } else {
      this.configureDust2Atmosphere();
    }
  }

  /**
   * Applies authentic per-map sun direction, color, ambient hemisphere bounce, and light-centered
   * shadow frustum from a CS2GO `*-config.json` (preserving natural visibility on high-elevation
   * maps like Vertigo at Y=+299m and Cache at Y=+41m).
   */
  public applyCs2goConfigAtmosphere(
    cfg: Cs2goMapConfig | null | undefined,
    mapCenter: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }
  ): void {
    this.horizonMesh.visible = false;
    if (!cfg) return;

    if (cfg.ambient) {
      this.hemiLight.color.setHex(cfg.ambient.skyColor || 0x9ec5e8);
      this.hemiLight.groundColor.setHex(cfg.ambient.groundColor || 0x6b6054);
      this.hemiLight.intensity = Math.max(0.74, Math.min(1.12, (cfg.ambient.intensity || 1.2) * 0.62));
      this.hemiLight.updateMatrixWorld(true);
    }

    if (cfg.sun) {
      const pitchRad = THREE.MathUtils.degToRad(Math.max(15, Math.min(82, cfg.sun.pitch || 55)));
      const yawRad = THREE.MathUtils.degToRad(cfg.sun.yaw || 45);
      const dist = 85;
      const horiz = Math.cos(pitchRad) * dist;
      const sx = mapCenter.x + Math.cos(yawRad) * horiz;
      const sy = mapCenter.y + Math.sin(pitchRad) * dist;
      const sz = mapCenter.z + Math.sin(yawRad) * horiz;

      this.sunLight.color.setHex(cfg.sun.color || 0xfff2dc);
      this.sunLight.intensity = Math.max(2.1, Math.min(3.15, (cfg.sun.intensity || 7.5) * 0.34));
      this.sunLight.position.set(sx, sy, sz);
      this.sunLight.target.position.set(mapCenter.x, mapCenter.y, mapCenter.z);
      this.sunLight.target.updateMatrixWorld(true);
      this.sunLight.updateMatrixWorld(true);

      const d = 68;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }

    // Subtle distance haze that never washes out 3D skyboxes
    const fogTint = cfg.ambient?.skyColor
      ? new THREE.Color(cfg.ambient.skyColor).lerp(new THREE.Color(0xdad4c8), 0.55)
      : new THREE.Color(0xd8d2c6);
    this.worldScene.fog = new THREE.FogExp2(fogTint.getHex(), 0.0012);
    this.invalidateShadows();
  }

  public setLobbyCameraForMap(
    mapId: string,
    desc: {
      spawnPoints: {
        VANGUARD_CT: { x: number; y: number; z: number };
        OBSIDIAN_T: { x: number; y: number; z: number };
      };
      bombsites: {
        A: { center: { x: number; y: number; z: number } };
        B: { center: { x: number; y: number; z: number } };
      };
    }
  ): void {
    if (mapId === 'de_dust2') {
      this.activeLobbyCamera = {
        fov: DUST2_LOBBY_CAMERA.fov,
        position: { ...DUST2_LOBBY_CAMERA.position },
        target: { ...DUST2_LOBBY_CAMERA.target },
      };
      return;
    }

    const ct = desc.spawnPoints.VANGUARD_CT;
    const siteA = desc.bombsites.A.center;
    const siteB = desc.bombsites.B.center;
    const midX = (siteA.x + siteB.x) * 0.5;
    const midY = (siteA.y + siteB.y) * 0.5;
    const midZ = (siteA.z + siteB.z) * 0.5;

    this.activeLobbyCamera = {
      fov: 66,
      position: { x: ct.x, y: ct.y + 2.35, z: ct.z },
      target: { x: midX, y: Math.max(ct.y + 1.4, midY + 1.2), z: midZ },
    };
  }

  public update(dt: number, cameraPos: THREE.Vector3, currentZone?: string): void {
    this.skyMesh.position.copy(cameraPos);
    this.playerFeetShadow.position.set(cameraPos.x, cameraPos.y - 1.66, cameraPos.z);
    if (this.horizonMesh.visible) {
      this.horizonMesh.position.set(cameraPos.x, 0, cameraPos.z);
    }
    if (currentZone) {
      this.viewmodelLighting.update(dt, currentZone);
    }
  }

  public invalidateShadows(): void {
    this.shadowDirty = true;
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public updateShadows(dt: number, isStaticFrame: boolean): void {
    this.renderer.shadowMap.autoUpdate = false;
    if (!this.renderer.shadowMap.enabled) return;

    if (this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowAccum = 0;
      return;
    }

    if (isStaticFrame) {
      return;
    }

    this.shadowAccum += dt;
    const interval = this.activeQualityTier === 'HIGH' ? 1 / 60 : 1 / 30;
    if (this.shadowAccum >= interval) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowAccum %= interval;
    }
  }

  public applyQualityTier(tier: QualityTier): void {
    const effectiveTier: QualityTier = this.isSoftwareGl ? 'LOW' : tier;
    this.activeQualityTier = effectiveTier;

    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    let dpr = 1;
    let shadowsEnabled = false;
    let shadowSize = 1024;

    switch (effectiveTier) {
      case 'POTATO':
        dpr = 0.75;
        shadowsEnabled = false;
        shadowSize = 512;
        break;
      case 'LOW':
        dpr = this.isSoftwareGl ? 0.75 : 1.0;
        shadowsEnabled = !this.isSoftwareGl;
        shadowSize = 1024;
        break;
      case 'MEDIUM':
        dpr = Math.min(nativeDpr, 1.35);
        shadowsEnabled = !this.isSoftwareGl;
        shadowSize = 1024;
        break;
      case 'HIGH':
      default:
        dpr = Math.min(nativeDpr, 2.0);
        shadowsEnabled = !this.isSoftwareGl;
        shadowSize = 2048;
        break;
    }

    if (this.isSoftwareGl) {
      dpr = Math.min(nativeDpr, 0.75);
      shadowsEnabled = false;
    }

    this.currentDpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.renderer.shadowMap.autoUpdate = false;
    this.sunLight.castShadow = shadowsEnabled;
    if (shadowsEnabled && this.sunLight.shadow.mapSize.width !== shadowSize) {
      this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.invalidateShadows();
    this.postProcess.setQualityTier(effectiveTier);
  }

  public updateViewmodelProjection(w: number, h: number): void {
    const aspect = w / Math.max(1, h);
    const s = settingsStore.settings;
    this.viewmodelCamera.aspect = aspect;
    this.viewmodelCamera.near = VIEWMODEL_NEAR_PLANE;
    this.viewmodelCamera.fov = computeViewmodelFov(aspect, s.viewmodelFov);
    // Negative Source-inch translation shift matching cs2go applyViewmodelCamera()
    const unit = 0.0254;
    this.viewmodelCamera.position.set(
      -(s.viewmodelOffsetX || 0) * unit,
      -(s.viewmodelOffsetY || 0) * unit,
      (s.viewmodelOffsetZ || 0) * unit
    );
    this.viewmodelCamera.updateProjectionMatrix();
  }

  public onResize(w: number, h: number): void {
    this.updateViewmodelProjection(w, h);
    this.postProcess.setSize(w, h);
  }

  public setMapVisibility(culler: MapVisibilityCuller | null): void {
    this.mapVisibility = culler;
  }

  public render(renderViewmodel: boolean): void {
    const drawFrame = () => {
      this.postProcess.render(
        this.worldScene,
        this.worldCamera,
        this.viewmodelScene,
        this.viewmodelCamera,
        renderViewmodel
      );
    };
    if (this.mapVisibility && settingsStore.settings.occlusionCulling) {
      this.mapVisibility.render(this.worldCamera.position, true, drawFrame);
    } else {
      drawFrame();
    }
    if (this.buyPreview.active) {
      this.renderer.getSize(_renderSizeScratch);
      this.buyPreview.render(this.renderer, _renderSizeScratch.x, _renderSizeScratch.y);
    }
    if (this.onAfterRenderOverlay) {
      this.renderer.getSize(_renderSizeScratch);
      this.onAfterRenderOverlay(this.renderer, _renderSizeScratch.x, _renderSizeScratch.y);
    }
  }

  private setBombsiteStencilsVisible(visible: boolean): void {
    for (let i = 0; i < this.worldScene.children.length; i++) {
      const child = this.worldScene.children[i];
      if (!child.userData?.isMapRoot) continue;
      for (let j = 0; j < child.children.length; j++) {
        const sub = child.children[j];
        if (sub.userData?.isBombsiteStencil && sub.visible !== visible) {
          sub.visible = visible;
        }
      }
    }
  }

  public prepareLobbyWorldFrame(nowMs: number, bots: ReadonlyArray<{ mesh: THREE.Object3D }>): void {
    const cam = this.activeLobbyCamera;
    if (Math.abs(this.worldCamera.fov - cam.fov) > 0.01) {
      this.worldCamera.fov = cam.fov;
      this.worldCamera.updateProjectionMatrix();
    }
    const t = nowMs * 0.00018;
    this.worldCamera.position.set(
      cam.position.x + Math.sin(t) * 0.22,
      cam.position.y + Math.sin(t * 0.7) * 0.03,
      cam.position.z + Math.cos(t * 0.85) * 0.18
    );
    this.worldCamera.lookAt(
      cam.target.x,
      cam.target.y,
      cam.target.z
    );
    this.worldCamera.updateMatrixWorld(true);

    this.playerFeetShadow.visible = false;
    this.firstPersonBody.root.visible = false;
    for (let i = 0; i < bots.length; i++) {
      if (bots[i].mesh.visible) bots[i].mesh.visible = false;
    }
    this.setBombsiteStencilsVisible(false);
  }

  public updateFirstPersonBody(pose: FirstPersonBodyPose): void {
    this.firstPersonBody.update(pose);
  }

  public restoreMatchWorldVisuals(bots: ReadonlyArray<{ mesh: THREE.Object3D }>, gameplayFov: number): void {
    this.playerFeetShadow.visible = true;
    if (Math.abs(this.worldCamera.fov - gameplayFov) > 0.01) {
      this.worldCamera.fov = gameplayFov;
      this.worldCamera.updateProjectionMatrix();
    }
    for (let i = 0; i < bots.length; i++) {
      bots[i].mesh.visible = true;
    }
    this.setBombsiteStencilsVisible(true);
  }

  private collisionDebugGroup: THREE.Group | null = null;
  public collisionDebugVisible = false;

  /**
   * Visual Collision Debugger Overlay:
   * Highlights all map object/wall/door AABB collision boundaries in red wireframe
   * (with translucent crimson fill on door/wood colliders) to inspect and verify clipping.
   */
  public setCollisionDebugVisible(
    visible: boolean,
    blocks: ReadonlyArray<{
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      minZ: number;
      maxZ: number;
      material?: string;
    }> = []
  ): boolean {
    this.collisionDebugVisible = visible;
    if (this.collisionDebugGroup) {
      this.worldScene.remove(this.collisionDebugGroup);
      this.collisionDebugGroup.traverse((obj) => {
        if (obj instanceof THREE.LineSegments || obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      this.collisionDebugGroup = null;
    }

    if (!visible || blocks.length === 0) {
      return false;
    }

    const group = new THREE.Group();
    group.name = 'collision_debug_overlay_red';
    group.userData.isCollisionDebugOverlay = true;

    const linePositions: number[] = [];
    const doorLinePositions: number[] = [];
    const doorFillMat = new THREE.MeshBasicMaterial({
      color: 0xff1e1e,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const pushBoxEdges = (
      out: number[],
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      z0: number,
      z1: number
    ) => {
      // Bottom 4 edges
      out.push(x0, y0, z0, x1, y0, z0, x1, y0, z0, x1, y0, z1, x1, y0, z1, x0, y0, z1, x0, y0, z1, x0, y0, z0);
      // Top 4 edges
      out.push(x0, y1, z0, x1, y1, z0, x1, y1, z0, x1, y1, z1, x1, y1, z1, x0, y1, z1, x0, y1, z1, x0, y1, z0);
      // Vertical 4 pillars
      out.push(x0, y0, z0, x0, y1, z0, x1, y0, z0, x1, y1, z0, x1, y0, z1, x1, y1, z1, x0, y0, z1, x0, y1, z1);
    };

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const sx = b.maxX - b.minX;
      const sy = b.maxY - b.minY;
      const sz = b.maxZ - b.minZ;
      if (sx <= 0.01 || sy <= 0.01 || sz <= 0.01) continue;

      const isWoodOrDoor = b.material === 'WOOD_THIN' || b.material === 'WOOD_THICK';
      if (isWoodOrDoor) {
        pushBoxEdges(doorLinePositions, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ);
        const boxGeo = new THREE.BoxGeometry(sx, sy, sz);
        const mesh = new THREE.Mesh(boxGeo, doorFillMat.clone());
        mesh.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
        mesh.renderOrder = 998;
        group.add(mesh);
      } else {
        pushBoxEdges(linePositions, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ);
      }
    }

    doorFillMat.dispose();

    if (linePositions.length > 0) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xff2a2a,
        transparent: true,
        opacity: 0.72,
        depthTest: true,
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.renderOrder = 999;
      group.add(lines);
    }

    if (doorLinePositions.length > 0) {
      const doorGeo = new THREE.BufferGeometry();
      doorGeo.setAttribute('position', new THREE.Float32BufferAttribute(doorLinePositions, 3));
      const doorMat = new THREE.LineBasicMaterial({
        color: 0xff0000,
        transparent: false,
        depthTest: false,
      });
      const doorLines = new THREE.LineSegments(doorGeo, doorMat);
      doorLines.renderOrder = 1000;
      group.add(doorLines);
    }

    this.collisionDebugGroup = group;
    this.worldScene.add(group);
    return true;
  }

  public toggleCollisionDebug(
    blocks: ReadonlyArray<{
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      minZ: number;
      maxZ: number;
      material?: string;
    }> = []
  ): boolean {
    return this.setCollisionDebugVisible(!this.collisionDebugVisible, blocks);
  }

  public renderLobbyShowcase(frameDelta: number, faction: 'Vanguard' | 'Syndicate'): void {
    this.buyPreview.setMode('lobby');
    this.buyPreview.setActive(true);
    this.buyPreview.update(frameDelta, faction, this.buyPreview.getLobbyWeaponId());
    this.renderer.clear();
    this.renderer.render(this.worldScene, this.worldCamera);
    this.renderer.getSize(_renderSizeScratch);
    this.buyPreview.render(this.renderer, _renderSizeScratch.x, _renderSizeScratch.y);
  }

  public setFpsLimit(limit: FpsLimit): void {
    this.fpsLimit = limit;
    this.lastPacedFrameMs = typeof performance !== 'undefined' ? performance.now() : 0;
  }

  private ensureMessageChannel(): MessageChannel | null {
    if (this.msgChannel) return this.msgChannel;
    if (typeof MessageChannel === 'undefined') return null;
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      const cb = this.pendingFrameCb;
      this.pendingFrameCb = null;
      if (cb) cb(performance.now());
    };
    this.msgChannel = ch;
    return ch;
  }

  private readonly boundPacedTick = (): void => {
    const cb = this.pacingTargetCb;
    if (!cb) return;
    if (typeof document !== 'undefined' && document.hidden) {
      requestAnimationFrame(cb);
      return;
    }
    if (this.fpsLimit === 'VSYNC') {
      requestAnimationFrame(cb);
      return;
    }
    if (this.fpsLimit === 'UNLIMITED') {
      const ch = this.ensureMessageChannel();
      if (ch) {
        this.pendingFrameCb = cb;
        ch.port2.postMessage(null);
        return;
      }
      requestAnimationFrame(cb);
      return;
    }
    const targetMs = this.fpsLimit === '120' ? 1000 / 120 : 1000 / 240;
    const now = performance.now();
    const remaining = targetMs - (now - this.lastPacedFrameMs);
    if (remaining <= 0) {
      this.lastPacedFrameMs = now;
      const ch = this.ensureMessageChannel();
      if (ch) {
        this.pendingFrameCb = cb;
        ch.port2.postMessage(null);
        return;
      }
      requestAnimationFrame(cb);
      return;
    }
    if (remaining > 4.5) {
      this.pacingTimerId = window.setTimeout(this.boundPacedTick, Math.max(1, Math.floor(remaining - 4)));
      return;
    }
    const ch = this.ensureMessageChannel();
    if (ch) {
      this.pendingFrameCb = this.boundPacedTick;
      ch.port2.postMessage(null);
      return;
    }
    requestAnimationFrame(cb);
  };

  public scheduleNextFrame(cb: (now: number) => void, isLobbyIdle = false): void {
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        let polls = 0;
        const poll = () => {
          polls += 1;
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED && polls < 24) {
            window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            window.setTimeout(() => cb(performance.now()), 50);
          }
        };
        window.setTimeout(poll, 8);
      } else {
        window.setTimeout(() => cb(performance.now()), 50);
      }
      return;
    }

    if (isLobbyIdle || this.fpsLimit === 'VSYNC' || (typeof document !== 'undefined' && document.hidden)) {
      requestAnimationFrame(cb);
      return;
    }

    if (this.fpsLimit === 'UNLIMITED') {
      const ch = this.ensureMessageChannel();
      if (ch) {
        this.pendingFrameCb = cb;
        ch.port2.postMessage(null);
        return;
      }
      requestAnimationFrame(cb);
      return;
    }

    this.pacingTargetCb = cb;
    this.boundPacedTick();
  }

  public prewarmShaders(): boolean {
    if (this.isSoftwareGl || typeof this.renderer?.compile !== 'function') {
      return false;
    }
    try {
      this.worldCamera.updateMatrixWorld();
      this.viewmodelCamera.updateMatrixWorld();
      this.renderer.compile(this.worldScene, this.worldCamera);
      this.renderer.compile(this.viewmodelScene, this.viewmodelCamera);
      return true;
    } catch {
      return false;
    }
  }

  public dispose(): void {
    this.pendingFrameCb = null;
    this.pacingTargetCb = null;
    if (this.pacingTimerId !== null) {
      window.clearTimeout(this.pacingTimerId);
      this.pacingTimerId = null;
    }
    if (this.msgChannel) {
      this.msgChannel.port1.onmessage = null;
      this.msgChannel.port1.close();
      this.msgChannel.port2.close();
      this.msgChannel = null;
    }
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    } else if (this.envMap) {
      this.envMap.dispose();
    }
    if (this.vmEnvRenderTarget) {
      this.vmEnvRenderTarget.dispose();
      this.vmEnvRenderTarget = null;
    }
    this.worldScene.environment = null;
    this.viewmodelScene.environment = null;

    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.horizonMesh.geometry.dispose();
    (this.horizonMesh.material as THREE.Material).dispose();
    this.playerFeetShadow.geometry.dispose();
    (this.playerFeetShadow.material as THREE.Material).dispose();
    this.buyPreview.dispose();
    this.postProcess.dispose();
  }
}
