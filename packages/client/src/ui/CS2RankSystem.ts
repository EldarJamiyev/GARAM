/**
 * CS2RankSystem.ts
 *
 * Complete Counter-Strike 2 / CS:GO XP Profile Level (Levels 1–40) and Competitive Skill Group
 * Rank system for GARAM: ZERO HOUR, mapping every icon category in:
 * https://github.com/EldarJamiyev/GARAM/tree/main/csgo-rank-icons/csgo-rank-icons-main/main
 *
 * Icon Asset Pipeline:
 * 1. Primary local path: `/csgo-rank-icons/csgo-rank-icons-main/main/<relativePath>`
 *    (served directly from `packages/client/public/csgo-rank-icons/...` and workspace root
 *    `/csgo-rank-icons/...` via Vite middleware).
 * 2. Secondary CDN fallback: `https://cdn.jsdelivr.net/gh/EldarJamiyev/GARAM@main/csgo-rank-icons/csgo-rank-icons-main/main/<relativePath>`
 * 3. Tertiary GitHub Raw fallback: `https://raw.githubusercontent.com/EldarJamiyev/GARAM/main/csgo-rank-icons/csgo-rank-icons-main/main/<relativePath>`
 * 4. Terminal SVG Data-URI fallback (`buildRankFallbackSvgDataUri`) so zero broken images can ever render.
 */

export const CSGO_RANK_ICONS_LOCAL_BASE = '/csgo-rank-icons/csgo-rank-icons-main/main';
export const CSGO_RANK_ICONS_JSDELIVR_BASE =
  'https://cdn.jsdelivr.net/gh/EldarJamiyev/GARAM@main/csgo-rank-icons/csgo-rank-icons-main/main';
export const CSGO_RANK_ICONS_GITHUB_RAW_BASE =
  'https://raw.githubusercontent.com/EldarJamiyev/GARAM/main/csgo-rank-icons/csgo-rank-icons-main/main';

/** Standard CS2 XP required per Profile Rank level (5,000 XP per level, Levels 1 -> 40). */
export const XP_PER_PROFILE_LEVEL = 5000;
export const MIN_PROFILE_LEVEL = 1;
export const MAX_PROFILE_LEVEL = 40;

export type CompetitiveRankTierGroup =
  | 'Unranked'
  | 'Silver'
  | 'Gold Nova'
  | 'Master Guardian'
  | 'Elite'
  | 'Global Elite';

export type CompetitiveIconStyle = 'svg' | 'cs2-new';

export interface CS2ProfileLevelDef {
  /** Level number (1..40) */
  level: number;
  /** Official CS2 / CS:GO Profile Rank title (e.g., "Recruit", "Private", "Corporal", ..., "Global General") */
  title: string;
  /** Base title family without tier numeral */
  family: string;
  /** Cumulative XP required to reach this level from Level 1 (0 XP at Level 1, 195,000 XP at Level 40) */
  cumulativeXpRequired: number;
  /** XP required to advance from this level to the next level (5,000 XP) */
  xpForNextLevel: number;
  /** Relative path under `csgo-rank-icons/csgo-rank-icons-main/main` */
  iconPath: string;
  /** Resolved primary local asset URL */
  iconUrl: string;
  /** Whether the player is eligible to claim a Service Medal / Prestige reset at this level */
  serviceMedalReady: boolean;
}

export interface CS2CompetitiveRankDef {
  /**
   * Skill group ID:
   * - `-1`: Rank Expired (`matchmaking/expired.svg`)
   * - `0`: Unranked (`matchmaking/none.svg` / `matchmaking/0.svg`)
   * - `1..18`: Silver I (1) through The Global Elite (18)
   */
  id: number;
  /** Short code (e.g., "S1", "SEM", "GN1", "MG1", "MGE", "DMG", "LE", "LEM", "SMFC", "GE") */
  code: string;
  /** Exact Counter-Strike 2 / CS:GO Competitive Skill Group title */
  title: string;
  /** Tier grouping for UI badge styling */
  tierGroup: CompetitiveRankTierGroup;
  /** Primary accent color hex */
  accentColor: string;
  /** Classic vector SVG path under `csgo-rank-icons-main/main` (`matchmaking/*.svg`) */
  svgPath: string;
  /** CS2 remastered PNG path under `csgo-rank-icons-main/main` (`pins-trophies/new/premier-ratings/skillgroups/*.png`) */
  cs2NewPngPath: string;
  /** Wingman 2v2 equivalent SVG path (`wingman/*.svg`) */
  wingmanSvgPath: string;
  /** Primary resolved SVG URL */
  iconUrl: string;
  /** CS2 remastered PNG URL */
  cs2NewIconUrl: string;
  /** Wingman 2v2 SVG URL */
  wingmanIconUrl: string;
}

export interface CS2DangerZoneRankDef {
  id: number;
  title: string;
  svgPath: string;
  iconUrl: string;
}

export interface CS2FaceitLevelDef {
  level: number;
  title: string;
  eloRange: string;
  accentColor: string;
  svgPath: string;
  iconUrl: string;
}

export interface CS2PremierTierDef {
  tier: number;
  title: string;
  minRating: number;
  maxRating: number;
  colorHex: string;
  badgePngPath: string;
  badgeSvgPath: string;
  iconUrl: string;
}

export interface CS2ServiceMedalDef {
  id: string;
  year: number;
  tier: number;
  tierColorName: string;
  title: string;
  pngPath: string;
  iconUrl: string;
}

export interface CS2CollectibleIconDef {
  id: string;
  title: string;
  category:
    | 'pin-s1'
    | 'pin-s2'
    | 'pin-s3'
    | 'pin-alyx'
    | 'pin-special'
    | 'operation-coin'
    | 'major-trophy'
    | 'pickem-trophy'
    | 'veteran-coin'
    | 'premier-season'
    | 'mode-logo'
    | 'map-icon';
  relativePath: string;
  iconUrl: string;
}

export function resolveCsgoRankIconUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${CSGO_RANK_ICONS_LOCAL_BASE}/${clean}`;
}

export function resolveCsgoRankIconCdnUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${CSGO_RANK_ICONS_JSDELIVR_BASE}/${clean}`;
}

export function resolveCsgoRankIconRawUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${CSGO_RANK_ICONS_GITHUB_RAW_BASE}/${clean}`;
}

/**
 * Generates a crisp inline SVG data-URI fallback badge so if an external or local image ever fails to load,
 * the UI still displays an authentic winged rank/level crest with the exact rank code or level number.
 */
export function buildRankFallbackSvgDataUri(label: string, accentColor = '#d4902c'): string {
  const safeText = label.replace(/[<>&"']/g, '').slice(0, 8).toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 58" width="108" height="58">` +
    `<polygon points="8,4 100,4 105,29 100,54 8,54 3,29" fill="#1e242d" stroke="${accentColor}" stroke-width="2.2"/>` +
    `<path d="M15 26 L38 16 L34 25 L18 32 Z" fill="${accentColor}" opacity="0.85"/>` +
    `<path d="M93 26 L70 16 L74 25 L90 32 Z" fill="${accentColor}" opacity="0.85"/>` +
    `<polygon points="54,9 69,17 65,42 54,50 43,42 39,17" fill="#131820" stroke="${accentColor}" stroke-width="1.6"/>` +
    `<text x="54" y="34" text-anchor="middle" fill="#f8fafc" font-family="Barlow Condensed,Segoe UI,sans-serif" font-weight="800" font-size="14" letter-spacing="1">${safeText}</text>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Attaches a multi-stage automatic fallback handler to an `<img>` element:
 * Local path -> jsDelivr GitHub CDN -> GitHub Raw -> Inline SVG data-URI crest.
 */
export function attachRankIconFallback(
  img: HTMLImageElement,
  relativePath: string,
  fallbackLabel: string,
  accentColor = '#d4902c'
): void {
  img.dataset.rankRelativePath = relativePath;
  img.dataset.fallbackStage = '0';
  img.src = resolveCsgoRankIconUrl(relativePath);
  img.onerror = () => {
    const stage = Number(img.dataset.fallbackStage ?? '0');
    if (stage === 0) {
      img.dataset.fallbackStage = '1';
      img.src = resolveCsgoRankIconCdnUrl(relativePath);
    } else if (stage === 1) {
      img.dataset.fallbackStage = '2';
      img.src = resolveCsgoRankIconRawUrl(relativePath);
    } else {
      img.onerror = null;
      img.src = buildRankFallbackSvgDataUri(fallbackLabel, accentColor);
    }
  };
}

/**
 * Official Counter-Strike 2 / CS:GO Profile XP Ranks (Levels 1–40).
 * Mapped 1:1 to `csgo-rank-icons/csgo-rank-icons-main/main/ranks/1.png` .. `40.png`.
 */
const RAW_CS2_PROFILE_LEVEL_TITLES: ReadonlyArray<{ level: number; title: string; family: string }> = [
  { level: 1, title: 'Recruit', family: 'Recruit' },
  { level: 2, title: 'Private', family: 'Private' },
  { level: 3, title: 'Private', family: 'Private' },
  { level: 4, title: 'Private', family: 'Private' },
  { level: 5, title: 'Corporal', family: 'Corporal' },
  { level: 6, title: 'Corporal', family: 'Corporal' },
  { level: 7, title: 'Corporal', family: 'Corporal' },
  { level: 8, title: 'Corporal', family: 'Corporal' },
  { level: 9, title: 'Sergeant', family: 'Sergeant' },
  { level: 10, title: 'Sergeant', family: 'Sergeant' },
  { level: 11, title: 'Sergeant', family: 'Sergeant' },
  { level: 12, title: 'Sergeant', family: 'Sergeant' },
  { level: 13, title: 'Master Sergeant', family: 'Master Sergeant' },
  { level: 14, title: 'Master Sergeant', family: 'Master Sergeant' },
  { level: 15, title: 'Master Sergeant', family: 'Master Sergeant' },
  { level: 16, title: 'Master Sergeant', family: 'Master Sergeant' },
  { level: 17, title: 'Sergeant Major', family: 'Sergeant Major' },
  { level: 18, title: 'Sergeant Major', family: 'Sergeant Major' },
  { level: 19, title: 'Sergeant Major', family: 'Sergeant Major' },
  { level: 20, title: 'Sergeant Major', family: 'Sergeant Major' },
  { level: 21, title: 'Lieutenant', family: 'Lieutenant' },
  { level: 22, title: 'Lieutenant', family: 'Lieutenant' },
  { level: 23, title: 'Lieutenant', family: 'Lieutenant' },
  { level: 24, title: 'Lieutenant', family: 'Lieutenant' },
  { level: 25, title: 'Captain', family: 'Captain' },
  { level: 26, title: 'Captain', family: 'Captain' },
  { level: 27, title: 'Captain', family: 'Captain' },
  { level: 28, title: 'Captain', family: 'Captain' },
  { level: 29, title: 'Major', family: 'Major' },
  { level: 30, title: 'Major', family: 'Major' },
  { level: 31, title: 'Major', family: 'Major' },
  { level: 32, title: 'Major', family: 'Major' },
  { level: 33, title: 'Colonel', family: 'Colonel' },
  { level: 34, title: 'Colonel', family: 'Colonel' },
  { level: 35, title: 'Colonel', family: 'Colonel' },
  { level: 36, title: 'Brigadier General', family: 'Brigadier General' },
  { level: 37, title: 'Major General', family: 'Major General' },
  { level: 38, title: 'Lieutenant General', family: 'Lieutenant General' },
  { level: 39, title: 'General', family: 'General' },
  { level: 40, title: 'Global General', family: 'Global General' },
];

export const CS2_PROFILE_LEVELS: ReadonlyArray<CS2ProfileLevelDef> = RAW_CS2_PROFILE_LEVEL_TITLES.map(
  ({ level, title, family }) => {
    const iconPath = `ranks/${level}.png`;
    return {
      level,
      title,
      family,
      cumulativeXpRequired: (level - 1) * XP_PER_PROFILE_LEVEL,
      xpForNextLevel: XP_PER_PROFILE_LEVEL,
      iconPath,
      iconUrl: resolveCsgoRankIconUrl(iconPath),
      serviceMedalReady: level >= MAX_PROFILE_LEVEL,
    };
  }
);

/**
 * Official Counter-Strike 2 / CS:GO Competitive Skill Group Ranks.
 * Includes Unranked (0), Rank Expired (-1), and all 18 Skill Groups:
 * Silver I (1) through The Global Elite (18).
 */
export const CS2_COMPETITIVE_RANKS: ReadonlyArray<CS2CompetitiveRankDef> = [
  {
    id: -1,
    code: 'EXP',
    title: 'Rank Expired',
    tierGroup: 'Unranked',
    accentColor: '#64748b',
    svgPath: 'matchmaking/expired.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup-expired-new.png',
    wingmanSvgPath: 'wingman/expired.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/expired.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup-expired-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/expired.svg'),
  },
  {
    id: 0,
    code: 'UNR',
    title: 'Unranked',
    tierGroup: 'Unranked',
    accentColor: '#94a3b8',
    svgPath: 'matchmaking/none.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup-none-new.png',
    wingmanSvgPath: 'wingman/none.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/none.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup-none-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/none.svg'),
  },
  {
    id: 1,
    code: 'S1',
    title: 'Silver I',
    tierGroup: 'Silver',
    accentColor: '#cbd5e1',
    svgPath: 'matchmaking/1.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup1-new.png',
    wingmanSvgPath: 'wingman/1.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/1.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup1-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/1.svg'),
  },
  {
    id: 2,
    code: 'S2',
    title: 'Silver II',
    tierGroup: 'Silver',
    accentColor: '#cbd5e1',
    svgPath: 'matchmaking/2.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup2-new.png',
    wingmanSvgPath: 'wingman/2.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/2.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup2-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/2.svg'),
  },
  {
    id: 3,
    code: 'S3',
    title: 'Silver III',
    tierGroup: 'Silver',
    accentColor: '#cbd5e1',
    svgPath: 'matchmaking/3.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup3-new.png',
    wingmanSvgPath: 'wingman/3.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/3.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup3-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/3.svg'),
  },
  {
    id: 4,
    code: 'S4',
    title: 'Silver IV',
    tierGroup: 'Silver',
    accentColor: '#cbd5e1',
    svgPath: 'matchmaking/4.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup4-new.png',
    wingmanSvgPath: 'wingman/4.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/4.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup4-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/4.svg'),
  },
  {
    id: 5,
    code: 'SE',
    title: 'Silver Elite',
    tierGroup: 'Silver',
    accentColor: '#e2e8f0',
    svgPath: 'matchmaking/5.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup5-new.png',
    wingmanSvgPath: 'wingman/5.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/5.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup5-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/5.svg'),
  },
  {
    id: 6,
    code: 'SEM',
    title: 'Silver Elite Master',
    tierGroup: 'Silver',
    accentColor: '#f1f5f9',
    svgPath: 'matchmaking/6.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup6-new.png',
    wingmanSvgPath: 'wingman/6.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/6.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup6-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/6.svg'),
  },
  {
    id: 7,
    code: 'GN1',
    title: 'Gold Nova I',
    tierGroup: 'Gold Nova',
    accentColor: '#eab308',
    svgPath: 'matchmaking/7.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup7-new.png',
    wingmanSvgPath: 'wingman/7.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/7.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup7-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/7.svg'),
  },
  {
    id: 8,
    code: 'GN2',
    title: 'Gold Nova II',
    tierGroup: 'Gold Nova',
    accentColor: '#eab308',
    svgPath: 'matchmaking/8.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup8-new.png',
    wingmanSvgPath: 'wingman/8.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/8.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup8-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/8.svg'),
  },
  {
    id: 9,
    code: 'GN3',
    title: 'Gold Nova III',
    tierGroup: 'Gold Nova',
    accentColor: '#facc15',
    svgPath: 'matchmaking/9.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup9-new.png',
    wingmanSvgPath: 'wingman/9.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/9.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup9-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/9.svg'),
  },
  {
    id: 10,
    code: 'GNM',
    title: 'Gold Nova Master',
    tierGroup: 'Gold Nova',
    accentColor: '#fde047',
    svgPath: 'matchmaking/10.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup10-new.png',
    wingmanSvgPath: 'wingman/10.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/10.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup10-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/10.svg'),
  },
  {
    id: 11,
    code: 'MG1',
    title: 'Master Guardian I',
    tierGroup: 'Master Guardian',
    accentColor: '#38bdf8',
    svgPath: 'matchmaking/11.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup11-new.png',
    wingmanSvgPath: 'wingman/11.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/11.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup11-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/11.svg'),
  },
  {
    id: 12,
    code: 'MG2',
    title: 'Master Guardian II',
    tierGroup: 'Master Guardian',
    accentColor: '#38bdf8',
    svgPath: 'matchmaking/12.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup12-new.png',
    wingmanSvgPath: 'wingman/12.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/12.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup12-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/12.svg'),
  },
  {
    id: 13,
    code: 'MGE',
    title: 'Master Guardian Elite',
    tierGroup: 'Master Guardian',
    accentColor: '#60a5fa',
    svgPath: 'matchmaking/13.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup13-new.png',
    wingmanSvgPath: 'wingman/13.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/13.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup13-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/13.svg'),
  },
  {
    id: 14,
    code: 'DMG',
    title: 'Distinguished Master Guardian',
    tierGroup: 'Master Guardian',
    accentColor: '#818cf8',
    svgPath: 'matchmaking/14.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup14-new.png',
    wingmanSvgPath: 'wingman/14.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/14.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup14-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/14.svg'),
  },
  {
    id: 15,
    code: 'LE',
    title: 'Legendary Eagle',
    tierGroup: 'Elite',
    accentColor: '#c084fc',
    svgPath: 'matchmaking/15.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup15-new.png',
    wingmanSvgPath: 'wingman/15.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/15.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup15-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/15.svg'),
  },
  {
    id: 16,
    code: 'LEM',
    title: 'Legendary Eagle Master',
    tierGroup: 'Elite',
    accentColor: '#e879f9',
    svgPath: 'matchmaking/16.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup16-new.png',
    wingmanSvgPath: 'wingman/16.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/16.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup16-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/16.svg'),
  },
  {
    id: 17,
    code: 'SMFC',
    title: 'Supreme Master First Class',
    tierGroup: 'Elite',
    accentColor: '#f43f5e',
    svgPath: 'matchmaking/17.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup17-new.png',
    wingmanSvgPath: 'wingman/17.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/17.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup17-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/17.svg'),
  },
  {
    id: 18,
    code: 'GE',
    title: 'The Global Elite',
    tierGroup: 'Global Elite',
    accentColor: '#f59e0b',
    svgPath: 'matchmaking/18.svg',
    cs2NewPngPath: 'pins-trophies/new/premier-ratings/skillgroups/skillgroup18-new.png',
    wingmanSvgPath: 'wingman/18.svg',
    iconUrl: resolveCsgoRankIconUrl('matchmaking/18.svg'),
    cs2NewIconUrl: resolveCsgoRankIconUrl(
      'pins-trophies/new/premier-ratings/skillgroups/skillgroup18-new.png'
    ),
    wingmanIconUrl: resolveCsgoRankIconUrl('wingman/18.svg'),
  },
];

/**
 * Official CS:GO / CS2 Danger Zone Skill Groups (`dangerzone/0.svg` .. `15.svg` + `expired.svg`).
 */
export const CS2_DANGERZONE_RANKS: ReadonlyArray<CS2DangerZoneRankDef> = [
  { id: -1, title: 'Rank Expired', svgPath: 'dangerzone/expired.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/expired.svg') },
  { id: 0, title: 'Unranked', svgPath: 'dangerzone/0.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/0.svg') },
  { id: 1, title: 'Lab Rat I', svgPath: 'dangerzone/1.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/1.svg') },
  { id: 2, title: 'Lab Rat II', svgPath: 'dangerzone/2.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/2.svg') },
  { id: 3, title: 'Sprinting Hare I', svgPath: 'dangerzone/3.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/3.svg') },
  { id: 4, title: 'Sprinting Hare II', svgPath: 'dangerzone/4.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/4.svg') },
  { id: 5, title: 'Wild Scout I', svgPath: 'dangerzone/5.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/5.svg') },
  { id: 6, title: 'Wild Scout II', svgPath: 'dangerzone/6.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/6.svg') },
  { id: 7, title: 'Wild Scout Elite', svgPath: 'dangerzone/7.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/7.svg') },
  { id: 8, title: 'Hunter Fox I', svgPath: 'dangerzone/8.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/8.svg') },
  { id: 9, title: 'Hunter Fox II', svgPath: 'dangerzone/9.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/9.svg') },
  { id: 10, title: 'Hunter Fox III', svgPath: 'dangerzone/10.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/10.svg') },
  { id: 11, title: 'Hunter Fox Elite', svgPath: 'dangerzone/11.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/11.svg') },
  { id: 12, title: 'Timber Wolf', svgPath: 'dangerzone/12.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/12.svg') },
  { id: 13, title: 'Ember Wolf', svgPath: 'dangerzone/13.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/13.svg') },
  { id: 14, title: 'Wildfire Wolf', svgPath: 'dangerzone/14.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/14.svg') },
  { id: 15, title: 'The Howling Alpha', svgPath: 'dangerzone/15.svg', iconUrl: resolveCsgoRankIconUrl('dangerzone/15.svg') },
];

/**
 * FACEIT Skill Levels 1–11 (`faceit/1.svg` .. `11.svg`).
 */
export const CS2_FACEIT_LEVELS: ReadonlyArray<CS2FaceitLevelDef> = [
  { level: 1, title: 'FACEIT Level 1', eloRange: '100 – 500 ELO', accentColor: '#e2e8f0', svgPath: 'faceit/1.svg', iconUrl: resolveCsgoRankIconUrl('faceit/1.svg') },
  { level: 2, title: 'FACEIT Level 2', eloRange: '501 – 750 ELO', accentColor: '#22c55e', svgPath: 'faceit/2.svg', iconUrl: resolveCsgoRankIconUrl('faceit/2.svg') },
  { level: 3, title: 'FACEIT Level 3', eloRange: '751 – 900 ELO', accentColor: '#22c55e', svgPath: 'faceit/3.svg', iconUrl: resolveCsgoRankIconUrl('faceit/3.svg') },
  { level: 4, title: 'FACEIT Level 4', eloRange: '901 – 1050 ELO', accentColor: '#eab308', svgPath: 'faceit/4.svg', iconUrl: resolveCsgoRankIconUrl('faceit/4.svg') },
  { level: 5, title: 'FACEIT Level 5', eloRange: '1051 – 1200 ELO', accentColor: '#eab308', svgPath: 'faceit/5.svg', iconUrl: resolveCsgoRankIconUrl('faceit/5.svg') },
  { level: 6, title: 'FACEIT Level 6', eloRange: '1201 – 1350 ELO', accentColor: '#eab308', svgPath: 'faceit/6.svg', iconUrl: resolveCsgoRankIconUrl('faceit/6.svg') },
  { level: 7, title: 'FACEIT Level 7', eloRange: '1351 – 1530 ELO', accentColor: '#eab308', svgPath: 'faceit/7.svg', iconUrl: resolveCsgoRankIconUrl('faceit/7.svg') },
  { level: 8, title: 'FACEIT Level 8', eloRange: '1531 – 1750 ELO', accentColor: '#f97316', svgPath: 'faceit/8.svg', iconUrl: resolveCsgoRankIconUrl('faceit/8.svg') },
  { level: 9, title: 'FACEIT Level 9', eloRange: '1751 – 2000 ELO', accentColor: '#f97316', svgPath: 'faceit/9.svg', iconUrl: resolveCsgoRankIconUrl('faceit/9.svg') },
  { level: 10, title: 'FACEIT Level 10', eloRange: '2001+ ELO', accentColor: '#ef4444', svgPath: 'faceit/10.svg', iconUrl: resolveCsgoRankIconUrl('faceit/10.svg') },
  { level: 11, title: 'FACEIT Challenger', eloRange: 'Top 1,000 Region', accentColor: '#f59e0b', svgPath: 'faceit/11.svg', iconUrl: resolveCsgoRankIconUrl('faceit/11.svg') },
];

/**
 * Counter-Strike 2 Premier CS Rating Tiers (`premier/*.svg` & `pins-trophies/new/premier-ratings/cs-rating-tiers-generated/*.png`).
 */
