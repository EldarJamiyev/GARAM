import * as THREE from 'three';
import { fetchCs2goAsset, resolveCs2goUrl } from './CS2GoAssetCatalog.js';

export interface SkinCatalogEntry {
  id: string;
  weapon: number;
  paint: number;
  name: string;
  rarity: string;
  body: 'hd' | 'legacy';
  image?: string;
}

export interface SkinSelection {
  id: string;
  wear: number;
  seed: number;
}

export interface BakedSkinResult {
  key: string;
  id: string;
  name: string;
  rarity: string;
  condition: WearConditionLabel;
  wear: number;
  seed: number;
  backend: 'webgpu' | 'webgl2-procedural';
  accentHex: string;
  roughnessScalar: number;
  metalnessScalar: number;
  albedoMap: THREE.Texture | null;
  dispose: () => void;
}

export type WearConditionLabel =
  | 'Factory New'
  | 'Minimal Wear'
  | 'Field-Tested'
  | 'Well-Worn'
  | 'Battle-Scarred';

export const SKIN_RARITY_COLORS: Readonly<Record<string, string>> = {
  'Consumer Grade': '#b0c3d9',
  'Industrial Grade': '#5e98d9',
  'Mil-Spec Grade': '#4b69ff',
  Restricted: '#8847ff',
  Classified: '#d32ce6',
  Covert: '#eb4b4b',
  Contraband: '#e4ae39',
  Extraordinary: '#e4ae39',
};

const RARITY_PALETTES: Readonly<Record<string, [string, string, string]>> = {
  'Consumer Grade': ['#64748b', '#94a3b8', '#475569'],
  'Industrial Grade': ['#334155', '#5e98d9', '#1e293b'],
  'Mil-Spec Grade': ['#1d4ed8', '#3b82f6', '#0f172a'],
  Restricted: ['#6d28d9', '#a855f7', '#1e1b4b'],
  Classified: ['#be185d', '#e879f9', '#3b0764'],
  Covert: ['#b91c1c', '#f59e0b', '#1c1917'],
  Contraband: ['#b45309', '#fbbf24', '#18181b'],
};

const BUILTIN_SKIN_PRESETS: SkinCatalogEntry[] = [
  { id: '30_1462', weapon: 15, paint: 1462, name: 'Sultan', rarity: 'Mil-Spec Grade', body: 'hd' },
  { id: '36_1455', weapon: 13, paint: 1455, name: 'Lotus Imprint', rarity: 'Restricted', body: 'hd' },
  { id: '17_1454', weapon: 26, paint: 1454, name: 'Arabesque Mosaic', rarity: 'Classified', body: 'hd' },
  { id: 'garam_crimson_asiimov', weapon: 7, paint: 279, name: 'Sovereign Crimson', rarity: 'Covert', body: 'hd' },
  { id: 'garam_hyper_howl', weapon: 16, paint: 309, name: 'Solar Contraband', rarity: 'Contraband', body: 'hd' },
];

export function wearConditionLabel(wear: number): WearConditionLabel {
  const w = Math.max(0, Math.min(1, Number.isFinite(wear) ? wear : 0.01));
  if (w < 0.07) return 'Factory New';
  if (w < 0.15) return 'Minimal Wear';
  if (w < 0.38) return 'Field-Tested';
  if (w < 0.45) return 'Well-Worn';
  return 'Battle-Scarred';
}

export function sanitizeSkinSelection(raw?: Partial<SkinSelection> | null): SkinSelection {
  return {
    id: typeof raw?.id === 'string' ? raw.id : '',
    wear: Number.isFinite(raw?.wear) ? Math.max(0, Math.min(1, raw!.wear!)) : 0.01,
    seed: Number.isFinite(raw?.seed) ? Math.max(0, Math.min(1000, Math.round(raw!.seed!))) : 1,
  };
}

/**
 * CS2 shuffled Park-Miller PRNG stream (ported from cs2go skin-paint.ts).
 * Deterministic across WebGPU and WebGL2 fallbacks for a given finish seed.
 */
