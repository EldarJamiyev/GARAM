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
  icon?: string;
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

export const CS2GO_GRENADE_SLUGS: Readonly<Record<string, 'he' | 'flash' | 'smoke' | 'molotov' | 'incendiary' | 'decoy'>> = {
  'he-grenade': 'he',
  flashbang: 'flash',
  'smoke-grenade': 'smoke',
  molotov: 'molotov',
  incendiary: 'incendiary',
  decoy: 'decoy',
};

export const CS2GO_GRENADE_PATHS: Readonly<Record<string, string>> = {
  'he-grenade': '/models/grenades/he.glb',
  flashbang: '/models/grenades/flash.glb',
  'smoke-grenade': '/models/grenades/smoke.glb',
  molotov: '/models/grenades/molotov.glb',
  incendiary: '/models/grenades/incendiary.glb',
  decoy: '/models/grenades/decoy.glb',
  'pulse-core': '/models/c4.glb',
  c4: '/models/c4.glb',
};

export type Cs2goGrenadeClipName =
  | 'draw'
  | 'idle'
  | 'pullpin'
  | 'throw_overhand'
  | 'throw_underhand'
  | 'throwcharge_high'
  | 'throwcharge_low'
  | 'throwcharge_mid';

export function getCs2goGrenadeModelUrl(weaponId: string): string | null {
  const path = CS2GO_GRENADE_PATHS[weaponId];
  return path ? resolveCs2goUrl(path) : null;
}

export function getCs2goGrenadeClipUrl(
  weaponId: string,
  clip: Cs2goGrenadeClipName
): string | null {
  const slug = CS2GO_GRENADE_SLUGS[weaponId];
  if (!slug) return null;
  return resolveCs2goUrl(`/models/grenades/clips/${slug}/${clip}.glb`);
}

export const CS2GO_KNIFE_WORLD_FILE: Readonly<Record<string, string>> = {
  bayonet: 'knife_bayonet.glb',
  butterfly: 'knife_butterfly.glb',
  karambit: 'knife_karambit.glb',
  m9_bayonet: 'knife_m9.glb',
  flip: 'knife_flip.glb',
  gut: 'knife_gut.glb',
  huntsman: 'knife_tactical.glb',
  falchion: 'knife_falchion.glb',
  shadow_daggers: 'knife_push.glb',
  bowie: 'knife_bowie.glb',
  ursus: 'knife_ursus.glb',
  navaja: 'knife_navaja.glb',
  stiletto: 'knife_stiletto.glb',
  talon: 'knife_talon.glb',
  classic: 'knife_css.glb',
  paracord: 'knife_cord.glb',
  survival: 'knife_canis.glb',
  nomad: 'knife_outdoor.glb',
  skeleton: 'knife_skeleton.glb',
  kukri: 'knife_kukri.glb',
  default_ct: 'default_ct.glb',
  default_t: 'default_t.glb',
};

export function getCs2goKnifeWorldUrl(knifeId: string): string {
  const spec = resolveCs2goKnifeMapping(knifeId);
  const file = CS2GO_KNIFE_WORLD_FILE[spec.id] ?? 'knife_karambit.glb';
  return resolveCs2goUrl(`/models/agents/inspects/animations/world/knife/${file}`);
}

export function getCs2goKnifeViewmodelUrl(knifeId: string): string {
  const spec = resolveCs2goKnifeMapping(knifeId);
  if (spec.cs2goIndex === 4) {
    return resolveCs2goUrl('/models/bayonet.glb');
  }
  return resolveCs2goUrl(`/models/animations/knives/${spec.icon}.glb`);
}

export const CS2GO_MAP_SLUG: Partial<Record<string, string>> = {
  de_dust2: 'dust2',
  de_mirage: 'mirage',
  de_inferno: 'inferno',
  de_nuke: 'nuke',
  de_vertigo: 'vertigo',
  de_anubis: 'anubis',
  de_ancient: 'ancient',
  de_cache: 'cache',
  cs_office: 'cs_office',
  cs_office_glb: 'cs_office_glb',
  cs_assault: 'cs_assault',
  cs_italy: 'cs_italy',
  fy_snow: 'fy_snow',
  cs2_dust2: 'cs2_dust2',
  cs2_inferno: 'cs2_inferno',
  cs2_nuke: 'cs2_nuke',
};

