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

export interface KutuzaKnifeSpec {
  id: string;
  label: string;
  targetLength: number;
  /** Associated CS2 audio knife family for custom deploy/inspect/stab sounds */
  audioFamily: 'default' | 'butterfly' | 'bowie' | 'falchion' | 'gypsy' | 'push' | 'stiletto' | 'ursus' | 'widow';
}

export type CaliberClass = 'rifle' | 'pistol_light' | 'pistol_heavy' | 'shotgun' | 'sniper';
export type KutuzaBulletCaliber = CaliberClass;

export interface CaliberBulletModels {
  bulletId: string;
  casingId: string;
  casingLengthM: number;
  bulletLengthM: number;
  brassColor: number;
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
 * Complete GARAM weapon/equipment/utility/prop -> Kutuza GLB model-id mapping covering
 * all 34 firearms, 6 grenades, C4, Defuse Multimeter, Zeus x27, Medi-Shot, StatTrak, and Chicken.
 */
export const KUTUZA_WEAPON_ID_OVERRIDES: Record<string, string> = {
  // Rifles & Snipers & LMGs (13)
  'garam-47': 'ak47',
  'vanguard-m4': 'm4a1-s',
  m4a4: 'm4a4',
  'clarion-famas': 'famas',
  'defender-galil': 'galilar',
  'sovereign-awp': 'awp',
  'schmidt-scout': 'ssg08',
  aug: 'aug',
  sg553: 'sg556',
  scar20: 'scar20',
  g3sg1: 'g3sg1',
  m249: 'm249',
  negev: 'negev',
  // SMGs (7)
  mp9: 'mp9',
  'mp5-navy': 'mp5sd',
  p90: 'p90',
  mac10: 'mac10',
  mp7: 'mp7',
  ump45: 'ump45',
  'pp-bizon': 'bizon',
  // Heavy Shotguns (4)
  'leone-m3': 'nova',
  xm1014: 'xm1014',
  mag7: 'mag7',
  sawedoff: 'sawedoff',
  // Pistols (10)
  'desert-eagle': 'deagle',
  'usp-s': 'usp-s',
  'glock-18': 'glock18',
  'dual-elites': 'dual_berettas',
  p2000: 'p2000',
  p250: 'p250',
  fiveseven: 'fiveseven',
  tec9: 'tec9',
  cz75a: 'cz75a',
  'r8-revolver': 'revolver',
  // Melee default (22 knives selectable via KUTUZA_KNIFE_CATALOG)
  'garam-karambit': 'karambit',
  // Grenades (6)
  'smoke-grenade': 'smoke',
  flashbang: 'flash',
  'he-grenade': 'grenade',
  molotov: 'molotov',
  incendiary: 'incendiary',
  decoy: 'decoy',
  he: 'grenade',
  flash: 'flash',
  smoke: 'smoke',
  // Equipment & Props (6)
  'pulse-core': 'c4_and_defuser_weapon_c4',
  'defuse-kit': 'c4_and_defuser_defuse_multimeter',
  'zeus-x27': 'zeus',
  healthshot: 'healthshot',
  'stattrak-module': 'stattrak_module',
  chicken: 'chicken',
};

/**
 * All 22 CS2 Kutuza Knife GLBs selectable in the Armory customizer and reflected in 1P/3P rigs.
 */
export const KUTUZA_KNIFE_CATALOG: readonly KutuzaKnifeSpec[] = [
  { id: 'karambit', label: 'Karambit', targetLength: 0.22, audioFamily: 'default' },
  { id: 'butterfly', label: 'Butterfly Knife', targetLength: 0.24, audioFamily: 'butterfly' },
  { id: 'm9_bayonet', label: 'M9 Bayonet', targetLength: 0.30, audioFamily: 'default' },
  { id: 'bayonet', label: 'Bayonet', targetLength: 0.30, audioFamily: 'default' },
  { id: 'talon', label: 'Talon Knife', targetLength: 0.23, audioFamily: 'widow' },
  { id: 'skeleton', label: 'Skeleton Knife', targetLength: 0.23, audioFamily: 'default' },
  { id: 'kukri', label: 'Kukri Knife', targetLength: 0.28, audioFamily: 'default' },
  { id: 'stiletto', label: 'Stiletto Knife', targetLength: 0.24, audioFamily: 'stiletto' },
  { id: 'ursus', label: 'Ursus Knife', targetLength: 0.26, audioFamily: 'ursus' },
  { id: 'bowie', label: 'Bowie Knife', targetLength: 0.31, audioFamily: 'bowie' },
  { id: 'falchion', label: 'Falchion Knife', targetLength: 0.25, audioFamily: 'falchion' },
  { id: 'flip', label: 'Flip Knife', targetLength: 0.24, audioFamily: 'default' },
  { id: 'gut', label: 'Gut Knife', targetLength: 0.24, audioFamily: 'default' },
  { id: 'classic', label: 'Classic Knife', targetLength: 0.27, audioFamily: 'default' },
  { id: 'navaja', label: 'Navaja Knife', targetLength: 0.22, audioFamily: 'gypsy' },
  { id: 'nomad', label: 'Nomad Knife', targetLength: 0.26, audioFamily: 'default' },
  { id: 'paracord', label: 'Paracord Knife', targetLength: 0.26, audioFamily: 'default' },
  { id: 'shadow_daggers', label: 'Shadow Daggers', targetLength: 0.24, audioFamily: 'push' },
  { id: 'survival', label: 'Survival Knife', targetLength: 0.27, audioFamily: 'default' },
  { id: 'tactical', label: 'Huntsman Knife', targetLength: 0.29, audioFamily: 'default' },
  { id: 'ct_default', label: 'CT Default Knife', targetLength: 0.25, audioFamily: 'default' },
  { id: 't_default', label: 'T Default Knife', targetLength: 0.25, audioFamily: 'default' },
];

export function getKutuzaKnifeSpec(knifeId: string): KutuzaKnifeSpec {
  return KUTUZA_KNIFE_CATALOG.find((k) => k.id === knifeId) ?? KUTUZA_KNIFE_CATALOG[0];
}

/**
 * All 10 Kutuza Bullet & Shell Casing GLBs mapped to GARAM caliber classes.
 */
export const KUTUZA_BULLET_CALIBER_MODELS: Record<CaliberClass, CaliberBulletModels> = {
  rifle: {
    bulletId: 'ar_bullet_ak47_bullet',
    casingId: 'ar_bullet_ak47_casing',
    casingLengthM: 0.039,
    bulletLengthM: 0.024,
    brassColor: 0xd4af37,
  },
  pistol_light: {
    bulletId: 'pistol_bullet2_glock_bullet',
    casingId: 'pistol_bullet2_glock_casing',
    casingLengthM: 0.019,
    bulletLengthM: 0.014,
    brassColor: 0xd8b84a,
  },
  pistol_heavy: {
    bulletId: 'pistol_bullet_deagle_bullet',
    casingId: 'pistol_bullet_deagle_casing',
    casingLengthM: 0.033,
    bulletLengthM: 0.020,
    brassColor: 0xe2c45a,
  },
  shotgun: {
    bulletId: 'shotgun_bullet_xm1014_bullet',
    casingId: 'shotgun_bullet_xm1014_casing',
    casingLengthM: 0.058,
    bulletLengthM: 0.026,
    brassColor: 0xc22b23,
  },
  sniper: {
    bulletId: 'sniper_bullet_awp_bullet',
    casingId: 'sniper_bullet_awp_casing',
    casingLengthM: 0.068,
    bulletLengthM: 0.036,
    brassColor: 0xcfa434,
  },
};

export function resolveWeaponCaliberClass(weaponId: string): CaliberClass {
  switch (weaponId) {
    case 'leone-m3':
    case 'xm1014':
    case 'mag7':
    case 'sawedoff':
      return 'shotgun';
    case 'sovereign-awp':
    case 'schmidt-scout':
    case 'scar20':
    case 'g3sg1':
      return 'sniper';
    case 'desert-eagle':
    case 'r8-revolver':
      return 'pistol_heavy';
    case 'usp-s':
    case 'glock-18':
    case 'dual-elites':
    case 'p2000':
    case 'p250':
    case 'fiveseven':
    case 'tec9':
    case 'cz75a':
    case 'mp9':
    case 'mp5-navy':
    case 'mac10':
    case 'mp7':
    case 'ump45':
    case 'pp-bizon':
    case 'p90':
      return 'pistol_light';
    default:
      return 'rifle';
  }
}

export const KUTUZA_MISC_MODELS = {
  c4: 'c4_and_defuser_weapon_c4',
  defuseMultimeter: 'c4_and_defuser_defuse_multimeter',
  chicken: 'chicken',
  healthshot: 'healthshot',
  statTrakModule: 'stattrak_module',
  zeus: 'zeus',
} as const;

/**
 * Optional targetLength overrides for Kutuza weapons whose bounding box includes
 * paired geometry (e.g., Dual Berettas spaced 0.55m across Z) or upright grenades/equipment.
 */
export const KUTUZA_VIEWMODEL_TARGET_LENGTH: Record<string, number> = {
  'dual-elites': 0.52,
  'smoke-grenade': 0.14,
  flashbang: 0.15,
  'he-grenade': 0.135,
  molotov: 0.28,
  incendiary: 0.16,
  decoy: 0.15,
  healthshot: 0.18,
  'zeus-x27': 0.22,
  'pulse-core': 0.26,
  'defuse-kit': 0.18,
  p2000: 0.21,
  p250: 0.20,
  fiveseven: 0.22,
  tec9: 0.30,
  cz75a: 0.24,
  'r8-revolver': 0.27,
  mac10: 0.34,
  mp7: 0.44,
  ump45: 0.52,
  'pp-bizon': 0.58,
  mag7: 0.56,
  sawedoff: 0.60,
  m249: 0.86,
  negev: 0.88,
  aug: 0.72,
  sg553: 0.76,
  scar20: 0.84,
  g3sg1: 0.86,
};

export const KUTUZA_WORLD_TARGET_LENGTH: Record<string, number> = {
  'dual-elites': 0.50,
  'smoke-grenade': 0.14,
  flashbang: 0.15,
  'he-grenade': 0.135,
  molotov: 0.28,
  incendiary: 0.16,
  decoy: 0.15,
  healthshot: 0.18,
  'zeus-x27': 0.24,
  'pulse-core': 0.28,
  'defuse-kit': 0.18,
  p2000: 0.22,
  p250: 0.21,
  fiveseven: 0.23,
  tec9: 0.32,
  cz75a: 0.25,
  'r8-revolver': 0.29,
  mac10: 0.36,
  mp7: 0.46,
  ump45: 0.54,
  'pp-bizon': 0.62,
  mag7: 0.58,
  sawedoff: 0.64,
  m249: 0.96,
  negev: 0.98,
  aug: 0.78,
  sg553: 0.84,
  scar20: 0.94,
  g3sg1: 0.96,
};

/**
 * ALL 85 Kutuza CS2 Operator Agent GLBs (36 Vanguard CT + 49 Syndicate T),
 * ordered with iconic default SAS/Phoenix first so index 0 stays classic while every
 * single operator variant is playable, selectable in Armory, and assigned across bots.
 */
export const KUTUZA_OPERATOR_POOLS: Record<'Vanguard' | 'Syndicate', readonly string[]> = {
  Vanguard: [
    'ct_sas_ctm_sas',
    'ct_sas_ctm_sas_variantf',
    'ct_sas_ctm_sas_variantg',
    'ct_fbi_ctm_fbi',
    'ct_fbi_ctm_fbi_varianta',
    'ct_fbi_ctm_fbi_variantb',
    'ct_fbi_ctm_fbi_variantc',
    'ct_fbi_ctm_fbi_variantd',
    'ct_fbi_ctm_fbi_variante',
    'ct_fbi_ctm_fbi_variantf',
    'ct_fbi_ctm_fbi_variantg',
    'ct_fbi_ctm_fbi_varianth',
    'ct_swat_ctm_swat_variante',
    'ct_swat_ctm_swat_variantf',
    'ct_swat_ctm_swat_variantg',
    'ct_swat_ctm_swat_varianth',
    'ct_swat_ctm_swat_varianti',
    'ct_swat_ctm_swat_variantj',
    'ct_swat_ctm_swat_variantk',
    'ct_st6_ctm_st6_variante',
    'ct_st6_ctm_st6_variantg',
    'ct_st6_ctm_st6_varianti',
    'ct_st6_ctm_st6_variantj',
    'ct_st6_ctm_st6_variantk',
    'ct_st6_ctm_st6_variantl',
    'ct_st6_ctm_st6_variantm',
    'ct_st6_ctm_st6_variantn',
    'ct_gendarmerie_ctm_gendarmerie_varianta',
    'ct_gendarmerie_ctm_gendarmerie_variantb',
    'ct_gendarmerie_ctm_gendarmerie_variantc',
    'ct_gendarmerie_ctm_gendarmerie_variantd',
    'ct_gendarmerie_ctm_gendarmerie_variante',
    'ct_diver_ctm_diver_varianta',
    'ct_diver_ctm_diver_variantb',
    'ct_diver_ctm_diver_variantc',
    'ct_heavy',
  ],
  Syndicate: [
    't_phoenix_tm_phoenix',
    't_phoenix_tm_phoenix_varianta',
    't_phoenix_tm_phoenix_variantb',
    't_phoenix_tm_phoenix_variantc',
    't_phoenix_tm_phoenix_variantd',
    't_phoenix_tm_phoenix_variantf',
    't_phoenix_tm_phoenix_variantg',
    't_phoenix_tm_phoenix_varianth',
    't_phoenix_tm_phoenix_varianti',
    't_phoenix_heavy',
    't_leet_tm_leet_varianta',
    't_leet_tm_leet_variantb',
    't_leet_tm_leet_variantc',
    't_leet_tm_leet_variantd',
    't_leet_tm_leet_variante',
    't_leet_tm_leet_variantf',
    't_leet_tm_leet_variantg',
    't_leet_tm_leet_varianth',
    't_leet_tm_leet_varianti',
    't_leet_tm_leet_variantj',
    't_leet_tm_leet_variantk',
    't_balkan_tm_balkan_variantf',
    't_balkan_tm_balkan_variantg',
    't_balkan_tm_balkan_varianth',
    't_balkan_tm_balkan_varianti',
    't_balkan_tm_balkan_variantj',
    't_balkan_tm_balkan_variantk',
    't_balkan_tm_balkan_variantl',
    't_professional_tm_professional_varf',
    't_professional_tm_professional_varf1',
    't_professional_tm_professional_varf2',
    't_professional_tm_professional_varf3',
    't_professional_tm_professional_varf4',
    't_professional_tm_professional_varf5',
    't_professional_tm_professional_varg',
    't_professional_tm_professional_varh',
    't_professional_tm_professional_vari',
    't_professional_tm_professional_varj',
    't_jungleraider_tm_jungle_raider_varianta',
    't_jungleraider_tm_jungle_raider_variantb',
    't_jungleraider_tm_jungle_raider_variantb2',
    't_jungleraider_tm_jungle_raider_variantc',
    't_jungleraider_tm_jungle_raider_variantd',
    't_jungleraider_tm_jungle_raider_variante',
    't_jungleraider_tm_jungle_raider_variantf',
    't_jungleraider_tm_jungle_raider_variantf2',
    't_jumpsuit_tm_jumpsuit_varianta',
    't_jumpsuit_tm_jumpsuit_variantb',
    't_jumpsuit_tm_jumpsuit_variantc',
  ],
};

export function formatKutuzaOperatorLabel(id: string): string {
  const squadNames: Record<string, string> = {
    sas: 'SAS',
    fbi: 'FBI',
    swat: 'SWAT',
    st6: 'SEAL Team 6',
    gendarmerie: 'Gendarmerie',
    diver: 'NSWC Diver',
    heavy: 'Heavy Assault',
    phoenix: 'Phoenix',
    leet: 'Elite Crew',
    balkan: 'Balkan',
    professional: 'Professionals',
    jungleraider: 'Guerrilla Warfare',
    jumpsuit: 'Jumpsuit',
  };
  const stripped = id.replace(/^(ct|t)_/, '');
  const parts = stripped.split(/_(?:ctm|tm)_/);
  const squadKey = parts[0] ?? stripped;
  const squadLabel = squadNames[squadKey] ?? squadKey.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  if (parts.length === 1) {
    return stripped
      .replace(/_/g, ' ')
      .replace(/\b(ct|t|sas|fbi|swat|st6)\b/gi, (m) => m.toUpperCase())
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  const tail = parts[1];
  const varMatch = tail.match(/(?:variant|var)([a-z0-9]+)$/i);
  if (varMatch) {
    return `${squadLabel} · Variant ${varMatch[1].toUpperCase()}`;
  }
  return `${squadLabel} · Default`;
}

/**
 * Returns every unique Kutuza GLB model ID referenced across weapons, knives, grenades,
 * bullets/casings, misc props, and all 85 operators (used by Vitest 100% coverage tests).
 */
export function getAllReferencedKutuzaIds(): string[] {
  const set = new Set<string>();
  for (const id of Object.values(KUTUZA_WEAPON_ID_OVERRIDES)) {
    set.add(id);
  }
  for (const knife of KUTUZA_KNIFE_CATALOG) {
    set.add(knife.id);
  }
  for (const cal of Object.values(KUTUZA_BULLET_CALIBER_MODELS)) {
    set.add(cal.bulletId);
    set.add(cal.casingId);
  }
  for (const id of Object.values(KUTUZA_MISC_MODELS)) {
    set.add(id);
  }
  for (const id of KUTUZA_OPERATOR_POOLS.Vanguard) {
    set.add(id);
  }
  for (const id of KUTUZA_OPERATOR_POOLS.Syndicate) {
    set.add(id);
  }
  return Array.from(set);
}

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
  if (preferredId && pool.includes(preferredId)) return preferredId;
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
  if (KUTUZA_WEAPON_ID_OVERRIDES[garamWeaponId]) {
    return KUTUZA_WEAPON_ID_OVERRIDES[garamWeaponId];
  }
  if (manifest?.garamWeaponMapping?.[garamWeaponId]) {
    return manifest.garamWeaponMapping[garamWeaponId];
  }
  if (KUTUZA_KNIFE_CATALOG.some((k) => k.id === garamWeaponId)) {
    return garamWeaponId;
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