export function parkMillerStream(seed: number): () => number {
  let state = Math.max(1, Math.abs(Math.trunc(seed)));
  const table: number[] = [];
  const next = (): number => {
    state = (state * 16807) % 2147483647;
    return state;
  };
  for (let i = 39; i >= 0; i--) {
    const val = next();
    if (i < 32) table[i] = val;
  }
  let previous = table[0];
  return () => {
    const index = Math.floor(previous / 67108864);
    previous = table[index];
    table[index] = next();
    return previous / 2147483647;
  };
}

interface OriginalMaterialMaps {
  map: THREE.Texture | null;
  roughness: number;
  metalness: number;
  color: THREE.Color;
}

const originalMaterialCache = new WeakMap<THREE.MeshStandardMaterial, OriginalMaterialMaps>();

export class SkinBaker {
  private static instance: SkinBaker | null = null;
  private catalogPromise: Promise<SkinCatalogEntry[]> | null = null;
  private catalogItems: SkinCatalogEntry[] = [...BUILTIN_SKIN_PRESETS];
  private wgslCache = new Map<string, string | null>();
  private bakedCache = new Map<string, BakedSkinResult>();
  private webGpuTested = false;
  private webGpuAvailable = false;

  public static getInstance(): SkinBaker {
    if (!SkinBaker.instance) SkinBaker.instance = new SkinBaker();
    return SkinBaker.instance;
  }

  public supportsWebGpu(): boolean {
    return typeof navigator !== 'undefined' && Boolean((navigator as { gpu?: unknown }).gpu);
  }

