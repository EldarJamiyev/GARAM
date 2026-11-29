import type { ActiveMapId } from '../core/SettingsStore.js';

export interface PublicLobbyEntry {
  room: string;
  name: string;
  mode: 'competitive' | 'casual' | 'deathmatch';
  map: string;
  players: number;
  capacity: number;
  teams: { Vanguard: number; Syndicate: number };
  phase: string;
  persistent?: boolean;
  bots?: number;
}

const CUSTOM_SERVERS_KEY = 'garam_custom_servers_v1';

/**
 * Normalizes a user-entered host/URL (`localhost:2567`, `http://...`, `wss://...`)
 * into a WebSocket endpoint, ported from cs2go custom-servers.ts.
 */
export function normalizeServerUrl(
  input: string,
  secure = typeof window !== 'undefined' && window.location?.protocol === 'https:'
): { url: string } | { error: string } {
  let text = input.trim();
  if (!text) return { error: 'Enter a server address.' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const local = /^(localhost|127\.|\[::1\])/i.test(text);
    text = `${local ? 'ws' : 'wss'}://${text}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return { error: 'That is not a valid server address.' };
  }

  if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
  else if (parsed.protocol === 'http:') parsed.protocol = 'ws:';

  if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') {
    return { error: 'Server addresses must use ws://, wss://, http://, or https://.' };
  }
  if (parsed.username || parsed.password) {
    return { error: 'Server addresses cannot include a login.' };
  }
  if (secure && parsed.protocol === 'ws:' && !/^(localhost|127\.|\[::1\])/.test(parsed.hostname)) {
    return { error: 'This page requires wss:// or https:// for remote servers.' };
  }

  parsed.search = '';
  parsed.hash = '';
  return { url: parsed.toString().replace(/\/$/, '') };
}

export function isValidPublicLobby(value: unknown): value is PublicLobbyEntry {
  if (!value || typeof value !== 'object') return false;
  const lobby = value as PublicLobbyEntry;
  return (
    typeof lobby.room === 'string' &&
    lobby.room.length >= 3 &&
    lobby.room.length <= 32 &&
    typeof lobby.name === 'string' &&
    lobby.name.length <= 64 &&
    (lobby.mode === 'competitive' || lobby.mode === 'casual' || lobby.mode === 'deathmatch') &&
    typeof lobby.map === 'string' &&
    Number.isInteger(lobby.players) &&
    Number.isInteger(lobby.capacity) &&
    lobby.players >= 0 &&
    lobby.capacity > 0 &&
    lobby.capacity <= 20 &&
    lobby.players <= lobby.capacity
  );
}

export function loadSavedCustomServers(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = JSON.parse(localStorage.getItem(CUSTOM_SERVERS_KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === 'string').slice(0, 12)
      : [];
  } catch {
    return [];
  }
}

export function saveCustomServer(wsUrl: string): string[] {
  const existing = loadSavedCustomServers().filter((u) => u !== wsUrl);
  const next = [wsUrl, ...existing].slice(0, 12);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_SERVERS_KEY, JSON.stringify(next));
    }
  } catch {
    // Session-only fallback
  }
  return next;
}

export async function fetchPublicLobbies(
  wsServerUrl: string,
  signal?: AbortSignal
): Promise<PublicLobbyEntry[]> {
  const normalized = normalizeServerUrl(wsServerUrl, false);
  if ('error' in normalized) {
    throw new Error(normalized.error);
  }
  const url = new URL(normalized.url);
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
  url.pathname = '/lobbies';
  url.search = '';
  url.hash = '';

  const resp = await fetch(url.toString(), { signal });
  if (resp.status === 404) {
    throw new Error('Server does not expose /lobbies yet. Enter PIN or Deploy directly.');
  }
  if (!resp.ok) {
    throw new Error(`Lobby server returned HTTP ${resp.status}.`);
  }
  const body = (await resp.json()) as { version?: number; lobbies?: unknown[] };
  if (
    body.version !== 17 ||
    !Array.isArray(body.lobbies) ||
    body.lobbies.length > 128 ||
    !body.lobbies.every(isValidPublicLobby)
  ) {
    throw new Error('Incompatible lobby directory response.');
  }
  return body.lobbies;
}

export function mapDisplayLabel(mapId: string): string {
  const mapLabels: Partial<Record<ActiveMapId, string>> = {
    de_dust2: 'Dust II',
    cs_office: 'Office',
    de_nuke: 'Nuke',
    de_inferno: 'Inferno',
    fy_snow: 'Fy Snow',
    de_mirage: 'Mirage (CS2)',
    de_vertigo: 'Vertigo (CS2)',
    de_cache: 'Cache (CS2)',
    cs2_dust2: 'Dust II (CS2)',
    cs2_inferno: 'Inferno (CS2)',
    cs2_nuke: 'Nuke (CS2)',
  };
  return mapLabels[mapId as ActiveMapId] ?? mapId.toUpperCase();
}
