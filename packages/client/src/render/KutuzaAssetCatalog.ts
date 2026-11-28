export interface KutuzaModelBounds {
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
}

export interface KutuzaModelEntry {
  id: string;
  name: string;
  variantArmature?: string;
  category: 'characters' | 'weapons';
  subcategory: string;
  glbPath: string;
  url: string;
  rawUrl: string;
  localPath: string;
  sizeBytes: number;
  meshes: string[];
  materials: string[];
  bonesCount: number;
  socketBones: string[];
  bounds: KutuzaModelBounds;
}

export interface KutuzaManifest {
  schemaVersion: number;
  description: string;
  glbBranch: string;
  cdnBaseUrl: string;
  rawBaseUrl: string;
  localSyncRoot: string;
  totalBlends: number;
  totalGlbs: number;
  totalSizeMB: number;
  maxGlbMB: number;
  garamWeaponMapping: Record<string, string>;
  models: KutuzaModelEntry[];
}

/**
 * Verified canonical Euler rotations [x, y, z] (radians) aligning Kutuza CS2 GLBs
 * (authored with barrel/facing along +X, arm span along Z) into GARAM's metric spaces:
 * - 3P weapons & operators: forward along +Z, left along +X, up along +Y
 * - 1P viewmodel weapons: barrel along -Z (away from camera), ejection port on +X
 */
export const KUTUZA_WEAPON_3P_ROTATION: [number, number, number] = [0, -Math.PI / 2, 0];
export const KUTUZA_WEAPON_1P_ROTATION: [number, number, number] = [0, Math.PI / 2, 0];
export const KUTUZA_OPERATOR_ROTATION: [number, number, number] = [0, -Math.PI / 2, 0];

/**
 * Additional GARAM weapon-id -> Kutuza model-id mappings beyond `manifest.garamWeaponMapping`.
 */
export const KUTUZA_WEAPON_ID_OVERRIDES: Record<string, string> = {
  'leone-m3': 'nova',
  he: 'grenade',
  flash: 'flash',
  smoke: 'smoke',
  molotov: 'molotov',
};

/**
 * Optional targetLength overrides for Kutuza weapons whose bounding box includes
 * paired geometry (e.g., Dual Berettas spaced 0.55m across Z) or upright grenades.
 */
export const KUTUZA_VIEWMODEL_TARGET_LENGTH: Record<string, number> = {
  'dual-elites': 0.52,
  'smoke-grenade': 0.14,
  flashbang: 0.15,
  'he-grenade': 0.135,
  molotov: 0.28,
  'pulse-core': 0.26,
};

export const KUTUZA_WORLD_TARGET_LENGTH: Record<string, number> = {
  'dual-elites': 0.50,
  'smoke-grenade': 0.14,
  flashbang: 0.15,
  'he-grenade': 0.135,
  molotov: 0.28,
  'pulse-core': 0.28,
};

/**
 * Curated iconic CS2 operator variants per faction (all verified in kutuza-manifest.json).
 */
export const KUTUZA_OPERATOR_POOLS: Record<'Vanguard' | 'Syndicate', readonly string[]> = {
  Vanguard: [
    'ct_sas_ctm_sas',
    'ct_fbi_ctm_fbi',
    'ct_swat_ctm_swat_variante',
    'ct_st6_ctm_st6_variante',
    'ct_gendarmerie_ctm_gendarmerie_varianta',
    'ct_fbi_ctm_fbi_varianta',
    'ct_sas_ctm_sas_variantf',
    'ct_swat_ctm_swat_variantf',
  ],
  Syndicate: [
    't_phoenix_tm_phoenix',
    't_leet_tm_leet_varianta',
    't_balkan_tm_balkan_variantf',
    't_professional_tm_professional_varf',
    't_jungleraider_tm_jungle_raider_varianta',
    't_phoenix_tm_phoenix_varianta',
    't_leet_tm_leet_variantb',
    't_balkan_tm_balkan_variantg',
  ],
};

/**
 * FNV-1a deterministic 32-bit hash so every operator name consistently receives
 * a distinct CS2 Kutuza operator model across rounds without flicker.
 */
