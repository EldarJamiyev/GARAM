import {
  DemoReader,
  EntityMode,
  SmokeDensitySimulation,
  VOXEL_WORLD_SIZE,
  blobDemoSource,
  type SmokeDensitySnapshot,
  type SmokeVoxelFrame,
} from 'cs2parser/browser';
import type { ReplayActorFrame, ReplayBookmark, ReplayTickFrame } from '@garam/shared';

export const SOURCE2_DEM_MAGIC = 'PBDEMS2';
export const SOURCE2_INCHES_TO_METERS = 0.0254;
export const SOURCE2_VOXEL_SIZE_METERS = VOXEL_WORLD_SIZE * SOURCE2_INCHES_TO_METERS;

export interface BrowserDemHeaderSummary {
  magic: string;
  mapName: string;
  serverName: string;
  clientName: string;
  gameDirectory: string;
  buildNum: number;
  demoVersionName: string;
}

export interface BrowserDemEventRecord {
  tick: number;
  name: string;
  data: Record<string, unknown>;
}

export interface BrowserDemSmokeSnapshot {
  tick: number;
  origin: { x: number; y: number; z: number };
  voxelCount: number;
  voxelWorldSizeMeters: number;
}

export interface ParsedBrowserDem {
  header: BrowserDemHeaderSummary;
  mapId: string;
  tickRate: number;
  frames: ReplayTickFrame[];
  bookmarks: ReplayBookmark[];
  events: BrowserDemEventRecord[];
  smokeSnapshots: BrowserDemSmokeSnapshot[];
}

export type BrowserDemInput = ArrayBuffer | Uint8Array | Blob;

function toMeters(pos: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  return {
    x: Number((pos.x * SOURCE2_INCHES_TO_METERS).toFixed(3)),
    y: Number((pos.z * SOURCE2_INCHES_TO_METERS).toFixed(3)),
    z: Number((-pos.y * SOURCE2_INCHES_TO_METERS).toFixed(3)),
  };
}

export function isValidSource2DemBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < SOURCE2_DEM_MAGIC.length) return false;
  let header = '';
  for (let i = 0; i < SOURCE2_DEM_MAGIC.length; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header === SOURCE2_DEM_MAGIC;
}

async function normalizeInputBytes(input: BrowserDemInput): Promise<{ bytes: Uint8Array; blob: Blob | null }> {
  if (input instanceof Blob) {
    const ab = await input.arrayBuffer();
    return { bytes: new Uint8Array(ab), blob: input };
  }
  if (input instanceof ArrayBuffer) {
    return { bytes: new Uint8Array(input), blob: null };
  }
  return { bytes: input, blob: null };
}

/**
 * Browser-native CS2 `.dem` & Source 2 voxel smoke reader powered by `cs2parser/browser`.
 * Validates Source 2 `PBDEMS2` headers cleanly before delegating to WASM Snappy & entity decoders.
 */
export class BrowserDemParser {
  public readonly voxelWorldSizeUnits = VOXEL_WORLD_SIZE;
  public readonly voxelWorldSizeMeters = SOURCE2_VOXEL_SIZE_METERS;

  public async inspectHeader(input: BrowserDemInput): Promise<BrowserDemHeaderSummary> {
    const { bytes, blob } = await normalizeInputBytes(input);
    if (!isValidSource2DemBytes(bytes)) {
      throw new Error(`Invalid CS2 .dem file: expected "${SOURCE2_DEM_MAGIC}" header`);
    }

    const header = await DemoReader.parseHeaderAsync(blob ?? bytes);
    if (!header) {
      throw new Error('Failed to decode CDemoFileHeader from .dem buffer');
    }

    return {
      magic: header.demo_file_stamp ?? SOURCE2_DEM_MAGIC,
      mapName: header.map_name ?? 'de_dust2',
      serverName: header.server_name ?? '',
      clientName: header.client_name ?? '',
      gameDirectory: header.game_directory ?? 'csgo',
      buildNum: header.build_num ?? 0,
      demoVersionName: header.demo_version_name ?? '',
    };
  }

  public createSmokeSimulation(
    origin: readonly [number, number, number] = [0, 0, 0]
  ): SmokeDensitySimulation {
    return new SmokeDensitySimulation(origin);
  }

