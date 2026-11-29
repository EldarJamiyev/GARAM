export interface Cs2goWeaponMapping {
  garamId: string;
  slug: string;
  cs2goIndex: number;
  label: string;
  cs2ItemId: number;
}

export interface Cs2goKnifeMapping {
  id: string;
  icon: string;
  cs2goIndex: number;
  label: string;
}

export interface Cs2goGloveFamily {
  itemId: number;
  defaultPaintId: string;
  name: string;
}

export interface Cs2goGloveSkinDef {
  id: string;
  item: number;
  paint: number;
  name: string;
  model: string;
  image: string;
}

export interface Cs2goAgentEntry {
  id: string;
  itemId?: number;
  name: string;
  team: 'ct' | 't';
  model: string;
  faction?: string;
  nativeModel?: string;
  image?: string;
}

export interface Cs2goMusicKitEntry {
  id: string;
  name: string;
  folder?: string;
  image?: string;
  tracks?: Record<string, Array<string | { path: string; weight?: number }>>;
}

export const CS2GO_ASSETS_RELEASE_URL =
  'https://github.com/EldarJamiyev/GARAM/releases/tag/cs2go-assets-v1';

/**
 * Resolves any asset path stored inside `packages/assets/public/` (e.g.
 * `/models/agents/view-hands.glb`) so Vite dev/preview serves it seamlessly from
 * `packages/assets/public/` without colliding with `packages/client/public/`, while
 * production builds can point `VITE_CS2GO_ASSETS_BASE` to an R2 / GitHub CDN mirror.
 */