function hashStringFNV1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function pickKutuzaOperatorId(
  team: 'Vanguard' | 'Syndicate',
  seedName?: string,
  preferredId?: string
): string {
  const pool = KUTUZA_OPERATOR_POOLS[team];
  if (preferredId) return preferredId;
  if (!seedName || seedName.trim().length === 0) {
    return pool[0];
  }
  const idx = hashStringFNV1a(seedName.trim()) % pool.length;
  return pool[idx];
}

/**
 * Returns candidate CORS-enabled URLs for a Kutuza model entry in optimal reliability order:
 * 1. `rawUrl` (`raw.githubusercontent.com/.../assets-glb/...`) — Fastly CDN, CORS *, no 50MB branch cap
 * 2. `url` (`cdn.jsdelivr.net/gh/...`) — secondary fallback CDN
 */
export function getKutuzaUrls(entry: Pick<KutuzaModelEntry, 'rawUrl' | 'url'>): string[] {
  const out: string[] = [];
  if (entry.rawUrl) out.push(entry.rawUrl);
  if (entry.url && entry.url !== entry.rawUrl) out.push(entry.url);
  return out;
}

export function resolveKutuzaModelById(
  manifest: KutuzaManifest | null,
  modelId: string
): KutuzaModelEntry | null {
  if (!manifest) return null;
  for (let i = 0; i < manifest.models.length; i++) {
    if (manifest.models[i].id === modelId) {
      return manifest.models[i];
    }
  }
  return null;
}

export function resolveKutuzaWeaponModelId(
  manifest: KutuzaManifest | null,
  garamWeaponId: string
): string | null {
  if (manifest?.garamWeaponMapping?.[garamWeaponId]) {
    return manifest.garamWeaponMapping[garamWeaponId];
  }
  if (KUTUZA_WEAPON_ID_OVERRIDES[garamWeaponId]) {
    return KUTUZA_WEAPON_ID_OVERRIDES[garamWeaponId];
  }
  return null;
}

export function resolveKutuzaWeaponEntry(
  manifest: KutuzaManifest | null,
  garamWeaponId: string
): KutuzaModelEntry | null {
  if (!manifest) return null;
  const modelId = resolveKutuzaWeaponModelId(manifest, garamWeaponId);
  if (!modelId) return null;
  return resolveKutuzaModelById(manifest, modelId);
}

class KutuzaAssetCatalogService {
  private manifest: KutuzaManifest | null = null;
  private manifestById: Map<string, KutuzaModelEntry> = new Map();
  private loadPromise: Promise<KutuzaManifest | null> | null = null;

  public async getManifest(): Promise<KutuzaManifest | null> {
    if (this.manifest) return this.manifest;
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        try {
          if (typeof fetch !== 'function') return null;
          const res = await fetch('/models/kutuza-manifest.json');
          if (!res.ok) return null;
          const data = (await res.json()) as KutuzaManifest;
          if (!data || !Array.isArray(data.models)) return null;
          this.manifest = data;
          this.manifestById.clear();
          for (const entry of data.models) {
            this.manifestById.set(entry.id, entry);
          }
          return data;
        } catch {
          return null;
        }
      })();
    }
    return this.loadPromise;
  }

  public async getModelEntry(modelId: string): Promise<KutuzaModelEntry | null> {
    const manifest = await this.getManifest();
    if (!manifest) return null;
    return this.manifestById.get(modelId) ?? null;
  }

  public async getWeaponEntry(garamWeaponId: string): Promise<KutuzaModelEntry | null> {
    const manifest = await this.getManifest();
    if (!manifest) return null;
    const modelId = resolveKutuzaWeaponModelId(manifest, garamWeaponId);
    if (!modelId) return null;
    return this.manifestById.get(modelId) ?? null;
  }

  public async getOperatorEntry(
    team: 'Vanguard' | 'Syndicate',
    seedName?: string,
    preferredId?: string
  ): Promise<KutuzaModelEntry | null> {
    const id = pickKutuzaOperatorId(team, seedName, preferredId);
    return this.getModelEntry(id);
  }
}

export const kutuzaCatalog = new KutuzaAssetCatalogService();