  public stepSmokeSimulation(
    sim: SmokeDensitySimulation,
    frame: SmokeVoxelFrame
  ): SmokeDensitySnapshot {
    sim.step(frame);
    return sim.snapshot();
  }

  public async parseDemoBuffer(
    input: BrowserDemInput,
    options: { sampleEveryTicks?: number; maxFrames?: number } = {}
  ): Promise<ParsedBrowserDem> {
    const { bytes, blob } = await normalizeInputBytes(input);
    const header = await this.inspectHeader(bytes);
    const sampleEveryTicks = Math.max(1, options.sampleEveryTicks ?? 8);
    const maxFrames = Math.max(1, options.maxFrames ?? 4096);

    const reader = new DemoReader({ entities: EntityMode.GAMEPLAY });
    const frames: ReplayTickFrame[] = [];
    const bookmarks: ReplayBookmark[] = [];
    const events: BrowserDemEventRecord[] = [];
    const smokeSnapshots: BrowserDemSmokeSnapshot[] = [];

    let roundNumber = 1;
    let tickRate = 64;

    reader.on('serverinfo', (info) => {
      if (typeof info.tick_interval === 'number' && info.tick_interval > 0) {
        tickRate = Math.round(1 / info.tick_interval);
      }
    });

    reader.gameEvents.on('round_start', () => {
      roundNumber++;
      bookmarks.push({
        tick: reader.currentTick,
        round: roundNumber,
        kind: 'round_start',
        label: `Round ${roundNumber}`,
      });
    });

    reader.gameEvents.on('player_death', (ev) => {
      const data = ev as unknown as Record<string, unknown>;
      events.push({ tick: reader.currentTick, name: 'player_death', data });
      bookmarks.push({
        tick: reader.currentTick,
        round: roundNumber,
        kind: 'kill',
        label: `Kill @ tick ${reader.currentTick}`,
      });
    });

    reader.gameEvents.on('bomb_planted', (ev) => {
      events.push({
        tick: reader.currentTick,
        name: 'bomb_planted',
        data: ev as unknown as Record<string, unknown>,
      });
      bookmarks.push({
        tick: reader.currentTick,
        round: roundNumber,
        kind: 'bomb_plant',
        label: `Bomb Planted`,
      });
    });

    reader.gameEvents.on('bomb_defused', (ev) => {
      events.push({
        tick: reader.currentTick,
        name: 'bomb_defused',
        data: ev as unknown as Record<string, unknown>,
      });
      bookmarks.push({
        tick: reader.currentTick,
        round: roundNumber,
        kind: 'bomb_defuse',
        label: `Bomb Defused`,
      });
    });

    reader.on('tickend', (tick) => {
      if (frames.length >= maxFrames || tick % sampleEveryTicks !== 0) return;

      const actors: ReplayActorFrame[] = [];
      for (const player of reader.playerControllers) {
        if (!player.isConnected || player.isHLTV) continue;
        const pos = player.position;
        if (!pos) continue;
        const team = player.teamNumber === 3 ? 'Vanguard' : 'Syndicate';
        const yawDeg = player.pawn?.eyeAngles?.yaw ?? 0;
        const pitchDeg = player.pawn?.eyeAngles?.pitch ?? 0;
        actors.push({
          id: player.steamId || player.name || `slot_${player.userSlot}`,
          team,
          pos: toMeters(pos),
          yaw: ((yawDeg - 90) * Math.PI) / 180,
          pitch: (-pitchDeg * Math.PI) / 180,
          hp: player.isAlive ? Math.max(1, player.health) : 0,
          weaponId: 'garam-47',
        });
      }

      if (actors.length > 0) {
        frames.push({
          tick,
          round: roundNumber,
          timeSec: Number((tick / Math.max(1, tickRate)).toFixed(2)),
          actors,
        });
      }

      for (const smoke of reader.smokes) {
        if (!smoke.hasVoxelData || !smoke.detonationPos) continue;
        smokeSnapshots.push({
          tick,
          origin: toMeters(smoke.detonationPos),
          voxelCount: smoke.voxelCount,
          voxelWorldSizeMeters: this.voxelWorldSizeMeters,
        });
      }
    });

    const source = blob ? blobDemoSource(blob) : bytes;
    await reader.parseDemo(source);

    return {
      header,
      mapId: header.mapName || 'de_dust2',
      tickRate,
      frames,
      bookmarks,
      events,
      smokeSnapshots,
    };
  }
}
