/**
 * MatchZy 1:1 Get5 Match Configuration Schema & LiveEvents Payloads
 * Ported from third_party/matchzy/{MatchConfigJson.cs, G5API.cs, Events.cs, MatchData.cs}
 * MIT License — Pure TypeScript (zero DOM/Node/Three dependencies).
 */

export const MATCHZY_SIDE_TYPES = ['standard', 'always_knife', 'never_knife', 'random'] as const;
export type MatchZySideType = (typeof MATCHZY_SIDE_TYPES)[number];

export const MATCHZY_VETO_FIRST_VALUES = ['team1', 'team2', 'random'] as const;
export type MatchZyVetoFirst = (typeof MATCHZY_VETO_FIRST_VALUES)[number];

export type MatchZyMapSide = 'team1_ct' | 'team1_t' | 'knife';

export interface MatchZyBoolParseResult {
  ok: boolean;
  value: boolean;
}

/**
 * Get5 accepts true/false as well as 1/0 (as JSON values or strings).
 * Mirrors MatchConfigJson.TryParseBool in MatchZy.
 */
export function TryParseBool(token: unknown): MatchZyBoolParseResult {
  if (token === null || token === undefined) {
    return { ok: false, value: false };
  }
  if (typeof token === 'boolean') {
    return { ok: true, value: token };
  }
  if (typeof token === 'number') {
    if (!Number.isInteger(token) || (token !== 0 && token !== 1)) {
      return { ok: false, value: false };
    }
    return { ok: true, value: token === 1 };
  }
  if (typeof token === 'string') {
    const text = token.trim().toLowerCase();
    if (text === 'true' || text === '1') return { ok: true, value: true };
    if (text === 'false' || text === '0') return { ok: true, value: false };
    return { ok: false, value: false };
  }
  return { ok: false, value: false };
}

/**
 * A roster is either an object { "<steamid64>": "<name>" } or an array [ "<steamid64>", ... ] (strings or integer numbers).
 * Mirrors MatchConfigJson.IsValidRoster in MatchZy.
 */
export function IsValidRoster(token: unknown): boolean {
  if (token === null || token === undefined) return false;
  if (Array.isArray(token)) {
    return token.every((item) => typeof item === 'string' || (typeof item === 'number' && Number.isInteger(item)));
  }
  if (typeof token === 'object') {
    return true;
  }
  return false;
}

/**
 * Converts an array roster to the object form { "<steamid64>": "" } used by MatchZy/Get5.
 * Mirrors MatchConfigJson.NormalizeRoster in MatchZy.
 */
export function NormalizeRoster(token: unknown): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (token === null || token === undefined) return normalized;

  if (Array.isArray(token)) {
    for (const item of token) {
      if (typeof item !== 'string' && typeof item !== 'number') continue;
      const steamId = String(item).trim();
      if (steamId !== '' && !(steamId in normalized)) {
        normalized[steamId] = '';
      }
    }
    return normalized;
  }

  if (typeof token === 'object') {
    const obj = token as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      const steamId = k.trim();
      if (steamId === '') continue;
      normalized[steamId] = typeof v === 'string' ? v : v == null ? '' : String(v);
    }
  }
  return normalized;
}

/**
 * Resolves "random" veto_first into "team1" or "team2".
 * Mirrors MatchConfigJson.ResolveVetoFirst in MatchZy.
 */
export function resolveVetoFirst(value?: string | null, rng: () => number = Math.random): 'team1' | 'team2' {
  const clean = (value ?? 'team1').trim().toLowerCase();
  if (clean === 'team2') return 'team2';
  if (clean === 'random') return rng() < 0.5 ? 'team1' : 'team2';
  return 'team1';
}

export interface MatchZyGet5TeamConfig {
  id: string;
  name: string;
  tag?: string;
  flag?: string;
  players: Record<string, string>;
  coaches?: Record<string, string>;
}

