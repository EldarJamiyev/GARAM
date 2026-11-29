import * as THREE from 'three';

export type ArmMaterialRole = 'skin' | 'glove' | 'other';

/**
 * Resolves the semantic role of a first-person arm/glove material.
 * Explicit `userData.armMaterialRole` takes precedence over heuristic name matching
 * because `cs2_fps_arms.glb` labels its bare forearm skin `modelsweaponsv_modelsarmsv`
 * and its fingerless tactical glove shell `modelsweaponsv_modelsarmst`.
 */
export function classifyCS2ArmMaterialRole(
  matName: string,
  userData?: Record<string, unknown>
): ArmMaterialRole {
  const explicit = userData?.armMaterialRole;
  if (explicit === 'skin' || explicit === 'glove' || explicit === 'other') {
    return explicit;
  }
  const lower = (matName || '').toLowerCase();
  if (lower.includes('armst') || lower.includes('skin') || lower.includes('tattoo')) {
    return 'skin';
  }
  if (lower.includes('armsv') || lower.includes('glove')) {
    return 'glove';
  }
  return 'other';
}

function getImageDimensions(img: unknown): { width: number; height: number } | null {
  if (!img || typeof img !== 'object') return null;
  const candidate = img as { width?: number; height?: number };
  if (
    typeof candidate.width === 'number' &&
    typeof candidate.height === 'number' &&
    candidate.width > 0 &&
    candidate.height > 0
  ) {
    return { width: candidate.width, height: candidate.height };
  }
  return null;
}