export const CS2_PREMIER_TIERS: ReadonlyArray<CS2PremierTierDef> = [
  {
    tier: 0,
    title: 'Unrated CS Rating',
    minRating: 0,
    maxRating: 999,
    colorHex: '#64748b',
    badgePngPath: 'premier/premier_rating_bg_large_png.png',
    badgeSvgPath: 'premier/premier_rating_bg_none.svg',
    iconUrl: resolveCsgoRankIconUrl('premier/premier_rating_bg_none.svg'),
  },
  {
    tier: 1,
    title: 'Common (1,000 – 4,999)',
    minRating: 1000,
    maxRating: 4999,
    colorHex: '#b0c3d9',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-1000-4999.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-1000-4999.png'),
  },
  {
    tier: 2,
    title: 'Uncommon (5,000 – 9,999)',
    minRating: 5000,
    maxRating: 9999,
    colorHex: '#5e98d9',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-5000-9999.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-5000-9999.png'),
  },
  {
    tier: 3,
    title: 'Rare (10,000 – 14,999)',
    minRating: 10000,
    maxRating: 14999,
    colorHex: '#4b69ff',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-10000-14999.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-10000-14999.png'),
  },
  {
    tier: 4,
    title: 'Mythical (15,000 – 19,999)',
    minRating: 15000,
    maxRating: 19999,
    colorHex: '#8847ff',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-15000-19999.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-15000-19999.png'),
  },
  {
    tier: 5,
    title: 'Legendary (20,000 – 24,999)',
    minRating: 20000,
    maxRating: 24999,
    colorHex: '#d32ce6',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-20000-24999.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-20000-24999.png'),
  },
  {
    tier: 6,
    title: 'Ancient (25,000 – 29,999)',
    minRating: 25000,
    maxRating: 29999,
    colorHex: '#eb4b4b',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-25000-29999.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-25000-29999.png'),
  },
  {
    tier: 7,
    title: 'Global Premier (30,000+)',
    minRating: 30000,
    maxRating: 99999,
    colorHex: '#ffd700',
    badgePngPath: 'pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-30000+.png',
    badgeSvgPath: 'premier/premier_rating_bg.svg',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/premier-ratings/cs-rating-tiers-generated/cs-rating-30000+.png'),
  },
];