export function resolveCs2goUrl(assetPath: string): string {
  const clean = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  const envBase =
    typeof import.meta !== 'undefined'
      ? ((import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_CS2GO_ASSETS_BASE ?? '')
      : '';
  const trimmedBase = envBase.replace(/\/+$/, '');
  if (trimmedBase.length > 0) {
    return `${trimmedBase}${clean}`;
  }
  return `/cs2go-assets${clean}`;
}

export async function fetchCs2goAsset(
  assetPath: string,
  init?: RequestInit
): Promise<Response> {
  return fetch(resolveCs2goUrl(assetPath), init);
}

/** Source viewmodel coordinates (X forward, Y left, Z up, inches) -> Three.js camera space. */
export const CS2GO_VIEWMODEL_ROTATION_1P: [number, number, number] = [
  -Math.PI / 2,
  0,
  Math.PI / 2,
];
export const CS2GO_VIEWMODEL_ROTATION_3P: [number, number, number] = [
  -Math.PI / 2,
  0,
  -Math.PI / 2,
];

/**
 * Exact 1:1 mapping from GARAM weapon IDs (plus raw CS2GO slugs) onto `packages/assets/public/models/viewmodels/`
 * indices and GLB filenames from `apps/game/src/weapon-motion.ts`.
 */
export const CS2GO_WEAPON_LIST: readonly Cs2goWeaponMapping[] = [
  { garamId: 'garam-47', slug: 'ak-47', cs2goIndex: 0, label: 'AK-47', cs2ItemId: 7 },
  { garamId: 'vanguard-m4', slug: 'm4a1_s', cs2goIndex: 1, label: 'M4A1-S', cs2ItemId: 60 },
  { garamId: 'usp-s', slug: 'usp-s', cs2goIndex: 2, label: 'USP-S', cs2ItemId: 61 },
  { garamId: 'sovereign-awp', slug: 'awp', cs2goIndex: 3, label: 'AWP', cs2ItemId: 9 },
  { garamId: 'glock-18', slug: 'glock', cs2goIndex: 7, label: 'Glock-18', cs2ItemId: 4 },
  { garamId: 'desert-eagle', slug: 'deagle', cs2goIndex: 8, label: 'Desert Eagle', cs2ItemId: 1 },
  { garamId: 'm4a4', slug: 'm4a4', cs2goIndex: 9, label: 'M4A4', cs2ItemId: 16 },
  { garamId: 'leone-m3', slug: 'nova', cs2goIndex: 10, label: 'Nova', cs2ItemId: 35 },
  { garamId: 'mp9', slug: 'mp9', cs2goIndex: 11, label: 'MP9', cs2ItemId: 34 },
  { garamId: 'p2000', slug: 'hkp2000', cs2goIndex: 12, label: 'P2000', cs2ItemId: 32 },
  { garamId: 'p250', slug: 'p250', cs2goIndex: 13, label: 'P250', cs2ItemId: 36 },
  { garamId: 'fiveseven', slug: 'fiveseven', cs2goIndex: 14, label: 'Five-SeveN', cs2ItemId: 3 },
  { garamId: 'tec9', slug: 'tec9', cs2goIndex: 15, label: 'Tec-9', cs2ItemId: 30 },
  { garamId: 'cz75a', slug: 'cz75a', cs2goIndex: 16, label: 'CZ75-Auto', cs2ItemId: 63 },
  { garamId: 'r8-revolver', slug: 'revolver', cs2goIndex: 17, label: 'R8 Revolver', cs2ItemId: 64 },
  { garamId: 'dual-elites', slug: 'elite', cs2goIndex: 18, label: 'Dual Berettas', cs2ItemId: 2 },
  { garamId: 'clarion-famas', slug: 'famas', cs2goIndex: 19, label: 'FAMAS', cs2ItemId: 10 },
  { garamId: 'defender-galil', slug: 'galilar', cs2goIndex: 20, label: 'Galil AR', cs2ItemId: 13 },
  { garamId: 'aug', slug: 'aug', cs2goIndex: 21, label: 'AUG', cs2ItemId: 8 },
  { garamId: 'sg553', slug: 'sg556', cs2goIndex: 22, label: 'SG 553', cs2ItemId: 39 },
  { garamId: 'schmidt-scout', slug: 'ssg08', cs2goIndex: 23, label: 'SSG 08', cs2ItemId: 40 },
  { garamId: 'scar20', slug: 'scar20', cs2goIndex: 24, label: 'SCAR-20', cs2ItemId: 38 },
  { garamId: 'g3sg1', slug: 'g3sg1', cs2goIndex: 25, label: 'G3SG1', cs2ItemId: 11 },
  { garamId: 'mac10', slug: 'mac10', cs2goIndex: 26, label: 'MAC-10', cs2ItemId: 17 },
  { garamId: 'mp7', slug: 'mp7', cs2goIndex: 27, label: 'MP7', cs2ItemId: 33 },
  { garamId: 'mp5-navy', slug: 'mp5sd', cs2goIndex: 28, label: 'MP5-SD', cs2ItemId: 23 },
  { garamId: 'ump45', slug: 'ump45', cs2goIndex: 29, label: 'UMP-45', cs2ItemId: 24 },
  { garamId: 'p90', slug: 'p90', cs2goIndex: 30, label: 'P90', cs2ItemId: 19 },
  { garamId: 'pp-bizon', slug: 'bizon', cs2goIndex: 31, label: 'PP-Bizon', cs2ItemId: 26 },
  { garamId: 'xm1014', slug: 'xm1014', cs2goIndex: 32, label: 'XM1014', cs2ItemId: 25 },
  { garamId: 'mag7', slug: 'mag7', cs2goIndex: 33, label: 'MAG-7', cs2ItemId: 27 },
  { garamId: 'sawedoff', slug: 'sawedoff', cs2goIndex: 34, label: 'Sawed-Off', cs2ItemId: 29 },
  { garamId: 'm249', slug: 'm249', cs2goIndex: 35, label: 'M249', cs2ItemId: 14 },
  { garamId: 'negev', slug: 'negev', cs2goIndex: 36, label: 'Negev', cs2ItemId: 28 },
];

export function resolveCs2goWeaponMapping(weaponIdOrSlug: string): Cs2goWeaponMapping | undefined {
  const norm = weaponIdOrSlug.toLowerCase();
  return CS2GO_WEAPON_LIST.find(
    (w) => w.garamId === norm || w.slug === norm || w.slug.replace(/_/g, '-') === norm
  );
}

/**
 * All 22 CS2 knives stored in `packages/assets/public/models/animations/knives/` (+ `bayonet.glb`).
 * Indices match `packages/simulation/src/data/knife-animations.json`.
 */
export const CS2GO_KNIFE_LIST: readonly Cs2goKnifeMapping[] = [
  { id: 'bayonet', icon: 'bayonet', cs2goIndex: 4, label: 'Bayonet' },
  { id: 'butterfly', icon: 'butterfly', cs2goIndex: 5, label: 'Butterfly Knife' },
  { id: 'karambit', icon: 'karambit', cs2goIndex: 6, label: 'Karambit' },
  { id: 'm9_bayonet', icon: 'm9-bayonet', cs2goIndex: 70, label: 'M9 Bayonet' },
  { id: 'flip', icon: 'flip', cs2goIndex: 71, label: 'Flip Knife' },
  { id: 'gut', icon: 'gut', cs2goIndex: 72, label: 'Gut Knife' },
  { id: 'huntsman', icon: 'huntsman', cs2goIndex: 73, label: 'Huntsman Knife' },
  { id: 'falchion', icon: 'falchion', cs2goIndex: 74, label: 'Falchion Knife' },
  { id: 'shadow_daggers', icon: 'shadow-daggers', cs2goIndex: 75, label: 'Shadow Daggers' },
  { id: 'bowie', icon: 'bowie', cs2goIndex: 76, label: 'Bowie Knife' },
  { id: 'ursus', icon: 'ursus', cs2goIndex: 77, label: 'Ursus Knife' },
  { id: 'navaja', icon: 'navaja', cs2goIndex: 78, label: 'Navaja Knife' },
  { id: 'stiletto', icon: 'stiletto', cs2goIndex: 79, label: 'Stiletto Knife' },
  { id: 'talon', icon: 'talon', cs2goIndex: 80, label: 'Talon Knife' },
  { id: 'classic', icon: 'classic', cs2goIndex: 81, label: 'Classic Knife' },
  { id: 'paracord', icon: 'paracord', cs2goIndex: 82, label: 'Paracord Knife' },
  { id: 'survival', icon: 'survival', cs2goIndex: 83, label: 'Survival Knife' },
  { id: 'nomad', icon: 'nomad', cs2goIndex: 84, label: 'Nomad Knife' },
  { id: 'skeleton', icon: 'skeleton', cs2goIndex: 85, label: 'Skeleton Knife' },
  { id: 'kukri', icon: 'kukri', cs2goIndex: 86, label: 'Kukri Knife' },
  { id: 'default_ct', icon: 'knife-ct', cs2goIndex: 87, label: 'Default CT Knife' },
  { id: 'default_t', icon: 'knife-t', cs2goIndex: 88, label: 'Default T Knife' },
];

export function resolveCs2goKnifeMapping(knifeId: string): Cs2goKnifeMapping {
  const norm = knifeId.toLowerCase().replace(/^garam[-_]/, '').replace(/-/g, '_');
  return (
    CS2GO_KNIFE_LIST.find((k) => k.id === norm || k.icon === knifeId.toLowerCase()) ??
    CS2GO_KNIFE_LIST[2] // karambit default
  );
}

export const CS2GO_GLOVE_FAMILIES: readonly Cs2goGloveFamily[] = [
  { itemId: 5029, defaultPaintId: '5029_0', name: 'Default CT Gloves' },
  { itemId: 5028, defaultPaintId: '5028_0', name: 'Default T Gloves' },
  { itemId: 5027, defaultPaintId: '5027_10006', name: 'Bloodhound Gloves' },
  { itemId: 5030, defaultPaintId: '5030_10018', name: 'Sport Gloves' },
  { itemId: 5031, defaultPaintId: '5031_10013', name: 'Driver Gloves' },
  { itemId: 5032, defaultPaintId: '5032_10009', name: 'Hand Wraps' },
  { itemId: 5033, defaultPaintId: '5033_10024', name: 'Moto Gloves' },
  { itemId: 5034, defaultPaintId: '5034_10030', name: 'Specialist Gloves' },
  { itemId: 5035, defaultPaintId: '5035_10057', name: 'Hydra Gloves' },
  { itemId: 4725, defaultPaintId: '4725_10065', name: 'Broken Fang Gloves' },
];

export const CS2GO_GRENADE_PATHS: Readonly<Record<string, string>> = {
  'he-grenade': '/models/grenades/hegrenade.glb',
  flashbang: '/models/grenades/flashbang.glb',
  'smoke-grenade': '/models/grenades/smokegrenade.glb',
  molotov: '/models/grenades/molotov.glb',
  incendiary: '/models/grenades/incendiarygrenade.glb',
  decoy: '/models/grenades/decoy.glb',
  c4: '/models/c4.glb',
};

export const CS2GO_MAP_SLUG: Partial<Record<string, string>> = {
  de_mirage: 'mirage',
  de_vertigo: 'vertigo',
  de_cache: 'cache',
  cs2_dust2: 'dust2',
  cs2_inferno: 'inferno',
  cs2_nuke: 'nuke',
};

let gloveCatalogPromise: Promise<Cs2goGloveSkinDef[]> | null = null;
export function loadCs2goGloveCatalog(): Promise<Cs2goGloveSkinDef[]> {
  if (!gloveCatalogPromise) {
    gloveCatalogPromise = fetchCs2goAsset('/skins/gloves/catalog.json')
      .then((res) => (res.ok ? (res.json() as Promise<Cs2goGloveSkinDef[]>) : []))
      .catch(() => []);
  }
  return gloveCatalogPromise;
}

let agentCatalogPromise: Promise<Cs2goAgentEntry[]> | null = null;
export function loadCs2goAgentCatalog(): Promise<Cs2goAgentEntry[]> {
  if (!agentCatalogPromise) {
    agentCatalogPromise = fetchCs2goAsset('/models/agents/roster/catalog.json')
      .then((res) => (res.ok ? (res.json() as Promise<Cs2goAgentEntry[]>) : []))
      .catch(() => []);
  }
  return agentCatalogPromise;
}

let agentInspectIndexPromise: Promise<Record<string, { nativeModel?: string }>> | null = null;
export async function resolveCs2goAgentSleevesUrl(agentId: string): Promise<string | null> {
  if (!agentId || agentId === 'default-t') return null;
  const agents = await loadCs2goAgentCatalog();
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) return null;
  let itemId = agent.itemId;
  if (!itemId && agent.nativeModel) {
    if (!agentInspectIndexPromise) {
      agentInspectIndexPromise = fetchCs2goAsset('/models/agents/inspects/catalog.json')
        .then((res) => (res.ok ? (res.json() as Promise<Record<string, { nativeModel?: string }>>) : {}))
        .catch(() => ({}));
    }
    const idx = await agentInspectIndexPromise;
    const match = Object.entries(idx).find(([, e]) => e.nativeModel === agent.nativeModel);
    if (match) itemId = Number(match[0]);
  }
  if (!itemId) return null;
  return resolveCs2goUrl(`/models/gloves/agents/${itemId}.glb`);
}

let musicKitCatalogPromise: Promise<Cs2goMusicKitEntry[]> | null = null;
export function loadCs2goMusicKitCatalog(): Promise<Cs2goMusicKitEntry[]> {
  if (!musicKitCatalogPromise) {
    musicKitCatalogPromise = fetchCs2goAsset('/audio/music-kits/catalog.json')
      .then((res) => (res.ok ? (res.json() as Promise<Cs2goMusicKitEntry[]>) : []))
      .catch(() => []);
  }
  return musicKitCatalogPromise;
}

export function getCs2goWeaponUrls(garamWeaponId: string, isFirstPerson = true): string[] {
  const mapping = resolveCs2goWeaponMapping(garamWeaponId);
  if (!mapping) return [];
  if (isFirstPerson) {
    return [
      resolveCs2goUrl(`/models/viewmodels/${mapping.slug}-hd.glb`),
      resolveCs2goUrl(`/models/viewmodels/${mapping.slug}.glb`),
    ];
  }
  return [
    resolveCs2goUrl(`/models/viewmodels/${mapping.slug}.glb`),
    resolveCs2goUrl(`/models/viewmodels/${mapping.slug}-hd.glb`),
  ];
}
