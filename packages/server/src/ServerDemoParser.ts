import * as fs from 'node:fs';
import {
  parseHeader as nativeParseHeader,
  parseEvent as nativeParseEvent,
  parseEvents as nativeParseEvents,
  parseTicks as nativeParseTicks,
  parseGrenades as nativeParseGrenades,
  parsePlayerInfo as nativeParsePlayerInfo,
  type WantedPropState,
} from '@laihoe/demoparser2';

export const SOURCE2_DEMO_MAGIC = 'PBDEMS2';

export type DemoInputSource = string | Buffer | Uint8Array;

export interface DemoHeaderInfo {
  map_name?: string;
  server_name?: string;
  client_name?: string;
  game_directory?: string;
  demo_version_name?: string;
  demo_version_guid?: string;
  network_protocol?: number;
  build_num?: number;
  [key: string]: unknown;
}

export interface DemoPlayerInfoEntry {
  name?: string;
  steamid?: string;
  team_number?: number;
  [key: string]: unknown;
}

export interface DemoGrenadeEntry {
  entity_id?: number;
  grenade_type?: string;
  tick?: number;
  x?: number;
  y?: number;
  z?: number;
  [key: string]: unknown;
}

/**
 * Validates that a buffer or demo file begins with Valve's Source 2 `PBDEMS2` magic header
 * before handing it off to `@laihoe/demoparser2` native Rust bindings.
 */
export function assertValidSource2Demo(input: DemoInputSource): string | Buffer {
  if (typeof input === 'string') {
    if (!fs.existsSync(input)) {
      throw new Error(`Demo file not found: ${input}`);
    }
    const fd = fs.openSync(input, 'r');
    try {
      const headerBuf = Buffer.alloc(8);
      const bytesRead = fs.readSync(fd, headerBuf, 0, 8, 0);
      if (bytesRead < SOURCE2_DEMO_MAGIC.length || headerBuf.subarray(0, 7).toString('ascii') !== SOURCE2_DEMO_MAGIC) {
        throw new Error(`Invalid Source 2 demo header in "${input}": expected ${SOURCE2_DEMO_MAGIC}`);
      }
    } finally {
      fs.closeSync(fd);
    }
    return input;
  }

  const buf = Buffer.isBuffer(input)
    ? input
    : Buffer.from(input.buffer, input.byteOffset, input.byteLength);

  if (buf.length < SOURCE2_DEMO_MAGIC.length || buf.subarray(0, 7).toString('ascii') !== SOURCE2_DEMO_MAGIC) {
    throw new Error(`Invalid Source 2 demo header: expected ${SOURCE2_DEMO_MAGIC} magic`);
  }
  return buf;
}

export function isValidSource2DemoHeader(buf: Uint8Array | Buffer): boolean {
  if (buf.byteLength < SOURCE2_DEMO_MAGIC.length) return false;
  const view = Buffer.isBuffer(buf)
    ? buf
    : Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  return view.subarray(0, 7).toString('ascii') === SOURCE2_DEMO_MAGIC;
}

export function parseHeader(input: DemoInputSource): DemoHeaderInfo {
  const validated = assertValidSource2Demo(input);
  return nativeParseHeader(validated) as DemoHeaderInfo;
}

export function parseEvent(
  input: DemoInputSource,
  eventName: string,
  playerExtra?: Array<string> | null,
  otherExtra?: Array<string> | null,
  gameEventListBytes?: Buffer | null
): Record<string, unknown>[] {
  const validated = assertValidSource2Demo(input);
  return nativeParseEvent(validated, eventName, playerExtra, otherExtra, gameEventListBytes) as Record<
    string,
    unknown
  >[];
}

export function parseEvents(
  input: DemoInputSource,
  eventNames?: Array<string> | null,
  playerExtra?: Array<string> | null,
  otherExtra?: Array<string> | null,
  gameEventListBytes?: Buffer | null
): Record<string, unknown>[] {
  const validated = assertValidSource2Demo(input);
  return nativeParseEvents(validated, eventNames, playerExtra, otherExtra, gameEventListBytes) as Record<
    string,
    unknown
  >[];
}

export function parseTicks(
  input: DemoInputSource,
  wantedProps: Array<string>,
  wantedTicks?: Array<number> | null,
  wantedPlayers?: Array<string> | null,
  structOfArrays?: boolean | null,
  orderBySteamid?: boolean | null,
  propStates?: Array<WantedPropState> | null
): Record<string, unknown>[] {
  const validated = assertValidSource2Demo(input);
  return nativeParseTicks(
    validated,
    wantedProps,
    wantedTicks,
    wantedPlayers,
    structOfArrays,
    orderBySteamid,
    propStates
  ) as Record<string, unknown>[];
}

export function parseGrenades(
  input: DemoInputSource,
  extra?: Array<string> | null,
  grenades?: boolean | null
): DemoGrenadeEntry[] {
  const validated = assertValidSource2Demo(input);
  return nativeParseGrenades(validated, extra, grenades) as DemoGrenadeEntry[];
}

export function parsePlayerInfo(input: DemoInputSource): DemoPlayerInfoEntry[] {
  const validated = assertValidSource2Demo(input);
  return nativeParsePlayerInfo(validated) as DemoPlayerInfoEntry[];
}

export class ServerDemoParser {
  public parseHeader(input: DemoInputSource): DemoHeaderInfo {
    return parseHeader(input);
  }

  public parseEvent(
    input: DemoInputSource,
    eventName: string,
    playerExtra?: Array<string> | null,
    otherExtra?: Array<string> | null,
    gameEventListBytes?: Buffer | null
  ): Record<string, unknown>[] {
    return parseEvent(input, eventName, playerExtra, otherExtra, gameEventListBytes);
  }

  public parseEvents(
    input: DemoInputSource,
    eventNames?: Array<string> | null,
    playerExtra?: Array<string> | null,
    otherExtra?: Array<string> | null,
    gameEventListBytes?: Buffer | null
  ): Record<string, unknown>[] {
    return parseEvents(input, eventNames, playerExtra, otherExtra, gameEventListBytes);
  }

  public parseTicks(
    input: DemoInputSource,
    wantedProps: Array<string>,
    wantedTicks?: Array<number> | null,
    wantedPlayers?: Array<string> | null,
    structOfArrays?: boolean | null,
    orderBySteamid?: boolean | null,
    propStates?: Array<WantedPropState> | null
  ): Record<string, unknown>[] {
    return parseTicks(
      input,
      wantedProps,
      wantedTicks,
      wantedPlayers,
      structOfArrays,
      orderBySteamid,
      propStates
    );
  }

  public parseGrenades(
    input: DemoInputSource,
    extra?: Array<string> | null,
    grenades?: boolean | null
  ): DemoGrenadeEntry[] {
    return parseGrenades(input, extra, grenades);
  }

  public parsePlayerInfo(input: DemoInputSource): DemoPlayerInfoEntry[] {
    return parsePlayerInfo(input);
  }
}