  private async probeWebGpuDevice(): Promise<boolean> {
    if (this.webGpuTested) return this.webGpuAvailable;
    this.webGpuTested = true;
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<{ requestDevice: () => Promise<unknown> } | null> } }).gpu;
      if (!gpu) return false;
      const adapter = await gpu.requestAdapter();
      if (!adapter) return false;
      const dev = await adapter.requestDevice();
      this.webGpuAvailable = Boolean(dev);
    } catch {
      this.webGpuAvailable = false;
    }
    return this.webGpuAvailable;
  }

  public async loadCatalog(): Promise<SkinCatalogEntry[]> {
    if (this.catalogPromise) return this.catalogPromise;
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return this.catalogItems;
    }
    this.catalogPromise = fetchCs2goAsset('/skins/catalog.json')
      .then(async (r) => {
        if (!r.ok) return this.catalogItems;
        const json = (await r.json()) as SkinCatalogEntry[];
        if (Array.isArray(json) && json.length > 0) {
          this.catalogItems = [...BUILTIN_SKIN_PRESETS, ...json];
        }
        return this.catalogItems;
      })
      .catch(() => this.catalogItems);
    return this.catalogPromise;
  }

  public getLoadedCatalog(): SkinCatalogEntry[] {
    return this.catalogItems;
  }

  public getSkinThumbnailUrl(entry: Pick<SkinCatalogEntry, 'id' | 'image'>): string {
    return entry.image ? resolveCs2goUrl(entry.image) : resolveCs2goUrl(`/skins/thumbs/${entry.id}.webp`);
  }

  public async loadWgslShader(shaderHexId: string): Promise<string | null> {
    if (!/^[0-9a-f]{16}$/i.test(shaderHexId)) return null;
    if (this.wgslCache.has(shaderHexId)) return this.wgslCache.get(shaderHexId) ?? null;
    if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
    try {
      const resp = await fetchCs2goAsset(`/skins/shaders/${shaderHexId}.wgsl`);
      const text = resp.ok ? await resp.text() : null;
      this.wgslCache.set(shaderHexId, text);
      return text;
    } catch {
      this.wgslCache.set(shaderHexId, null);
      return null;
    }
  }

  public async bakeFinish(
    rawSelection: SkinSelection,
    explicitEntry?: SkinCatalogEntry,
    wgslShaderId?: string
  ): Promise<BakedSkinResult> {
    const sel = sanitizeSkinSelection(rawSelection);
    const cacheKey = `${sel.id}|${sel.wear.toFixed(4)}|${sel.seed}`;
    const cached = this.bakedCache.get(cacheKey);
    if (cached) return cached;

    const entry =
      explicitEntry ??
      this.catalogItems.find((c) => c.id === sel.id) ?? {
        id: sel.id || 'custom_finish',
        weapon: 7,
        paint: 0,
        name: sel.id || 'Factory Standard',
        rarity: 'Mil-Spec Grade',
        body: 'hd' as const,
      };

    let backend: BakedSkinResult['backend'] = 'webgl2-procedural';
    if (this.supportsWebGpu()) {
      const hasGpu = await this.probeWebGpuDevice();
      if (wgslShaderId) await this.loadWgslShader(wgslShaderId);
      if (hasGpu) backend = 'webgpu';
    }

    const albedoMap = this.synthesizeFinishTexture(entry, sel.wear, sel.seed);
    const condition = wearConditionLabel(sel.wear);
    const accentHex = SKIN_RARITY_COLORS[entry.rarity] ?? '#3b9eff';

    const baked: BakedSkinResult = {
      key: cacheKey,
      id: entry.id,
      name: entry.name,
      rarity: entry.rarity,
      condition,
      wear: sel.wear,
      seed: sel.seed,
      backend,
      accentHex,
      roughnessScalar: Math.min(0.95, 0.22 + sel.wear * 0.65),
      metalnessScalar: Math.max(0.15, 0.86 - sel.wear * 0.55),
      albedoMap,
      dispose: () => {
        albedoMap?.dispose();
        this.bakedCache.delete(cacheKey);
      },
    };

    if (this.bakedCache.size >= 16) {
      const oldestKey = this.bakedCache.keys().next().value;
      if (oldestKey) {
        this.bakedCache.get(oldestKey)?.dispose();
      }
    }
    this.bakedCache.set(cacheKey, baked);
    return baked;
  }

  private synthesizeFinishTexture(
    entry: SkinCatalogEntry,
    wear: number,
    seed: number
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const rand = parkMillerStream(seed + entry.paint * 17 + entry.weapon * 31);
    const [primary, accent, dark] = RARITY_PALETTES[entry.rarity] ?? ['#2563eb', '#38bdf8', '#0f172a'];

    const grad = ctx.createLinearGradient(0, 0, 512 * (0.5 + rand() * 0.5), 512);
    grad.addColorStop(0, dark);
    grad.addColorStop(0.45, primary);
    grad.addColorStop(0.85, accent);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Pattern-seed-driven tactical striping / geometric shards
    ctx.save();
    for (let i = 0; i < 48; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const w = 18 + rand() * 96;
      const h = 4 + rand() * 22;
      const angle = (rand() - 0.5) * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.14 + rand() * 0.28;
      ctx.fillStyle = i % 3 === 0 ? accent : i % 2 === 0 ? primary : '#f8fafc';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.restore();

    // Gunmetal wear scuffs scaled strictly by wear float [0..1]
    if (wear > 0.02) {
      const scratchCount = Math.floor(wear * 420);
      ctx.save();
      ctx.fillStyle = '#3f3f46';
      ctx.strokeStyle = '#71717a';
      for (let i = 0; i < scratchCount; i++) {
        ctx.globalAlpha = 0.08 + wear * 0.25;
        const sx = rand() * 512;
        const sy = rand() * 512;
        const len = 6 + rand() * (28 * wear);
        ctx.lineWidth = 0.7 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + len, sy + (rand() - 0.5) * 14);
        ctx.stroke();
      }
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  public applyFinishToObject3D(root: THREE.Object3D, finish: BakedSkinResult | null): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        // Never overwrite hand/glove skin materials or holographic optics
        const lowName = (mesh.name + ' ' + mat.name).toLowerCase();
        if (lowName.includes('arm') || lowName.includes('glove') || lowName.includes('lens')) {
          continue;
        }
        if (!originalMaterialCache.has(mat)) {
          originalMaterialCache.set(mat, {
            map: mat.map,
            roughness: mat.roughness,
            metalness: mat.metalness,
            color: mat.color.clone(),
          });
        }
        const orig = originalMaterialCache.get(mat)!;
        if (!finish || !finish.id) {
          mat.map = orig.map;
          mat.roughness = orig.roughness;
          mat.metalness = orig.metalness;
          mat.color.copy(orig.color);
          mat.needsUpdate = true;
        } else {
          if (finish.albedoMap) mat.map = finish.albedoMap;
          mat.roughness = finish.roughnessScalar;
          mat.metalness = finish.metalnessScalar;
          mat.color.setHex(0xffffff);
          mat.needsUpdate = true;
        }
      }
    });
  }
}