const SERVICE_MEDAL_TIER_COLORS: Readonly<Record<number, string>> = {
  1: 'White (Tier 1)',
  2: 'Green (Tier 2)',
  3: 'Blue (Tier 3)',
  4: 'Purple (Tier 4)',
  5: 'Pink (Tier 5)',
  6: 'Red (Tier 6)',
  7: 'Black (Tier 7)',
};

const SERVICE_MEDAL_TIERS_PER_YEAR: ReadonlyArray<{ year: number; maxTier: number }> = [
  { year: 2015, maxTier: 2 },
  { year: 2016, maxTier: 7 },
  { year: 2017, maxTier: 7 },
  { year: 2018, maxTier: 6 },
  { year: 2019, maxTier: 6 },
  { year: 2020, maxTier: 6 },
  { year: 2021, maxTier: 6 },
  { year: 2022, maxTier: 6 },
  { year: 2023, maxTier: 6 },
  { year: 2024, maxTier: 6 },
  { year: 2025, maxTier: 6 },
  { year: 2026, maxTier: 6 },
];

/**
 * All 70 Official Service Medals (2015–2026) from `pins-trophies/new/service-medal/`.
 */
export const CS2_SERVICE_MEDALS: ReadonlyArray<CS2ServiceMedalDef> = SERVICE_MEDAL_TIERS_PER_YEAR.flatMap(
  ({ year, maxTier }) => {
    const list: CS2ServiceMedalDef[] = [];
    for (let tier = 1; tier <= maxTier; tier++) {
      const pngPath = `pins-trophies/new/service-medal/${year}-service-medal-level-${tier}.png`;
      list.push({
        id: `${year}-level-${tier}`,
        year,
        tier,
        tierColorName: SERVICE_MEDAL_TIER_COLORS[tier] ?? `Tier ${tier}`,
        title: `${year} Service Medal — ${SERVICE_MEDAL_TIER_COLORS[tier] ?? `Tier ${tier}`}`,
        pngPath,
        iconUrl: resolveCsgoRankIconUrl(pngPath),
      });
    }
    return list;
  }
);