export interface MatchZyGet5Config {
  matchid: number;
  num_maps: number;
  players_per_team: number;
  min_players_to_ready: number;
  min_spectators_to_ready: number;
  skip_veto: boolean;
  side_type: MatchZySideType;
  veto_first: 'team1' | 'team2';
  maplist: string[];
  map_sides: MatchZyMapSide[];
  series_can_clinch: boolean;
  scrim: boolean;
  wingman: boolean;
  team1: MatchZyGet5TeamConfig;
  team2: MatchZyGet5TeamConfig;
  spectators: Record<string, string>;
  cvars: Record<string, string>;
}

function parseBoolField(raw: Record<string, unknown>, key: string, fallback: boolean): boolean {
  if (!(key in raw) || raw[key] === undefined) return fallback;
  const parsed = TryParseBool(raw[key]);
  if (!parsed.ok) {
    throw new Error(`Invalid boolean value for Get5 config field "${key}"`);
  }
  return parsed.value;
}

function parseTeamBlock(rawTeam: unknown, defaultId: string, defaultName: string): MatchZyGet5TeamConfig {
  if (!rawTeam || typeof rawTeam !== 'object' || Array.isArray(rawTeam)) {
    return { id: defaultId, name: defaultName, players: {} };
  }
  const obj = rawTeam as Record<string, unknown>;
  const playersToken = obj.players ?? {};
  if (!IsValidRoster(playersToken)) {
    throw new Error(`Invalid Get5 roster for team "${String(obj.name ?? defaultName)}"`);
  }
  const coachesToken = obj.coaches;
  if (coachesToken !== undefined && !IsValidRoster(coachesToken)) {
    throw new Error(`Invalid Get5 coaches roster for team "${String(obj.name ?? defaultName)}"`);
  }
  return {
    id: typeof obj.id === 'string' && obj.id.trim() !== '' ? obj.id.trim() : defaultId,
    name: typeof obj.name === 'string' && obj.name.trim() !== '' ? obj.name.trim() : defaultName,
    tag: typeof obj.tag === 'string' ? obj.tag : undefined,
    flag: typeof obj.flag === 'string' ? obj.flag : undefined,
    players: NormalizeRoster(playersToken),
    coaches: coachesToken !== undefined ? NormalizeRoster(coachesToken) : undefined,
  };
}

/**
 * Parses and normalizes a Get5/MatchZy JSON match configuration.
 */
export function parseMatchZyGet5Config(
  rawInput: unknown,
  rng: () => number = Math.random
): MatchZyGet5Config {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    throw new Error('MatchZy Get5 config must be a JSON object.');
  }
  const raw = rawInput as Record<string, unknown>;

  const rawMaplist = Array.isArray(raw.maplist)
    ? raw.maplist.map((m) => String(m).trim()).filter((m) => m.length > 0)
    : [];
  if (rawMaplist.length === 0) {
    throw new Error('MatchZy Get5 config requires a non-empty "maplist" array.');
  }

  const rawSideType = typeof raw.side_type === 'string' ? raw.side_type.trim().toLowerCase() : 'standard';
  const side_type: MatchZySideType = (MATCHZY_SIDE_TYPES as readonly string[]).includes(rawSideType)
    ? (rawSideType as MatchZySideType)
    : 'standard';

  const spectatorsToken = raw.spectators ?? {};
  if (!IsValidRoster(spectatorsToken)) {
    throw new Error('Invalid Get5 spectators roster.');
  }

  const rawMapSides = Array.isArray(raw.map_sides)
    ? raw.map_sides
        .map((s) => String(s).trim().toLowerCase())
        .filter((s): s is MatchZyMapSide => s === 'team1_ct' || s === 'team1_t' || s === 'knife')
    : [];

  const cvars: Record<string, string> = {};
  if (raw.cvars && typeof raw.cvars === 'object' && !Array.isArray(raw.cvars)) {
    for (const [k, v] of Object.entries(raw.cvars as Record<string, unknown>)) {
      cvars[k] = v == null ? '' : String(v);
    }
  }

  const numMaps =
    typeof raw.num_maps === 'number' && Number.isFinite(raw.num_maps) && raw.num_maps > 0
      ? Math.floor(raw.num_maps)
      : rawMaplist.length;

  const matchidRaw = raw.matchid ?? raw.match_id ?? 1;
  const matchid = typeof matchidRaw === 'number' ? matchidRaw : Number(matchidRaw) || 1;

  const playersPerTeam =
    typeof raw.players_per_team === 'number' && raw.players_per_team > 0
      ? Math.floor(raw.players_per_team)
      : 5;

  const minPlayersToReady =
    typeof raw.min_players_to_ready === 'number' && raw.min_players_to_ready >= 0
      ? Math.floor(raw.min_players_to_ready)
      : playersPerTeam * 2;

  const minSpectatorsToReady =
    typeof raw.min_spectators_to_ready === 'number' && raw.min_spectators_to_ready >= 0
      ? Math.floor(raw.min_spectators_to_ready)
      : 0;

  return {
    matchid,
    num_maps: numMaps,
    players_per_team: playersPerTeam,
    min_players_to_ready: minPlayersToReady,
    min_spectators_to_ready: minSpectatorsToReady,
    skip_veto: parseBoolField(raw, 'skip_veto', true),
    side_type,
    veto_first: resolveVetoFirst(typeof raw.veto_first === 'string' ? raw.veto_first : 'team1', rng),
    maplist: rawMaplist,
    map_sides: rawMapSides,
    series_can_clinch: parseBoolField(raw, 'series_can_clinch', true),
    scrim: parseBoolField(raw, 'scrim', false),
    wingman: parseBoolField(raw, 'wingman', false),
    team1: parseTeamBlock(raw.team1, 'team1', 'Vanguard'),
    team2: parseTeamBlock(raw.team2, 'team2', 'Syndicate'),
    spectators: NormalizeRoster(spectatorsToken),
    cvars,
  };
}