const LOCAL_RADAR_LOWER_LAYERS: ReadonlySet<string> = new Set([
  'de_nuke',
  'cs2_nuke',
  'de_vertigo',
  'de_anubis',
]);

export function getCs2goMapRadarUrl(mapId: string, lower = false): string | null {
  if (!CS2GO_MAP_SLUG[mapId]) return null;
  if (lower && LOCAL_RADAR_LOWER_LAYERS.has(mapId)) {
    return `/maps/radars/${mapId}_lower.png`;
  }
  return `/maps/radars/${mapId}.png`;
}

export function getCs2goMapSkyHdrUrl(mapId: string): string {
  const slug = CS2GO_MAP_SLUG[mapId] ?? 'dust2';
  return resolveCs2goUrl(`/models/maps/${slug}-sky.hdr`);
}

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

function hashAgentSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Selects a CS2GO roster entry matching an explicit CS2GO or legacy Kutuza agent ID,
 * or deterministically assigns one of the unique team models (35 CT / 44 T) for bots
 * so teammates and enemies never clone the exact same mesh.
 */
export function pickCs2goAgentForOperator(
  roster: readonly Cs2goAgentEntry[],
  team: 'ct' | 't',
  operatorName: string,
  preferredId?: string
): Cs2goAgentEntry | undefined {
  if (!roster.length) return undefined;
  const teamPool = roster.filter((a) => a.team === team);
  if (!teamPool.length) return undefined;

  if (preferredId) {
    const exact = roster.find((a) => a.id === preferredId || String(a.itemId ?? '') === preferredId);
    if (exact) return exact;

    const normPref = preferredId.toLowerCase().replace(/_/g, '-');
    // Extract ctm-* / tm-* stem from legacy Kutuza IDs like `ct_sas_ctm_sas` or `t_phoenix_tm_phoenix_variantb`
    const stemMatch = normPref.match(/((?:ctm|tm)-[a-z0-9-]+)$/);
    const stem = stemMatch ? stemMatch[1] : normPref;
    const byModel = teamPool.find((a) => {
      const m = a.model.toLowerCase();
      const nat = (a.nativeModel ?? '').toLowerCase().replace(/_/g, '-');
      return m.endsWith(`/${stem}.glb`) || nat.includes(`/${stem}.vmdl`) || m.includes(stem);
    });
    if (byModel) return byModel;
  }

  // Deduplicate by `.glb` model path so bots span all 35 unique CT / 44 unique T models
  const uniqueByModel: Cs2goAgentEntry[] = [];
  const seenModels = new Set<string>();
  for (const entry of teamPool) {
    if (seenModels.has(entry.model)) continue;
    seenModels.add(entry.model);
    uniqueByModel.push(entry);
  }
  const pool = uniqueByModel.length > 0 ? uniqueByModel : teamPool;
  const idx = hashAgentSeed(`${team}:${operatorName}`) % pool.length;
  return pool[idx];
}

let agentInspectIndexPromise: Promise<Record<string, { nativeModel?: string }>> | null = null;
export async function resolveCs2goAgentSleevesUrl(
  agentId: string,
  faction?: 'Vanguard' | 'Syndicate'
): Promise<string | null> {
  const agents = await loadCs2goAgentCatalog();
  if (!agents.length) return null;
  const team: 'ct' | 't' =
    faction === 'Syndicate' || agentId.startsWith('t_') || agentId.includes('-t') ? 't' : 'ct';
  const agent =
    agents.find((a) => a.id === agentId) ??
    pickCs2goAgentForOperator(agents, team, agentId || team, agentId || undefined);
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
      .then(async (res) => {
        if (!res.ok) return [];
        const raw = (await res.json()) as Cs2goMusicKitEntry[] | { kits?: Cs2goMusicKitEntry[] };
        if (Array.isArray(raw)) return raw;
        return Array.isArray(raw?.kits) ? raw.kits : [];
      })
      .catch(() => []);
  }
  return musicKitCatalogPromise;
}

export type Cs2goGloveEntry = Cs2goGloveSkinDef & { icon?: string };

export interface Cs2goSkinEntry {
  id: string;
  name: string;
  icon?: string;
  image?: string;
  texture?: string;
  rarity?: string;
}

export interface Cs2goSkinCatalog {
  weapons: Record<string, { skins: Cs2goSkinEntry[] }>;
}