/**
 * Complete Collectible Pins, Operation Coins, Major & Pick'Em Trophies, Veteran Coins, Mode Logos & Map Icons
 * mapped from `csgo-rank-icons/csgo-rank-icons-main/main`.
 */
export const CS2_COLLECTIBLE_PINS: ReadonlyArray<CS2CollectibleIconDef> = [
  // Series 1 Pins
  ...[
    ['dust-ii-pin', 'Dust II Pin'],
    ['guardian-elite-pin', 'Guardian Elite Pin'],
    ['guardian-pin', 'Guardian Pin'],
    ['inferno-pin', 'Inferno Pin'],
    ['italy-pin', 'Italy Pin'],
    ['militia-pin', 'Militia Pin'],
    ['mirage-pin', 'Mirage Pin'],
    ['nuke-pin', 'Nuke Pin'],
    ['tactics-pin', 'Tactics Pin'],
    ['train-pin', 'Train Pin'],
    ['victory-pin', 'Victory Pin'],
  ].map(([slug, title]): CS2CollectibleIconDef => ({
    id: slug,
    title,
    category: 'pin-s1',
    relativePath: `pins-trophies/pins/pin-s1/${slug}.png`,
    iconUrl: resolveCsgoRankIconUrl(`pins-trophies/pins/pin-s1/${slug}.png`),
  })),
  // Series 2 Pins
  ...[
    ['baggage-pin', 'Baggage Pin'],
    ['bloodhound-pin', 'Bloodhound Pin'],
    ['bravo-pin', 'Bravo Pin'],
    ['cache-pin', 'Cache Pin'],
    ['chroma-pin', 'Chroma Pin'],
    ['cobblestone-pin', 'Cobblestone Pin'],
    ['guardian-2-pin', 'Guardian 2 Pin'],
    ['office-pin', 'Office Pin'],
    ['overpass-pin', 'Overpass Pin'],
    ['phoenix-pin', 'Phoenix Pin'],
    ['valeria-phoenix-pin', 'Valeria Phoenix Pin'],
  ].map(([slug, title]): CS2CollectibleIconDef => ({
    id: slug,
    title,
    category: 'pin-s2',
    relativePath: `pins-trophies/pins/pin-s2/${slug}.png`,
    iconUrl: resolveCsgoRankIconUrl(`pins-trophies/pins/pin-s2/${slug}.png`),
  })),
  // Series 3 Pins
  ...[
    ['aces-high-pin', 'Aces High Pin'],
    ['brigadier-general-pin', 'Brigadier General Pin'],
    ['canals-pin', 'Canals Pin'],
    ['death-sentence-pin', 'Death Sentence Pin'],
    ['easy-peasy-pin', 'Easy Peasy Pin'],
    ['guardian-3-pin', 'Guardian 3 Pin'],
    ['howl-pin', 'Howl Pin'],
    ['hydra-pin', 'Hydra Pin'],
    ['inferno-2-pin', 'Inferno 2 Pin'],
    ['welcome-to-the-clutch-pin', 'Welcome to the Clutch Pin'],
    ['wildfire-pin', 'Wildfire Pin'],
  ].map(([slug, title]): CS2CollectibleIconDef => ({
    id: slug,
    title,
    category: 'pin-s3',
    relativePath: `pins-trophies/pins/pin-s3/${slug}.png`,
    iconUrl: resolveCsgoRankIconUrl(`pins-trophies/pins/pin-s3/${slug}.png`),
  })),
  // Half-Life: Alyx Pins
  ...[
    ['alyx-pin', 'Alyx Pin'],
    ['black-mesa-pin', 'Black Mesa Pin'],
    ['city-17-pin', 'City 17 Pin'],
    ['civil-protection-pin', 'Civil Protection Pin'],
    ['CMB-pin', 'CMB Pin'],
    ['combine-helmet-pin', 'Combine Helmet Pin'],
    ['copper-lambda-pin', 'Copper Lambda Pin'],
    [' Gordon-headcrab-glyph-pin', 'Headcrab Glyph Pin'],
    ['health-pen-pin', 'Health Pen Pin'],
    ['sustenance-pin', 'Sustenance Pin'],
    ['vortigaunt-pin', 'Vortigaunt Pin'],
    ['xen-fauna-pin', 'Xen Fauna Pin'],
  ].map(([slug, title]): CS2CollectibleIconDef => ({
    id: slug.trim(),
    title,
    category: 'pin-alyx',
    relativePath: `pins-trophies/pins/pin-salyx/${slug}.png`,
    iconUrl: resolveCsgoRankIconUrl(`pins-trophies/pins/pin-salyx/${slug}.png`),
  })),
  // Special Badges (CS:GO Badge, Loyalty Badge, Birthday Coin, Veteran Coins)
  {
    id: 'csgo-badge',
    title: 'CS:GO Global Offensive Badge',
    category: 'pin-special',
    relativePath: 'pins-trophies/new/random/csgo-badge.png',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/random/csgo-badge.png'),
  },
  {
    id: 'loyalty-badge',
    title: 'Loyalty Badge',
    category: 'pin-special',
    relativePath: 'pins-trophies/new/random/loyalty-badge.png',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/random/loyalty-badge.png'),
  },
  {
    id: '10-year-birthday-coin',
    title: '10 Year Birthday Coin',
    category: 'pin-special',
    relativePath: 'pins-trophies/new/random/10-year-birthday-coin.png',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/random/10-year-birthday-coin.png'),
  },
  {
    id: '5-year-veteran-coin',
    title: '5 Year Veteran Coin',
    category: 'veteran-coin',
    relativePath: 'pins-trophies/new/veteran-coin/5yearcoin.png',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/veteran-coin/5yearcoin.png'),
  },
  {
    id: '10-year-veteran-coin',
    title: '10 Year Veteran Coin',
    category: 'veteran-coin',
    relativePath: 'pins-trophies/new/veteran-coin/330x192.png',
    iconUrl: resolveCsgoRankIconUrl('pins-trophies/new/veteran-coin/330x192.png'),
  },
];