function drawTattooSleeveArtwork(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.translate(x + w * 0.5, y + h * 0.5);
  ctx.globalCompositeOperation = 'multiply';

  // Soft ink shading aura behind forearm tattoo
  const aura = ctx.createRadialGradient(0, 0, w * 0.08, 0, 0, w * 0.55);
  aura.addColorStop(0, 'rgba(38, 34, 34, 0.55)');
  aura.addColorStop(0.7, 'rgba(55, 50, 48, 0.25)');
  aura.addColorStop(1, 'rgba(80, 72, 68, 0.0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.48, h * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stylized dark-ink filigree & masked skull/portrait band matching right forearm tattoo tone
  ctx.strokeStyle = 'rgba(28, 26, 28, 0.84)';
  ctx.fillStyle = 'rgba(32, 30, 32, 0.72)';
  ctx.lineWidth = Math.max(1.5, w * 0.018);

  // Outer geometric diamond crest
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.36);
  ctx.lineTo(w * 0.28, -h * 0.08);
  ctx.lineTo(w * 0.22, h * 0.32);
  ctx.lineTo(0, h * 0.42);
  ctx.lineTo(-w * 0.22, h * 0.32);
  ctx.lineTo(-w * 0.28, -h * 0.08);
  ctx.closePath();
  ctx.stroke();

  // Inner hooded visage silhouette
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.05, w * 0.17, h * 0.22, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Bandana mask hatch lines
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, h * 0.02);
  ctx.quadraticCurveTo(0, h * 0.18, w * 0.16, h * 0.02);
  ctx.lineTo(w * 0.12, h * 0.24);
  ctx.quadraticCurveTo(0, h * 0.31, -w * 0.12, h * 0.24);
  ctx.closePath();
  ctx.fill();

  // Shading feathers/leaves flanking wrist tattoo
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const py = -h * 0.22 + i * h * 0.14;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.16, py);
      ctx.quadraticCurveTo(side * w * 0.38, py - h * 0.04, side * w * 0.32, py + h * 0.09);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function createSkinTattooTexture(
  baseImage: CanvasImageSource | null,
  maxAnisotropy: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const dims = getImageDimensions(baseImage);
  const width = dims?.width ?? 512;
  const height = dims?.height ?? 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (baseImage) {
    ctx.drawImage(baseImage, 0, 0, width, height);
  } else {
    ctx.fillStyle = '#bd8467';
    ctx.fillRect(0, 0, width, height);
  }

  // Warm sun-lit skin undertone correction (prevents cold ashy grey look in shaded map zones)
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = 'rgba(222, 138, 102, 0.42)';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // Subtle crimson/warm subsurface lift on knuckles & palms while keeping ink crisp
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(246, 224, 212, 0.96)';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // Complement the existing right-forearm tattoo with dark-ink sleeve art on the opposite forearm UV band
  drawTattooSleeveArtwork(ctx, width * 0.05, height * 0.40, width * 0.40, height * 0.34);

  // Subtle contrast boost over the original tattoo zone (x ~ 0.48..0.88, y ~ 0.36..0.67)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const inkShade = ctx.createRadialGradient(
    width * 0.67,
    height * 0.51,
    width * 0.04,
    width * 0.67,
    height * 0.51,
    width * 0.24
  );
  inkShade.addColorStop(0, 'rgba(218, 212, 210, 0.92)');
  inkShade.addColorStop(1, 'rgba(255, 255, 255, 1)');
  ctx.fillStyle = inkShade;
  ctx.fillRect(width * 0.44, height * 0.34, width * 0.44, height * 0.36);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createCrimsonCharcoalGloveMaps(
  baseImage: CanvasImageSource | null,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null {
  if (typeof document === 'undefined') return null;
  const dims = getImageDimensions(baseImage);
  const width = dims?.width ?? 1024;
  const height = dims?.height ?? 1024;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d');
  if (!aCtx) return null;

  if (baseImage) {
    aCtx.drawImage(baseImage, 0, 0, width, height);
  } else {
    aCtx.fillStyle = '#3c3e42';
    aCtx.fillRect(0, 0, width, height);
  }

  // Lift base leather creases slightly so tinting preserves crisp high-frequency leather folds
  aCtx.save();
  aCtx.globalCompositeOperation = 'screen';
  aCtx.fillStyle = 'rgba(72, 72, 76, 0.48)';
  aCtx.fillRect(0, 0, width, height);
  aCtx.restore();

  // 1. Matte charcoal-black baseline across entire glove shell (cuff, finger bands, back of hand, thumb back)
  aCtx.save();
  aCtx.globalCompositeOperation = 'multiply';
  aCtx.fillStyle = '#383c44';
  aCtx.fillRect(0, 0, width, height);
  aCtx.restore();

  // 2. Deep tactical crimson-red inner palm leather & thumb-gusset panels ONLY (strictly palmar v=0.42..0.64)
  aCtx.save();
  aCtx.globalCompositeOperation = 'screen';
  aCtx.fillStyle = 'rgba(74, 12, 16, 0.54)';
  // Inner palm leather panel (strictly underside palm, zero bleed onto top dorsal shell)
  aCtx.fillRect(width * 0.58, height * 0.42, width * 0.34, height * 0.22);
  // Inner thumb gusset pad
  aCtx.fillRect(width * 0.25, 0, width * 0.17, height * 0.105);
  aCtx.restore();

  aCtx.save();
  aCtx.globalCompositeOperation = 'color';
  aCtx.fillStyle = 'rgba(132, 20, 28, 0.90)';
  aCtx.fillRect(width * 0.58, height * 0.42, width * 0.34, height * 0.22);
  aCtx.fillRect(width * 0.25, 0, width * 0.17, height * 0.105);
  aCtx.restore();

  // Lock wrist cuff rims & dorsal edge borders cleanly to dark charcoal (eliminates white bottom lip & red dorsal bleed)
  aCtx.save();
  aCtx.globalCompositeOperation = 'multiply';
  aCtx.fillStyle = '#282b32';
  aCtx.fillRect(0, height * 0.84, width, height * 0.16);
  aCtx.fillRect(width * 0.52, height * 0.65, width * 0.48, height * 0.20);
  aCtx.restore();

  // 3. Molded carbon-charcoal hard knuckle shell (x: 0.02..0.52, y: 0.45..0.63)
  aCtx.save();
  const knuckleGrad = aCtx.createLinearGradient(0, height * 0.45, 0, height * 0.63);
  knuckleGrad.addColorStop(0, 'rgba(22, 24, 29, 0.80)');
  knuckleGrad.addColorStop(0.5, 'rgba(38, 42, 49, 0.56)');
  knuckleGrad.addColorStop(1, 'rgba(18, 20, 24, 0.84)');
  aCtx.fillStyle = knuckleGrad;
  aCtx.fillRect(width * 0.02, height * 0.45, width * 0.50, height * 0.18);

  // Subtle woven carbon micro-grid across knuckle armor
  aCtx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  aCtx.lineWidth = 1;
  const step = Math.max(4, Math.round(width / 128));
  for (let gx = width * 0.02; gx < width * 0.52; gx += step * 2) {
    aCtx.beginPath();
    aCtx.moveTo(gx, height * 0.45);
    aCtx.lineTo(gx, height * 0.63);
    aCtx.stroke();
  }
  for (let gy = height * 0.45; gy < height * 0.63; gy += step * 2) {
    aCtx.beginPath();
    aCtx.moveTo(width * 0.02, gy);
    aCtx.lineTo(width * 0.52, gy);
    aCtx.stroke();
  }
  aCtx.restore();

  // 4. Crisp crimson-red contrast seam stitching across charcoal back cuff, knuckles & palm border
  aCtx.save();
  aCtx.strokeStyle = 'rgba(205, 42, 54, 0.86)';
  aCtx.lineWidth = Math.max(1.5, width * 0.0028);
  aCtx.setLineDash([Math.max(4, width * 0.006), Math.max(3, width * 0.005)]);
  for (const seamY of [0.445, 0.518, 0.628, 0.875]) {
    aCtx.beginPath();
    aCtx.moveTo(width * 0.02, height * seamY);
    aCtx.lineTo(width * 0.94, height * seamY);
    aCtx.stroke();
  }
  aCtx.beginPath();
  aCtx.moveTo(width * 0.542, height * 0.52);
  aCtx.lineTo(width * 0.542, height * 0.88);
  aCtx.stroke();
  aCtx.restore();

  // 5. Roughness & Bump detail canvas (knuckle armor smoother satin; leather/suede matte)
  const detailCanvas = document.createElement('canvas');
  detailCanvas.width = width;
  detailCanvas.height = height;
  const dCtx = detailCanvas.getContext('2d');
  if (!dCtx) return null;

  dCtx.fillStyle = '#b4b4b4'; // ~0.70 roughness baseline for tactical leather
  dCtx.fillRect(0, 0, width, height);
  if (baseImage) {
    dCtx.save();
    dCtx.globalAlpha = 0.45;
    dCtx.drawImage(baseImage, 0, 0, width, height);
    dCtx.restore();
  }
  // Carbon knuckle plates = lower roughness (~0.36) for crisp key-light rim highlights
  dCtx.fillStyle = '#5c5c5c';
  dCtx.fillRect(width * 0.02, height * 0.46, width * 0.495, height * 0.17);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = Math.max(1, maxAnisotropy);
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(detailCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.flipY = false;
  roughnessMap.anisotropy = Math.max(1, maxAnisotropy);
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(detailCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.flipY = false;
  bumpMap.anisotropy = Math.max(1, maxAnisotropy);
  bumpMap.needsUpdate = true;

  return { map, roughnessMap, bumpMap };
}

/**
 * Remasters `cs2_fps_arms.glb` materials with warm tattooed forearm skin and
 * crimson/charcoal carbon-knuckle tactical gloves matching Source 2 fidelity.
 * Returns any newly allocated textures so callers can dispose them cleanly.
 */
export function remasterCS2ArmsMaterials(
  armsModel: THREE.Object3D,
  maxAnisotropy = 4
): THREE.Texture[] {
  const createdTextures: THREE.Texture[] = [];

  armsModel.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const m of mats) {
      if (!m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      const std = m as THREE.MeshStandardMaterial;
      const matName = (std.name || '').toLowerCase();

      // In cs2_fps_arms.glb: `armsv` is bare tattooed forearm/fingers; `armst` is fingerless glove shell.
      if (matName.includes('armsv') && !matName.includes('armst')) {
        std.userData.armMaterialRole = 'skin';
        std.color.setHex(0xffffff);
        std.roughness = 0.72;
        std.metalness = 0.0;
        std.envMapIntensity = 0.48;
        std.side = THREE.FrontSide;
        const baseImg = (std.map?.image as CanvasImageSource | undefined) ?? null;
        const skinTex = createSkinTattooTexture(baseImg, maxAnisotropy);
        if (skinTex) {
          std.map?.dispose();
          std.map = skinTex;
          createdTextures.push(skinTex);
        }
        std.needsUpdate = true;
      } else if (matName.includes('armst')) {
        std.userData.armMaterialRole = 'glove';
        std.color.setHex(0xffffff);
        std.roughness = 0.64;
        std.metalness = 0.10;
        std.envMapIntensity = 0.85;
        // DoubleSide seals the inner wrist cuff lip so no hollow crescent gap appears around the forearm
        std.side = THREE.DoubleSide;
        const baseImg = (std.map?.image as CanvasImageSource | undefined) ?? null;
        const maps = createCrimsonCharcoalGloveMaps(baseImg, maxAnisotropy);
        if (maps) {
          std.map?.dispose();
          std.roughnessMap?.dispose();
          std.bumpMap?.dispose();
          std.map = maps.map;
          std.roughnessMap = maps.roughnessMap;
          std.bumpMap = maps.bumpMap;
          std.bumpScale = 0.008;
          createdTextures.push(maps.map, maps.roughnessMap, maps.bumpMap);
        }
        std.needsUpdate = true;
      }
    }
  });

  return createdTextures;
}

function createBrightMetallicDetailMap(baseImage: CanvasImageSource | null): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || !baseImage) return null;
  const dims = getImageDimensions(baseImage);
  const width = dims?.width ?? 512;
  const height = dims?.height ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(baseImage, 0, 0, width, height);
  // Lift dark baked steel base (~55/255) up to bright neutral grayscale (~205..255)
  // so vertexColors control hue cleanly without crushing anodized crimson red into black.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = 'rgba(168, 168, 168, 0.92)';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(92, 92, 92, 0.65)';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Splits `karambit.glb` single-mesh vertex colors cleanly into a matte dark charcoal
 * ergonomic grip/ring (bottom 50% of Y extent) and rich anodized Crimson-Red talon blade
 * (upper curved blade), while normalizing the embedded detail map so crimson stays luminous.
 */