export const CS2GO_FIREARM_SLUGS: Readonly<Record<string, string>> = Object.fromEntries(
  CS2GO_WEAPON_LIST.map((w) => [w.garamId, w.slug])
);

/**
 * Accept both the current flat CS2 skin export and the older weapon-keyed catalog.
 * The flat export stores the CS2GO weapon index in `weapon`; map it to the
 * application slug used by the loadout selector.
 */
export function normalizeCs2goSkinCatalog(raw: unknown): Cs2goSkinCatalog {
  if (!raw || typeof raw !== 'object') return { weapons: {} };

  if (Array.isArray(raw)) {
    const weapons: Record<string, { skins: Cs2goSkinEntry[] }> = {};
    for (const candidate of raw) {
      if (!candidate || typeof candidate !== 'object') continue;
      const row = candidate as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id : '';
      if (!id) continue;

      const weaponIndex = Number(row.weapon);
      const itemIdFromSkinId = Number(id.split('_')[0]);
      const mapping =
        CS2GO_WEAPON_LIST.find((weapon) => weapon.cs2goIndex === weaponIndex) ??
        CS2GO_WEAPON_LIST.find(
          (weapon) => weapon.cs2ItemId === weaponIndex || weapon.cs2ItemId === itemIdFromSkinId
        );
      if (!mapping) continue;

      const skin: Cs2goSkinEntry = {
        id,
        name: typeof row.name === 'string' ? row.name : id,
        ...(typeof row.icon === 'string' ? { icon: row.icon } : {}),
        ...(typeof row.image === 'string' ? { image: row.image } : {}),
        ...(typeof row.texture === 'string' ? { texture: row.texture } : {}),
        ...(typeof row.rarity === 'string' ? { rarity: row.rarity } : {}),
      };
      (weapons[mapping.slug] ??= { skins: [] }).skins.push(skin);
    }
    return { weapons };
  }

  const source = raw as Record<string, unknown>;
  const weaponsObj =
    source.weapons && typeof source.weapons === 'object' && !Array.isArray(source.weapons)
      ? (source.weapons as Record<string, unknown>)
      : source;
  const weapons: Record<string, { skins: Cs2goSkinEntry[] }> = {};
  for (const [key, value] of Object.entries(weaponsObj)) {
    if (Array.isArray(value)) {
      weapons[key] = { skins: value as Cs2goSkinEntry[] };
    } else if (
      value &&
      typeof value === 'object' &&
      Array.isArray((value as { skins?: unknown }).skins)
    ) {
      weapons[key] = { skins: (value as { skins: Cs2goSkinEntry[] }).skins };
    }
  }
  return { weapons };
}