export const CS2_OPERATION_COINS: ReadonlyArray<CS2CollectibleIconDef> = [
  ['operation-riptide-diamond', 'Operation Riptide Diamond Coin'],
  ['operation-riptide-gold', 'Operation Riptide Gold Coin'],
  ['operation-broken-fang-diamond', 'Operation Broken Fang Diamond Coin'],
  ['operation-broken-fang-gold', 'Operation Broken Fang Gold Coin'],
  ['operation-shattered-web-diamond', 'Operation Shattered Web Diamond Coin'],
  ['operation-shattered-web-gold', 'Operation Shattered Web Gold Coin'],
  ['operation-hydra-diamond', 'Operation Hydra Diamond Coin'],
  ['operation-hydra-gold', 'Operation Hydra Gold Coin'],
  ['operation-wildfire-gold', 'Operation Wildfire Gold Coin'],
  ['operation-bloodhound-gold', 'Operation Bloodhound Gold Coin'],
  ['operation-vanguard-gold', 'Operation Vanguard Gold Coin'],
  ['operation-breakout-gold', 'Operation Breakout Gold Coin'],
  ['operation-phoenix-gold', 'Operation Phoenix Gold Coin'],
  ['operation-bravo-gold', 'Operation Bravo Gold Coin'],
  ['operation-payback-gold', 'Operation Payback Gold Coin'],
].map(([slug, title]): CS2CollectibleIconDef => ({
  id: slug,
  title,
  category: 'operation-coin',
  relativePath: `pins-trophies/new/operations/coins/${slug}.png`,
  iconUrl: resolveCsgoRankIconUrl(`pins-trophies/new/operations/coins/${slug}.png`),
}));