// ── Get5 LiveEvents Payloads (Events.cs / MatchData.cs) ────────────────────────

export interface MatchZyTeamWrapper {
  id: string;
  name: string;
}

export interface MatchZyWinner {
  side: 'ct' | 't' | string;
  team: 'team1' | 'team2' | string;
}

export interface MatchZyPlayerStats {
  kills: number;
  deaths: number;
  assists: number;
  flash_assists: number;
  team_kills: number;
  suicides: number;
  damage: number;
  utility_damage: number;
  enemies_flashed: number;
  friendlies_flashed: number;
  knife_kills: number;
  headshot_kills: number;
  rounds_played: number;
  bomb_plants: number;
  bomb_defuses: number;
  '1k': number;
  '2k': number;
  '3k': number;
  '4k': number;
  '5k': number;
  '1v1': number;
  '1v2': number;
  '1v3': number;
  '1v4': number;
  '1v5': number;
  first_kills_t: number;
  first_kills_ct: number;
  first_deaths_t: number;
  first_deaths_ct: number;
  trade_kills: number;
  kast: number;
  score: number;
  mvp: number;
}

export interface MatchZyStatsPlayer {
  steamid: string;
  name: string;
  stats: Partial<MatchZyPlayerStats>;
}

export interface MatchZyStatsTeam extends MatchZyTeamWrapper {
  series_score: number;
  score: number;
  score_ct: number;
  score_t: number;
  players: MatchZyStatsPlayer[];
}

export interface MatchZySeriesStartedEvent {
  event: 'series_start';
  matchid: number;
  team1: MatchZyTeamWrapper;
  team2: MatchZyTeamWrapper;
  num_maps: number;
}

export interface MatchZyGoingLiveEvent {
  event: 'going_live';
  matchid: number;
  map_number: number;
}

export interface MatchZyRoundEndedEvent {
  event: 'round_end';
  matchid: number;
  map_number: number;
  round_number: number;
  round_time: number;
  reason: number;
  winner: MatchZyWinner;
  team1: MatchZyStatsTeam;
  team2: MatchZyStatsTeam;
}

export interface MatchZyMapResultEvent {
  event: 'map_result';
  matchid: number;
  map_number: number;
  winner: MatchZyWinner;
  team1: MatchZyStatsTeam;
  team2: MatchZyStatsTeam;
}

export type MatchZyLiveEvent =
  | MatchZySeriesStartedEvent
  | MatchZyGoingLiveEvent
  | MatchZyRoundEndedEvent
  | MatchZyMapResultEvent;