let skinCatalogPromise: Promise<Cs2goSkinCatalog> | null = null;
export function loadCs2goSkinCatalog(): Promise<Cs2goSkinCatalog> {
  if (!skinCatalogPromise) {
    skinCatalogPromise = fetchCs2goAsset('/skins/catalog.json')
      .then(async (res) => {
        if (!res.ok) return { weapons: {} };
        return normalizeCs2goSkinCatalog(await res.json());
      })
      .catch(() => ({ weapons: {} }));
  }
  return skinCatalogPromise;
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

export interface Cs2goWeaponAudioPaths {
  fire: string;
  distant?: string;
  draw: string;
  clipout?: string;
  clipin?: string;
  bolt?: string;
  zoom?: string;
}

/**
 * Verified 1:1 audio mapping against `packages/assets/cs2go-zip-index.json` (`/audio/*.ogg`).
 * Every path listed here is guaranteed to exist inside `cs2go-assets-v1`.
 */
export const CS2GO_WEAPON_AUDIO: Readonly<Record<string, Cs2goWeaponAudioPaths>> = {
  'garam-47': {
    fire: '/audio/ak47-1.ogg',
    distant: '/audio/ak47-1-distant.ogg',
    draw: '/audio/ak47_draw.ogg',
    clipout: '/audio/ak47_clipout.ogg',
    clipin: '/audio/ak47_clipin.ogg',
    bolt: '/audio/ak47_boltpull.ogg',
  },
  'vanguard-m4': {
    fire: '/audio/suppressor-1-single.ogg',
    draw: '/audio/m4a1_draw.ogg',
    clipout: '/audio/m4a1_clipout.ogg',
    clipin: '/audio/m4a1_clipin.ogg',
    bolt: '/audio/m4a1_silencer_boltback.ogg',
  },
  m4a4: {
    fire: '/audio/m4a1-1.ogg',
    draw: '/audio/m4a1_draw.ogg',
    clipout: '/audio/m4a1_clipout.ogg',
    clipin: '/audio/m4a1_clipin.ogg',
    bolt: '/audio/m4a1_boltback.ogg',
  },
  'sovereign-awp': {
    fire: '/audio/awp1.ogg',
    draw: '/audio/awp_draw.ogg',
    clipout: '/audio/awp_clipout.ogg',
    clipin: '/audio/awp_clipin.ogg',
    bolt: '/audio/awp_boltback.ogg',
    zoom: '/audio/zoom.ogg',
  },
  'desert-eagle': {
    fire: '/audio/deagle-1.ogg',
    draw: '/audio/de_draw.ogg',
    clipout: '/audio/de_clipout.ogg',
    clipin: '/audio/de_clipin.ogg',
    bolt: '/audio/de_slideback.ogg',
  },
  'usp-s': {
    fire: '/audio/suppressor-2-single.ogg',
    draw: '/audio/usp_draw.ogg',
    clipout: '/audio/usp_clipout.ogg',
    clipin: '/audio/usp_clipin.ogg',
    bolt: '/audio/usp_slideback.ogg',
  },
  'glock-18': {
    fire: '/audio/glock18-1.ogg',
    draw: '/audio/glock_draw.ogg',
    clipout: '/audio/glock_clipout.ogg',
    clipin: '/audio/glock_clipin.ogg',
    bolt: '/audio/glock_slideback.ogg',
  },
  p2000: {
    fire: '/audio/hkp2000-1.ogg',
    draw: '/audio/hkp2000_draw.ogg',
    clipout: '/audio/hkp2000_clipout.ogg',
    clipin: '/audio/hkp2000_clipin.ogg',
    bolt: '/audio/hkp2000_slideback.ogg',
  },
  p250: {
    fire: '/audio/p250-1.ogg',
    draw: '/audio/p250_draw.ogg',
    clipout: '/audio/p250_clipout.ogg',
    clipin: '/audio/p250_clipin.ogg',
    bolt: '/audio/p250_slideback.ogg',
  },
  fiveseven: {
    fire: '/audio/fiveseven-1.ogg',
    draw: '/audio/fiveseven_draw.ogg',
    clipout: '/audio/fiveseven_clipout.ogg',
    clipin: '/audio/fiveseven_clipin.ogg',
    bolt: '/audio/fiveseven_slideback.ogg',
  },
  tec9: {
    fire: '/audio/tec9-1.ogg',
    draw: '/audio/tec9_draw.ogg',
    clipout: '/audio/tec9_clipout.ogg',
    clipin: '/audio/tec9_clipin.ogg',
    bolt: '/audio/tec9_boltpull.ogg',
  },
  cz75a: {
    fire: '/audio/cz75a-1.ogg',
    draw: '/audio/p250_draw.ogg',
    clipout: '/audio/p250_clipout.ogg',
    clipin: '/audio/cz75_clipin.ogg',
    bolt: '/audio/p250_slideback.ogg',
  },
  'r8-revolver': {
    fire: '/audio/revolver-1_01.ogg',
    draw: '/audio/revolver_draw.ogg',
    clipout: '/audio/revolver_clipout.ogg',
    clipin: '/audio/revolver_clipin.ogg',
    bolt: '/audio/revolver_sideback.ogg',
  },
  'dual-elites': {
    fire: '/audio/elite-1.ogg',
    draw: '/audio/elite_draw.ogg',
    clipout: '/audio/elite_clipout.ogg',
    clipin: '/audio/elite_lclipin.ogg',
    bolt: '/audio/elite_sliderelease.ogg',
  },
  'clarion-famas': {
    fire: '/audio/famas-1.ogg',
    draw: '/audio/famas_draw.ogg',
    clipout: '/audio/famas_clipout.ogg',
    clipin: '/audio/famas_clipin.ogg',
    bolt: '/audio/famas_boltback.ogg',
  },
  'defender-galil': {
    fire: '/audio/galil-1.ogg',
    draw: '/audio/galil_draw.ogg',
    clipout: '/audio/galil_clipout.ogg',
    clipin: '/audio/galil_clipin.ogg',
    bolt: '/audio/galil_boltback.ogg',
  },
  aug: {
    fire: '/audio/aug-1.ogg',
    draw: '/audio/aug_draw.ogg',
    clipout: '/audio/aug_clipout.ogg',
    clipin: '/audio/aug_clipin.ogg',
    bolt: '/audio/aug_boltpull.ogg',
    zoom: '/audio/aug_zoom.ogg',
  },
  sg553: {
    fire: '/audio/sg556-1.ogg',
    draw: '/audio/sg556_draw.ogg',
    clipout: '/audio/sg556_clipout.ogg',
    clipin: '/audio/sg556_clipin.ogg',
    bolt: '/audio/sg556_boltback.ogg',
    zoom: '/audio/sg556_zoom.ogg',
  },
  'schmidt-scout': {
    fire: '/audio/ssg08-1.ogg',
    draw: '/audio/ssg08_draw.ogg',
    clipout: '/audio/ssg08_clipout.ogg',
    clipin: '/audio/ssg08_clipin.ogg',
    bolt: '/audio/ssg08_boltback.ogg',
    zoom: '/audio/ssg08_zoom.ogg',
  },
  scar20: {
    fire: '/audio/scar20_01.ogg',
    draw: '/audio/scar20_draw.ogg',
    clipout: '/audio/scar20_clipout.ogg',
    clipin: '/audio/scar20_clipin.ogg',
    bolt: '/audio/scar20_boltback.ogg',
    zoom: '/audio/scar20_zoom.ogg',
  },
  g3sg1: {
    fire: '/audio/g3sg1-1.ogg',
    draw: '/audio/g3sg1_draw.ogg',
    clipout: '/audio/g3sg1_clipout.ogg',
    clipin: '/audio/g3sg1_clipin.ogg',
    bolt: '/audio/g3sg1_slideback.ogg',
    zoom: '/audio/g3sg1_zoom.ogg',
  },
  mac10: {
    fire: '/audio/mac10-1.ogg',
    draw: '/audio/mac10_draw.ogg',
    clipout: '/audio/mac10_clipout.ogg',
    clipin: '/audio/mac10_clipin.ogg',
    bolt: '/audio/mac10_boltback.ogg',
  },
  mp9: {
    fire: '/audio/mp9-1.ogg',
    draw: '/audio/mp9_draw.ogg',
    clipout: '/audio/mp9_clipout.ogg',
    clipin: '/audio/mp9_clipin.ogg',
    bolt: '/audio/mp9_boltback.ogg',
  },
  mp7: {
    fire: '/audio/mp7-1.ogg',
    draw: '/audio/mp7_draw.ogg',
    clipout: '/audio/mp7_clipout.ogg',
    clipin: '/audio/mp7_clipin.ogg',
    bolt: '/audio/mp7_slideback.ogg',
  },
  'mp5-navy': {
    fire: '/audio/mp5_01.ogg',
    draw: '/audio/mp5_draw.ogg',
    clipout: '/audio/mp5_clipout.ogg',
    clipin: '/audio/mp5_clipin.ogg',
    bolt: '/audio/mp5_slideback.ogg',
  },
  ump45: {
    fire: '/audio/ump45-1.ogg',
    draw: '/audio/ump45_draw.ogg',
    clipout: '/audio/ump45_clipout.ogg',
    clipin: '/audio/ump45_clipin.ogg',
    bolt: '/audio/ump45_boltback.ogg',
  },
  p90: {
    fire: '/audio/p90-1.ogg',
    draw: '/audio/p90_draw.ogg',
    clipout: '/audio/p90_clipout.ogg',
    clipin: '/audio/p90_clipin.ogg',
    bolt: '/audio/p90_boltback.ogg',
  },
  'pp-bizon': {
    fire: '/audio/bizon-1.ogg',
    draw: '/audio/bizon_draw.ogg',
    clipout: '/audio/bizon_clipout.ogg',
    clipin: '/audio/bizon_clipin.ogg',
    bolt: '/audio/bizon_boltback.ogg',
  },
  'leone-m3': {
    fire: '/audio/nova-1.ogg',
    draw: '/audio/nova_draw.ogg',
    clipin: '/audio/nova_insertshell.ogg',
    bolt: '/audio/nova_pump.ogg',
  },
  xm1014: {
    fire: '/audio/xm1014-1.ogg',
    draw: '/audio/xm1014_draw.ogg',
    clipin: '/audio/xm1014_insertshell.ogg',
    bolt: '/audio/xm1014_pump.ogg',
  },
  mag7: {
    fire: '/audio/mag7-1.ogg',
    draw: '/audio/mag7_draw.ogg',
    clipout: '/audio/mag7_clipout.ogg',
    clipin: '/audio/mag7_clipin.ogg',
    bolt: '/audio/mag7_pump_back.ogg',
  },
  sawedoff: {
    fire: '/audio/sawedoff-1.ogg',
    draw: '/audio/sawedoff_draw.ogg',
    clipin: '/audio/sawedoff_insertshell.ogg',
    bolt: '/audio/sawedoff_pump.ogg',
  },
  m249: {
    fire: '/audio/m249-1.ogg',
    draw: '/audio/m249_draw.ogg',
    clipout: '/audio/m249_boxout.ogg',
    clipin: '/audio/m249_boxin.ogg',
    bolt: '/audio/m249_pump.ogg',
  },
  negev: {
    fire: '/audio/negev-1.ogg',
    draw: '/audio/negev_draw.ogg',
    clipout: '/audio/negev_boxout.ogg',
    clipin: '/audio/negev_boxin.ogg',
    bolt: '/audio/negev_pump.ogg',
  },
};

export const CS2GO_SOURCE_AUDIO = {
  zoom: '/audio/zoom.ogg',
  knifeDeploy: '/audio/source/knife-deploy.ogg',
  knifeSwing: ['/audio/source/knife-swing1.ogg', '/audio/source/knife-swing2.ogg'],
  knifeHit: '/audio/source/knife-hit.ogg',
  knifeStab: '/audio/source/knife-stab.ogg',
  knifeWall: '/audio/source/knife-wall.ogg',
  butterflyDeploy: '/audio/source/butterfly-draw.ogg',
  bombBeep: '/audio/source/bomb-beep.ogg',
  bombBeepFast: '/audio/source/bomb-beep-fast.ogg',
  bombDraw: '/audio/source/bomb-draw.ogg',
  bombInitiate: '/audio/source/bomb-initiate.ogg',
  bombPlant: '/audio/source/bomb-plant.ogg',
  bombDefuseStart: '/audio/source/bomb-defuse-start.ogg',
  bombDefuse: '/audio/source/bomb-defuse.ogg',
  bombExplode: '/audio/source/bomb-explode.ogg',
  bombKeys: [
    '/audio/source/bomb-key-1.ogg',
    '/audio/source/bomb-key-2.ogg',
    '/audio/source/bomb-key-3.ogg',
    '/audio/source/bomb-key-4.ogg',
    '/audio/source/bomb-key-5.ogg',
    '/audio/source/bomb-key-6.ogg',
    '/audio/source/bomb-key-7.ogg',
  ],
  stepConcrete: [
    '/audio/source/step-concrete-1.ogg',
    '/audio/source/step-concrete-2.ogg',
    '/audio/source/step-concrete-3.ogg',
    '/audio/source/step-concrete-4.ogg',
  ],
  stepSand: [
    '/audio/source/step-sand-1.ogg',
    '/audio/source/step-sand-2.ogg',
    '/audio/source/step-sand-3.ogg',
    '/audio/source/step-sand-4.ogg',
  ],
  jump: '/audio/source/jump.ogg',
  land: '/audio/source/land.ogg',
  hit: '/audio/source/hit.ogg',
  headshot: '/audio/source/head.ogg',
  damage: ['/audio/source/damage-1.ogg', '/audio/source/damage-2.ogg', '/audio/source/damage-3.ogg'],
  death: ['/audio/source/death-1.ogg', '/audio/source/death-2.ogg', '/audio/source/death-3.ogg'],
  buy: '/audio/source/buy.ogg',
  uiClick: '/audio/source/click.ogg',
  uiHover: '/audio/source/hover.ogg',
  uiBuySelect: '/audio/source/ui-buy-select.ogg',
  uiConfirm: '/audio/source/ui-confirm.ogg',
} as const;

export function getCs2goUtilityAudioUrl(
  kind: 'he' | 'flash' | 'smoke' | 'molotov' | 'incendiary' | 'decoy',
  event: 'draw' | 'pin' | 'throw' | 'bounce' | 'explode'
): string {
  return resolveCs2goUrl(`/audio/utility-${kind}-${event}.ogg`);
}