export const CS2_MAJOR_TROPHIES: ReadonlyArray<CS2CollectibleIconDef> = [
  ['Cs2_trophy_majors-1', 'CS2 Major Champion Trophy', 'pins-trophies/major/Cs2_trophy_majors-1.png'],
  ['Cs2_trophy_majors_finalist', 'CS2 Major Finalist Trophy', 'pins-trophies/major/Cs2_trophy_majors_finalist.png'],
  ['Blast-paris-2023-champion', 'BLAST.tv Paris 2023 Champion', 'pins-trophies/major/Blast-paris-2023-champion.png'],
  ['Pgl-antwerp-2022-champion', 'PGL Antwerp 2022 Champion', 'pins-trophies/major/Pgl-antwerp-2022-champion.png'],
  ['Pgl-stockholm-2021-champion', 'PGL Stockholm 2021 Champion', 'pins-trophies/major/Pgl-stockholm-2021-champion.png'],
  ['Starladder-berlin-2019-champion', 'StarLadder Berlin 2019 Champion', 'pins-trophies/major/Starladder-berlin-2019-champion.png'],
  ['Iem-katowice-2019-champion', 'IEM Katowice 2019 Champion', 'pins-trophies/major/Iem-katowice-2019-champion.png'],
  ['Faceit-london-2018-champion', 'FACEIT London 2018 Champion', 'pins-trophies/major/Faceit-london-2018-champion.png'],
  ['Eleague-boston-2018-champion', 'ELEAGUE Boston 2018 Champion', 'pins-trophies/major/Eleague-boston-2018-champion.png'],
  ['Pgl-krakow-2017-champion', 'PGL Krakow 2017 Champion', 'pins-trophies/major/Pgl-krakow-2017-champion.png'],
  ['Eleague-atlanta-2017-champion', 'ELEAGUE Atlanta 2017 Champion', 'pins-trophies/major/Eleague-atlanta-2017-champion.png'],
  ['Esl-one-cologne-2016-champion', 'ESL One Cologne 2016 Champion', 'pins-trophies/major/Esl-one-cologne-2016-champion.png'],
  ['Mlg-columbus-2016-champion', 'MLG Columbus 2016 Champion', 'pins-trophies/major/Mlg-columbus-2016-champion.png'],
  ['copenhagen-2024-diamond-coin', 'PGL Copenhagen 2024 Diamond Coin', 'pins-trophies/new/pickem/medals/copenhagen-2024-diamond-coin.png'],
  ['shanghai-2024-diamond-coin', 'Perfect World Shanghai 2024 Diamond Coin', 'pins-trophies/new/pickem/medals/shanghai-2024-diamond-coin.png'],
  ['austin-2025-diamond-coin', 'BLAST.tv Austin 2025 Diamond Coin', 'pins-trophies/new/pickem/medals/austin-2025-diamond-coin.png'],
  ['budapest-2025-diamond-coin', 'StarLadder Budapest 2025 Diamond Coin', 'pins-trophies/new/pickem/medals/budapest-2025-diamond-coin.png'],
  ['premier-season-one-medal', 'CS2 Premier Season One Medal', 'pins-trophies/new/premier-seasons/premier-season-one-medal.png'],
  ['s2-gold-5', 'CS2 Premier Season Two Gold Medal', 'pins-trophies/new/premier-seasons/s-2/gold-5.png'],
  ['s3-gold-5', 'CS2 Premier Season Three Gold Medal', 'pins-trophies/new/premier-seasons/s-3/gold-5.png'],
].map(([id, title, relativePath]): CS2CollectibleIconDef => ({
  id,
  title,
  category: 'major-trophy',
  relativePath,
  iconUrl: resolveCsgoRankIconUrl(relativePath),
}));

export const CS2_MODE_LOGOS: ReadonlyArray<CS2CollectibleIconDef> = [
  ['competitive', 'Competitive 5v5 Mode'],
  ['premier', 'Premier CS Rating Mode'],
  ['scrimcomp2v2', 'Wingman 2v2 Mode'],
  ['casual', 'Casual 10v10 Mode'],
  ['dm', 'Deathmatch Mode'],
  ['gungameprogressive', 'Arms Race Mode'],
  ['gungametrbomb', 'Demolition Mode'],
  ['retakes', 'Retakes Mode'],
  ['survival', 'Danger Zone Survival'],
  ['training', 'Weapons Course Training'],
  ['cooperative', 'Guardian Co-op Mode'],
  ['ct_logo', 'Counter-Terrorist Emblem'],
  ['t_logo', 'Terrorist Emblem'],
].map(([slug, title]): CS2CollectibleIconDef => ({
  id: slug,
  title,
  category: 'mode-logo',
  relativePath: `logo/${slug}.svg`,
  iconUrl: resolveCsgoRankIconUrl(`logo/${slug}.svg`),
}));

export const CS2_MAP_ICONS: ReadonlyArray<CS2CollectibleIconDef> = [
  ['de_dust2', 'Dust II', 'maps-icons/de_dust2.svg'],
  ['de_mirage', 'Mirage', 'maps-icons/de_mirage.svg'],
  ['de_inferno', 'Inferno', 'maps-icons/de_inferno.svg'],
  ['de_nuke', 'Nuke', 'maps-icons/de_nuke.svg'],
  ['de_overpass', 'Overpass', 'maps-icons/de_overpass.svg'],
  ['de_vertigo', 'Vertigo', 'maps-icons/de_vertigo.svg'],
  ['de_ancient', 'Ancient', 'maps-icons/de_ancient.svg'],
  ['de_anubis', 'Anubis', 'maps-icons/de_anubis.svg'],
  ['de_train', 'Train', 'maps-icons/de_train.svg'],
  ['de_cbble', 'Cobblestone', 'maps-icons/de_cbble.svg'],
  ['cs_office', 'Office', 'maps-icons/cs_office.svg'],
  ['cs_italy', 'Italy', 'maps-icons/cs_italy.svg'],
  ['de_cache', 'Cache', 'maps-icons/community/de_cache.svg'],
].map(([id, title, relativePath]): CS2CollectibleIconDef => ({
  id,
  title,
  category: 'map-icon',
  relativePath,
  iconUrl: resolveCsgoRankIconUrl(relativePath),
}));

/**
 * Clamp and retrieve the CS2 Profile Level definition (1..40).
 */
export function getProfileLevelDef(level: number): CS2ProfileLevelDef {
  const clamped = Math.max(MIN_PROFILE_LEVEL, Math.min(MAX_PROFILE_LEVEL, Math.floor(Number(level) || 1)));
  return CS2_PROFILE_LEVELS[clamped - 1] ?? CS2_PROFILE_LEVELS[0];
}

/**
 * Retrieve a Competitive Skill Group definition (`-1`, `0`, or `1..18`).
 */
export function getCompetitiveRankDef(rankId: number): CS2CompetitiveRankDef {
  const num = Math.floor(Number(rankId));
  const found = CS2_COMPETITIVE_RANKS.find((r) => r.id === num);
  return found ?? CS2_COMPETITIVE_RANKS.find((r) => r.id === 13) ?? CS2_COMPETITIVE_RANKS[0];
}

export function getDangerZoneRankDef(rankId: number): CS2DangerZoneRankDef {
  const num = Math.floor(Number(rankId));
  return CS2_DANGERZONE_RANKS.find((r) => r.id === num) ?? CS2_DANGERZONE_RANKS[1];
}