export function remasterCrimsonKarambitMesh(model: THREE.Object3D): THREE.Texture[] {
  const createdTextures: THREE.Texture[] = [];

  model.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const geom = mesh.geometry as THREE.BufferGeometry | undefined;
    const pos = geom?.attributes?.position;
    if (!geom || !pos || pos.count === 0) return;

    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanY = Math.max(1e-5, maxY - minY);

    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - minY) / spanY;
      if (t >= 0.55) {
        // Deep anodized crimson-red blade with subtle metallic highlight along tip
        const bladeBoost = Math.min(1, (t - 0.55) / 0.45);
        colors[i * 3] = 0.80 + bladeBoost * 0.16;
        colors[i * 3 + 1] = 0.015 + bladeBoost * 0.025;
        colors[i * 3 + 2] = 0.025 + bladeBoost * 0.025;
      } else if (t >= 0.50) {
        // Bolster transition
        colors[i * 3] = 0.24;
        colors[i * 3 + 1] = 0.06;
        colors[i * 3 + 2] = 0.07;
      } else {
        // Matte tactical charcoal polymer handle scales & finger retention ring
        colors[i * 3] = 0.16;
        colors[i * 3 + 1] = 0.18;
        colors[i * 3 + 2] = 0.21;
      }
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      const std = m as THREE.MeshStandardMaterial;
      const baseImg = (std.map?.image as CanvasImageSource | undefined) ?? null;
      const detailTex = createBrightMetallicDetailMap(baseImg);
      if (detailTex) {
        std.map?.dispose();
        std.map = detailTex;
        createdTextures.push(detailTex);
      }
      std.vertexColors = true;
      std.color.setHex(0xffffff);
      std.metalness = 0.72;
      std.roughness = 0.25;
      std.envMapIntensity = 1.45;
      std.emissive.setHex(0x160102);
      std.needsUpdate = true;
    }
  });

  return createdTextures;
}