export function getFaceitLevelDef(level: number): CS2FaceitLevelDef {
  const clamped = Math.max(1, Math.min(11, Math.floor(Number(level) || 1)));
  return CS2_FACEIT_LEVELS[clamped - 1] ?? CS2_FACEIT_LEVELS[0];
}

export function getPremierTierForRating(rating: number): CS2PremierTierDef {
  const safe = Math.max(0, Math.floor(Number(rating) || 0));
  if (safe < 1000) return CS2_PREMIER_TIERS[0];
  for (let i = CS2_PREMIER_TIERS.length - 1; i >= 1; i--) {
    if (safe >= CS2_PREMIER_TIERS[i].minRating) {
      return CS2_PREMIER_TIERS[i];
    }
  }
  return CS2_PREMIER_TIERS[1];
}

export function getServiceMedalDef(year: number, tier: number): CS2ServiceMedalDef {
  const found = CS2_SERVICE_MEDALS.find((m) => m.year === year && m.tier === tier);
  if (found) return found;
  const fallbackYear = CS2_SERVICE_MEDALS.filter((m) => m.year === year);
  if (fallbackYear.length > 0) return fallbackYear[0];
  return CS2_SERVICE_MEDALS[CS2_SERVICE_MEDALS.length - 6]; // 2026 Tier 1
}

export function getCollectiblePinDef(pinId: string): CS2CollectibleIconDef {
  return (
    CS2_COLLECTIBLE_PINS.find((p) => p.id === pinId) ??
    CS2_OPERATION_COINS.find((p) => p.id === pinId) ??
    CS2_MAJOR_TROPHIES.find((p) => p.id === pinId) ??
    CS2_COLLECTIBLE_PINS[0]
  );
}

export interface XpProgressSummary {
  level: number;
  title: string;
  currentXp: number;
  xpForNextLevel: number;
  progressPct: number;
  cumulativeXp: number;
  serviceMedalReady: boolean;
}

/**
 * Computes current XP bar fill percentage, remaining XP, and Service Medal readiness.
 */
export function computeXpProgress(level: number, currentXp: number): XpProgressSummary {
  const def = getProfileLevelDef(level);
  const clampedXp = Math.max(0, Math.min(XP_PER_PROFILE_LEVEL, Math.floor(Number(currentXp) || 0)));
  const isMaxReady = def.level >= MAX_PROFILE_LEVEL && clampedXp >= XP_PER_PROFILE_LEVEL;
  const progressPct = isMaxReady
    ? 100
    : Math.max(0, Math.min(100, Math.round((clampedXp / XP_PER_PROFILE_LEVEL) * 100)));
  return {
    level: def.level,
    title: def.title,
    currentXp: clampedXp,
    xpForNextLevel: XP_PER_PROFILE_LEVEL,
    progressPct,
    cumulativeXp: def.cumulativeXpRequired + clampedXp,
    serviceMedalReady: def.level >= MAX_PROFILE_LEVEL,
  };
}

export interface XpMutationResult {
  level: number;
  xp: number;
  leveledUp: boolean;
  levelsGained: number;
  serviceMedalReady: boolean;
}

/**
 * Adds (or subtracts) XP across Levels 1–40 with automatic level-up / level-down carry-over.
 * At Level 40 (Global General), XP caps at 5,000 / 5,000 and flags `serviceMedalReady = true`.
 */
export function applyXpGain(currentLevel: number, currentXp: number, deltaXp: number): XpMutationResult {
  let level = Math.max(MIN_PROFILE_LEVEL, Math.min(MAX_PROFILE_LEVEL, Math.floor(Number(currentLevel) || 1)));
  let xp = Math.max(0, Math.floor(Number(currentXp) || 0)) + Math.floor(Number(deltaXp) || 0);
  const startLevel = level;

  while (xp >= XP_PER_PROFILE_LEVEL && level < MAX_PROFILE_LEVEL) {
    xp -= XP_PER_PROFILE_LEVEL;
    level += 1;
  }

  while (xp < 0 && level > MIN_PROFILE_LEVEL) {
    level -= 1;
    xp += XP_PER_PROFILE_LEVEL;
  }

  if (level >= MAX_PROFILE_LEVEL) {
    level = MAX_PROFILE_LEVEL;
    xp = Math.min(XP_PER_PROFILE_LEVEL, Math.max(0, xp));
  } else {
    xp = Math.max(0, Math.min(XP_PER_PROFILE_LEVEL - 1, xp));
  }

  return {
    level,
    xp,
    leveledUp: level > startLevel,
    levelsGained: level - startLevel,
    serviceMedalReady: level >= MAX_PROFILE_LEVEL,
  };
}

/**
 * Claims the CS2 Service Medal prestige upgrade when the player reaches Rank 40 (Global General):
 * upgrades the player's Service Medal tier (1 -> 2 -> ... -> 6/7) and resets Profile Rank to Level 1 (Recruit).
 */
export function claimServiceMedalPrestige(
  currentLevel: number,
  serviceMedalYear: number,
  serviceMedalTier: number
): {
  claimed: boolean;
  newLevel: number;
  newXp: number;
  newMedalYear: number;
  newMedalTier: number;
  medalDef: CS2ServiceMedalDef;
} {
  const year = SERVICE_MEDAL_TIERS_PER_YEAR.some((y) => y.year === serviceMedalYear)
    ? serviceMedalYear
    : 2026;
  const maxTierForYear =
    SERVICE_MEDAL_TIERS_PER_YEAR.find((y) => y.year === year)?.maxTier ?? 6;
  const curTier = Math.max(1, Math.min(maxTierForYear, Math.floor(Number(serviceMedalTier) || 1)));

  if (currentLevel < MAX_PROFILE_LEVEL) {
    return {
      claimed: false,
      newLevel: currentLevel,
      newXp: 0,
      newMedalYear: year,
      newMedalTier: curTier,
      medalDef: getServiceMedalDef(year, curTier),
    };
  }

  const nextTier = curTier < maxTierForYear ? curTier + 1 : maxTierForYear;
  return {
    claimed: true,
    newLevel: MIN_PROFILE_LEVEL,
    newXp: 0,
    newMedalYear: year,
    newMedalTier: nextTier,
    medalDef: getServiceMedalDef(year, nextTier),
  };
}
