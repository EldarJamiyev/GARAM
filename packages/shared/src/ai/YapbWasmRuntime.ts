import type { MapBlockCollider, Vec3 } from '../maps/DeCitadelData.js';
import type { NavNode } from '../maps/TacticalNavGraph.js';
import {
  hasLineOfSight,
  intersectRayAABBInto,
  type MutableRayAABBHit,
  type Ray,
  type SmokeOccluder,
} from '../physics/RaycastEngine.js';
import type { SpatialGrid } from '../physics/SpatialGrid.js';
import type { BotDifficulty } from './BotProfiles.js';
import type { TeamSide } from './NavigationEngine.js';

/**
 * 68-byte C ABI command struct returned by `yapb_get_bot_command`:
 * 6x f32 (24 bytes) + 11x i32 (44 bytes) = 68 bytes.
 */
export const BOT_WASM_COMMAND_BYTES = 68;

export const YAPB_BUTTON = {
  ATTACK: 1 << 0,
  JUMP: 1 << 1,
  DUCK: 1 << 2,
  FORWARD: 1 << 3,
  BACK: 1 << 4,
  USE: 1 << 5,
  CANCEL: 1 << 6,
  LEFT: 1 << 7,
  RIGHT: 1 << 8,
  MOVELEFT: 1 << 9,
  MOVERIGHT: 1 << 10,
  ATTACK2: 1 << 11,
  RUN: 1 << 12,
  RELOAD: 1 << 13,
  ALT1: 1 << 14,
  SCORE: 1 << 15,
} as const;

export interface BotWasmCommand {
  moveForward: number;
  moveStrafe: number;
  wishDirX: number;
  wishDirZ: number;
  aimYawRad: number;
  aimPitchRad: number;
  buttons: number;
  targetSlot: number;
  goalNodeId: number;
  currentNodeId: number;
  buyWeaponId: number;
  isShooting: number;
  isReloading: number;
  isDucking: number;
  isJumping: number;
  hasLosToTarget: number;
  taskId: number;
  goalNodeKey: string | null;
  currentNodeKey: string | null;
}

export interface YapbHostEnvironment {
  blocks: readonly MapBlockCollider[];
  spatialGrid?: SpatialGrid;
  activeSmokes: readonly SmokeOccluder[];
  onStdout?: (text: string) => void;
}

export interface YapbPlayerSyncInput {
  alive: boolean;
  team: TeamSide;
  position: Vec3;
  velocity: Vec3;
  yawRad: number;
  pitchRad: number;
  health: number;
  armor: number;
  activeWeaponId: string;
  clip: number;
  reserve: number;
  cash: number;
  isBot: boolean;
  difficulty: BotDifficulty;
  isCrouching?: boolean;
}

interface SyncedPlayerRecord {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  isCrouching: boolean;
}

interface WasmMemoryLike {
  readonly buffer: ArrayBuffer;
}

interface WasmInstanceLike {
  readonly exports: Record<string, unknown>;
}

interface WasmGlobalApi {
  instantiate(
    bytes: Uint8Array | ArrayBuffer,
    imports: Record<string, Record<string, unknown>>
  ): Promise<{ instance: WasmInstanceLike }>;
}

interface YapbWasmExports {
  memory: WasmMemoryLike;
  _initialize?: () => void;
  yapb_alloc: (size: number) => number;
  yapb_free: (ptr: number) => void;
  yapb_init: (maxClients: number, difficulty: number) => number;
  yapb_reset_map: (mapNamePtr: number) => void;
  yapb_add_nav_node: (
    id: number,
    gx: number,
    gy: number,
    gz: number,
    flags: number,
    radiusMeters: number
  ) => void;
  yapb_connect_nav: (fromId: number, toId: number, flags: number, distanceMeters: number) => void;
  yapb_finalize_nav: () => void;
  yapb_update_smoke_sphere: (
    id: number,
    gx: number,
    gy: number,
    gz: number,
    radiusMeters: number
  ) => void;
  yapb_clear_smokes: () => void;
  yapb_set_player_state: (
    slot: number,
    alive: number,
    team: number,
    gx: number,
    gy: number,
    gz: number,
    gvx: number,
    gvy: number,
    gvz: number,
    garamYawRad: number,
    garamPitchRad: number,
    health: number,
    armor: number,
    activeWeaponId: number,
    clip: number,
    reserve: number,
    cash: number,
    isBot: number,
    difficulty: number
  ) => void;
  yapb_step_bot: (slot: number, dt: number, gameTime: number) => void;
  yapb_get_bot_command: (slot: number, outCmdPtr: number) => number;
}

const WASI_ERRNO_SUCCESS = 0;
const WASI_ERRNO_EBADF = 8;
const WASI_ERRNO_ENOENT = 44;
const WASI_ERRNO_ESPIPE = 70;
const WASI_FILETYPE_CHARACTER_DEVICE = 2;

const GARAM_TO_YAPB_WEAPON: Readonly<Record<string, number>> = {
  p250: 1,
  cz75a: 1,
  'tactical-shield': 2,
  'schmidt-scout': 3,
  'he-grenade': 4,
  molotov: 4,
  incendiary: 4,
  xm1014: 5,
  mac10: 7,
  aug: 8,
  'smoke-grenade': 9,
  'dual-elites': 10,
  fiveseven: 11,
  tec9: 11,
  ump45: 12,
  scar20: 13,
  'defender-galil': 14,
  'clarion-famas': 15,
  'usp-s': 16,
  p2000: 16,
  'glock-18': 17,
  'sovereign-awp': 18,
  'mp5-navy': 19,
  mp7: 19,
  m249: 20,
  negev: 20,
  'leone-m3': 21,
  mag7: 21,
  sawedoff: 21,
  'vanguard-m4': 22,
  m4a4: 22,
  mp9: 23,
  g3sg1: 24,
  flashbang: 25,
  decoy: 25,
  'desert-eagle': 26,
  'r8-revolver': 26,
  sg553: 27,
  'garam-47': 28,
  'garam-karambit': 29,
  'zeus-x27': 29,
  p90: 30,
  'pp-bizon': 30,
};

const DIFFICULTY_TO_YAPB: Readonly<Record<BotDifficulty, number>> = {
  RECRUIT: 0,
  Recruit: 0,
  VETERAN: 2,
  Veteran: 2,
  ELITE: 3,
  Elite: 3,
  SOVEREIGN: 4,
  Sovereign: 4,
};

function encodeAsciiOrUtf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function decodeAsciiOrUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function getHighResNs(): bigint {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  const ms = perf ? perf.now() : Date.now();
  return BigInt(Math.max(0, Math.floor(ms * 1_000_000)));
}

function getHullHalfExtents(hullNum: number): { hx: number; hy: number; hz: number } {
  switch (hullNum) {
    case 1:
      // GoldSrc human hull: 32x32x72 units (~0.406m x 0.914m half extents)
      return { hx: 0.406, hy: 0.914, hz: 0.406 };
    case 2:
      // Large hull
      return { hx: 0.812, hy: 0.914, hz: 0.812 };
    case 3:
      // GoldSrc head/crouch hull: 32x32x36 units (~0.406m x 0.457m half extents)
      return { hx: 0.406, hy: 0.457, hz: 0.406 };
    default:
      return { hx: 0, hy: 0, hz: 0 };
  }
}

export function mapGaramWeaponToYapbId(weaponId: string): number {
  return GARAM_TO_YAPB_WEAPON[weaponId] ?? 28; // Default AK47 if unknown
}

export function mapGaramDifficultyToYapb(difficulty: BotDifficulty): number {
  return DIFFICULTY_TO_YAPB[difficulty] ?? 2;
}

/**
 * Node-only convenience loader that resolves `packages/shared/wasm/yapb_bot.wasm`
 * using lazy dynamic `node:*` imports so browser/shared bundles stay 100% pure.
 */
export async function loadYapbWasmFromNodeFile(wasmFilePath?: string): Promise<Uint8Array> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const url = await import('node:url');

  if (wasmFilePath) {
    const buf = await fs.readFile(wasmFilePath);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  const here = path.dirname(url.fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../wasm/yapb_bot.wasm'),
    path.resolve(process.cwd(), 'packages/shared/wasm/yapb_bot.wasm'),
    path.resolve(process.cwd(), 'wasm/yapb_bot.wasm'),
  ];

  let lastErr: unknown;
  for (const candidate of candidates) {
    try {
      const buf = await fs.readFile(candidate);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(
    `Unable to locate yapb_bot.wasm from candidates [${candidates.join(', ')}]: ${String(lastErr)}`
  );
}

/**
 * Pure WebAssembly runtime hosting `yapb_bot.wasm` (compiled as a WASI reactor).
 * Provides full `wasi_snapshot_preview1` stubs, SpatialGrid + RaycastEngine trace/LOS
 * imports backed by live `SmokeOccluder[]`, and zero-allocation 68-byte command reads.
 */
export class YapbWasmRuntime {
  private readonly exports: YapbWasmExports;
  private hostEnv: YapbHostEnvironment;
  private cmdScratchPtr = 0;
  private initialized = false;
  private disposed = false;
  private cachedMemBuffer: ArrayBuffer | null = null;
  private cachedView: DataView | null = null;
  private cachedBytes: Uint8Array | null = null;

  private readonly nodeKeyToId = new Map<string, number>();
  private readonly nodeIdToKey: string[] = [];
  private readonly syncedPlayers = new Map<number, SyncedPlayerRecord>();
  private readonly traceScratch: MutableRayAABBHit = {
    tNear: 0,
    tFar: 0,
    nx: 0,
    ny: 0,
    nz: 0,
  };
  private readonly rayScratch: Ray = {
    origin: { x: 0, y: 0, z: 0 },
    direction: { x: 0, y: 0, z: 1 },
  };

  private constructor(exports: YapbWasmExports, hostEnv: YapbHostEnvironment) {
    this.exports = exports;
    this.hostEnv = hostEnv;
  }

  public static async instantiate(
    wasmBytes: Uint8Array | ArrayBuffer,
    hostEnv: YapbHostEnvironment = { blocks: [], activeSmokes: [] }
  ): Promise<YapbWasmRuntime> {
    let runtimeRef: YapbWasmRuntime | null = null;
    let boundMemory: WasmMemoryLike | null = null;
    let cachedBuf: ArrayBuffer | null = null;
    let cachedView: DataView | null = null;
    let cachedBytes: Uint8Array | null = null;

    const syncBuffer = (): void => {
      if (!boundMemory) throw new Error('WASM memory not bound yet');
      if (boundMemory.buffer !== cachedBuf) {
        cachedBuf = boundMemory.buffer;
        cachedView = new DataView(cachedBuf);
        cachedBytes = new Uint8Array(cachedBuf);
      }
    };
    const getView = (): DataView => {
      syncBuffer();
      return cachedView!;
    };
    const getBytes = (): Uint8Array => {
      syncBuffer();
      return cachedBytes!;
    };

    const wasiImports = {
      fd_close: (_fd: number): number => WASI_ERRNO_SUCCESS,
      environ_get: (_environ: number, _environBuf: number): number => WASI_ERRNO_SUCCESS,
      environ_sizes_get: (countPtr: number, bufSizePtr: number): number => {
        const view = getView();
        view.setUint32(countPtr, 0, true);
        view.setUint32(bufSizePtr, 0, true);
        return WASI_ERRNO_SUCCESS;
      },
      clock_time_get: (_id: number, _precision: bigint, timePtr: number): number => {
        getView().setBigUint64(timePtr, getHighResNs(), true);
        return WASI_ERRNO_SUCCESS;
      },
      fd_fdstat_get: (fd: number, statPtr: number): number => {
        if (fd < 0 || fd > 2) return WASI_ERRNO_EBADF;
        const view = getView();
        view.setUint8(statPtr, WASI_FILETYPE_CHARACTER_DEVICE);
        view.setUint8(statPtr + 1, 0);
        view.setUint16(statPtr + 2, 0, true);
        view.setUint32(statPtr + 4, 0, true);
        view.setBigUint64(statPtr + 8, 0xffffffffffffffffn, true);
        view.setBigUint64(statPtr + 16, 0xffffffffffffffffn, true);
        return WASI_ERRNO_SUCCESS;
      },
      fd_fdstat_set_flags: (fd: number, _flags: number): number =>
        fd >= 0 && fd <= 2 ? WASI_ERRNO_SUCCESS : WASI_ERRNO_EBADF,
      fd_prestat_get: (_fd: number, _bufPtr: number): number => WASI_ERRNO_EBADF,
      fd_prestat_dir_name: (_fd: number, _pathPtr: number, _pathLen: number): number =>
        WASI_ERRNO_EBADF,
      fd_read: (_fd: number, _iovsPtr: number, _iovsLen: number, nreadPtr: number): number => {
        getView().setUint32(nreadPtr, 0, true);
        return WASI_ERRNO_SUCCESS;
      },
      fd_readdir: (
        _fd: number,
        _bufPtr: number,
        _bufLen: number,
        _cookie: bigint,
        bufUsedPtr: number
      ): number => {
        getView().setUint32(bufUsedPtr, 0, true);
        return WASI_ERRNO_EBADF;
      },
      fd_seek: (
        _fd: number,
        _offset: bigint,
        _whence: number,
        newOffsetPtr: number
      ): number => {
        if (newOffsetPtr !== 0) {
          getView().setBigUint64(newOffsetPtr, 0n, true);
        }
        return WASI_ERRNO_ESPIPE;
      },
      fd_write: (
        fd: number,
        iovsPtr: number,
        iovsLen: number,
        nwrittenPtr: number
      ): number => {
        const view = getView();
        const memBytes = getBytes();
        let total = 0;
        const onStdout = runtimeRef?.hostEnv.onStdout;
        let captured = '';

        for (let i = 0; i < iovsLen; i++) {
          const ptr = view.getUint32(iovsPtr + i * 8, true);
          const len = view.getUint32(iovsPtr + i * 8 + 4, true);
          total += len;
          if (onStdout && (fd === 1 || fd === 2) && len > 0) {
            captured += decodeAsciiOrUtf8(memBytes.subarray(ptr, ptr + len));
          }
        }
        view.setUint32(nwrittenPtr, total, true);
        if (onStdout && captured.length > 0) {
          onStdout(captured);
        }
        return WASI_ERRNO_SUCCESS;
      },
      path_filestat_get: (
        _fd: number,
        _flags: number,
        _pathPtr: number,
        _pathLen: number,
        _bufPtr: number
      ): number => WASI_ERRNO_ENOENT,
      path_open: (
        _fd: number,
        _dirflags: number,
        _pathPtr: number,
        _pathLen: number,
        _oflags: number,
        _fsRightsBase: bigint,
        _fsRightsInheriting: bigint,
        _fdflags: number,
        openedFdPtr: number
      ): number => {
        if (openedFdPtr !== 0) {
          getView().setUint32(openedFdPtr, 0, true);
        }
        return WASI_ERRNO_ENOENT;
      },
      path_unlink_file: (_fd: number, _pathPtr: number, _pathLen: number): number =>
        WASI_ERRNO_ENOENT,
      poll_oneoff: (
        _inPtr: number,
        _outPtr: number,
        _nsubscriptions: number,
        neventsPtr: number
      ): number => {
        if (neventsPtr !== 0) {
          getView().setUint32(neventsPtr, 0, true);
        }
        return WASI_ERRNO_SUCCESS;
      },
      proc_exit: (code: number): void => {
        throw new Error(`yapb_bot.wasm exited unexpectedly via proc_exit(${code})`);
      },
      sock_recv: (
        _fd: number,
        _riDataPtr: number,
        _riDataLen: number,
        _riFlags: number,
        roDataLenPtr: number,
        roFlagsPtr: number
      ): number => {
        const view = getView();
        if (roDataLenPtr !== 0) view.setUint32(roDataLenPtr, 0, true);
        if (roFlagsPtr !== 0) view.setUint32(roFlagsPtr, 0, true);
        return WASI_ERRNO_EBADF;
      },
      sock_send: (
        _fd: number,
        _siDataPtr: number,
        _siDataLen: number,
        _siFlags: number,
        soDataLenPtr: number
      ): number => {
        if (soDataLenPtr !== 0) {
          getView().setUint32(soDataLenPtr, 0, true);
        }
        return WASI_ERRNO_EBADF;
      },
    };

    const envImports = {
      garam_trace_line: (
        sx: number,
        sy: number,
        sz: number,
        ex: number,
        ey: number,
        ez: number,
        ignoreFlags: number,
        ignoreEntId: number,
        outFractionPtr: number,
        outEndXPtr: number,
        outEndYPtr: number,
        outEndZPtr: number,
        outNormXPtr: number,
        outNormYPtr: number,
        outNormZPtr: number,
        outHitEntIdPtr: number,
        outStartSolidPtr: number,
        outAllSolidPtr: number
      ): void => {
        runtimeRef?.handleTrace(
          sx,
          sy,
          sz,
          ex,
          ey,
          ez,
          ignoreFlags,
          0,
          ignoreEntId,
          outFractionPtr,
          outEndXPtr,
          outEndYPtr,
          outEndZPtr,
          outNormXPtr,
          outNormYPtr,
          outNormZPtr,
          outHitEntIdPtr,
          outStartSolidPtr,
          outAllSolidPtr
        );
      },
      garam_trace_hull: (
        sx: number,
        sy: number,
        sz: number,
        ex: number,
        ey: number,
        ez: number,
        ignoreFlags: number,
        hullNum: number,
        ignoreEntId: number,
        outFractionPtr: number,
        outEndXPtr: number,
        outEndYPtr: number,
        outEndZPtr: number,
        outNormXPtr: number,
        outNormYPtr: number,
        outNormZPtr: number,
        outHitEntIdPtr: number,
        outStartSolidPtr: number,
        outAllSolidPtr: number
      ): void => {
        runtimeRef?.handleTrace(
          sx,
          sy,
          sz,
          ex,
          ey,
          ez,
          ignoreFlags,
          hullNum,
          ignoreEntId,
          outFractionPtr,
          outEndXPtr,
          outEndYPtr,
          outEndZPtr,
          outNormXPtr,
          outNormYPtr,
          outNormZPtr,
          outHitEntIdPtr,
          outStartSolidPtr,
          outAllSolidPtr
        );
      },
      garam_has_los: (
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number
      ): number => {
        if (!runtimeRef) return 0;
        const env = runtimeRef.hostEnv;
        return hasLineOfSight(
          { x: ax, y: ay, z: az },
          { x: bx, y: by, z: bz },
          env.blocks as MapBlockCollider[],
          env.activeSmokes as SmokeOccluder[],
          env.spatialGrid
        )
          ? 1
          : 0;
      },
    };

    const bufferSource = wasmBytes instanceof Uint8Array ? wasmBytes : new Uint8Array(wasmBytes);
    const wasmApi = (globalThis as unknown as { WebAssembly?: WasmGlobalApi }).WebAssembly;
    if (!wasmApi) {
      throw new Error('WebAssembly runtime is unavailable in this environment');
    }
    const { instance } = await wasmApi.instantiate(bufferSource, {
      wasi_snapshot_preview1: wasiImports,
      env: envImports,
    });

    const wasmExports = instance.exports as unknown as YapbWasmExports;
    boundMemory = wasmExports.memory;

    const runtime = new YapbWasmRuntime(wasmExports, hostEnv);
    runtimeRef = runtime;

    // Initialize WASI reactor global constructors once before calling exported C API
    if (typeof wasmExports._initialize === 'function') {
      wasmExports._initialize();
    }

    runtime.cmdScratchPtr = wasmExports.yapb_alloc(BOT_WASM_COMMAND_BYTES);
    if (!runtime.cmdScratchPtr) {
      throw new Error('yapb_alloc failed to allocate 68-byte BotWasmCommand buffer');
    }

    return runtime;
  }

  public setWorldEnvironment(env: Partial<YapbHostEnvironment>): void {
    this.hostEnv = {
      blocks: env.blocks ?? this.hostEnv.blocks,
      spatialGrid: env.spatialGrid !== undefined ? env.spatialGrid : this.hostEnv.spatialGrid,
      activeSmokes: env.activeSmokes ?? this.hostEnv.activeSmokes,
      onStdout: env.onStdout !== undefined ? env.onStdout : this.hostEnv.onStdout,
    };
  }

  public init(maxClients = 16, defaultDifficulty: BotDifficulty = 'VETERAN'): number {
    this.ensureAlive();
    const res = this.exports.yapb_init(maxClients, mapGaramDifficultyToYapb(defaultDifficulty));
    this.initialized = true;
    return res;
  }

  public alloc(bytes: number): number {
    this.ensureAlive();
    return this.exports.yapb_alloc(bytes);
  }

  public free(ptr: number): void {
    if (this.disposed || ptr === 0) return;
    this.exports.yapb_free(ptr);
  }

  public allocCString(text: string): number {
    this.ensureAlive();
    const encoded = encodeAsciiOrUtf8(text);
    const ptr = this.exports.yapb_alloc(encoded.length + 1);
    if (!ptr) {
      throw new Error(`yapb_alloc failed for C-string of length ${encoded.length + 1}`);
    }
    this.getMemoryView();
    const mem = this.cachedBytes!;
    mem.set(encoded, ptr);
    mem[ptr + encoded.length] = 0;
    return ptr;
  }

  public resetMap(mapName = 'de_dust2'): void {
    this.ensureAlive();
    if (!this.initialized) {
      this.init(16, 'VETERAN');
    }
    const ptr = this.allocCString(mapName);
    try {
      this.exports.yapb_reset_map(ptr);
    } finally {
      this.free(ptr);
    }
    this.syncedPlayers.clear();
  }

  public syncNavGraph(navGraph: Record<string, NavNode>, mapName = 'de_dust2'): void {
    this.ensureAlive();
    this.resetMap(mapName);

    this.nodeKeyToId.clear();
    this.nodeIdToKey.length = 0;

    const keys = Object.keys(navGraph);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      this.nodeKeyToId.set(key, i);
      this.nodeIdToKey.push(key);

      const node = navGraph[key];
      let flags = 0;
      if (node.tacticalAttributes?.siteTag === 'A' || node.tacticalAttributes?.siteTag === 'B') {
        flags |= 1 << 4; // NodeFlag::Goal
      }
      if (node.isChoke) {
        flags |= 1 << 7; // NodeFlag::Camp
      }
      if (node.tacticalAttributes?.isSniperNest) {
        flags |= 1 << 28; // NodeFlag::Sniper
      }
      this.exports.yapb_add_nav_node(i, node.pos.x, node.pos.y, node.pos.z, flags, 1.5);
    }

    for (let i = 0; i < keys.length; i++) {
      const fromKey = keys[i];
      const fromNode = navGraph[fromKey];
      for (let ni = 0; ni < fromNode.neighbors.length; ni++) {
        const toKey = fromNode.neighbors[ni];
        const toId = this.nodeKeyToId.get(toKey);
        const toNode = navGraph[toKey];
        if (toId === undefined || !toNode) continue;

        const dist = Math.hypot(
          toNode.pos.x - fromNode.pos.x,
          toNode.pos.y - fromNode.pos.y,
          toNode.pos.z - fromNode.pos.z
        );
        const meta = fromNode.traversalMetadata?.[toKey];
        const edgeFlags = meta?.traversalType === 'JUMP' || meta?.traversalConstraints?.requiresJump ? 1 : 0;
        this.exports.yapb_connect_nav(i, toId, edgeFlags, dist);
      }
    }

    this.exports.yapb_finalize_nav();
  }

  public getNavNodeKey(nodeId: number): string | null {
    return nodeId >= 0 && nodeId < this.nodeIdToKey.length ? this.nodeIdToKey[nodeId] : null;
  }

  public getNavNodeId(nodeKey: string): number {
    return this.nodeKeyToId.get(nodeKey) ?? -1;
  }

  public syncSmokes(activeSmokes: readonly SmokeOccluder[]): void {
    this.ensureAlive();
    this.hostEnv = {
      ...this.hostEnv,
      activeSmokes,
    };
    this.exports.yapb_clear_smokes();

    const maxSmokes = Math.min(32, activeSmokes.length);
    for (let i = 0; i < maxSmokes; i++) {
      const s = activeSmokes[i];
      let effectiveRadius = s.radius;
      if (s.cells && s.cells.length > 0) {
        const cellR = s.cellRadius ?? 1.05;
        const clock = s.clockSec ?? 0;
        const cleared = s.clearedDeltaSec ?? -1;
        let activeCells = 0;
        let maxExtent = 0;
        for (let ci = 0; ci < s.cells.length; ci++) {
          const holeUntil = s.holesUntilSec?.[ci] ?? 0;
          const bullet = holeUntil > 0 ? Math.max(0, Math.min(1, (clock - holeUntil) / 0.35)) : 1;
          const blast = cleared > -0.35 ? Math.max(0, Math.min(1, -cleared / 0.35)) : 1;
          if (Math.min(bullet, blast) < 0.35) continue;
          activeCells++;
          const c = s.cells[ci];
          const d = Math.hypot(c.x - s.center.x, c.y - s.center.y, c.z - s.center.z) + cellR;
          if (d > maxExtent) maxExtent = d;
        }
        effectiveRadius = activeCells > 0 ? Math.max(effectiveRadius, maxExtent) : 0;
      }
      if (effectiveRadius > 0.05) {
        this.exports.yapb_update_smoke_sphere(i, s.center.x, s.center.y, s.center.z, effectiveRadius);
      }
    }
  }

  public syncPlayerState(slot: number, input: YapbPlayerSyncInput): void {
    this.ensureAlive();
    if (slot < 1 || slot > 32) return;
    if (!this.initialized) {
      this.init(16, input.difficulty);
    }

    this.syncedPlayers.set(slot, {
      alive: input.alive,
      x: input.position.x,
      y: input.position.y,
      z: input.position.z,
      isCrouching: Boolean(input.isCrouching),
    });

    const teamInt = input.team === 'Vanguard' ? 1 : 0;
    this.exports.yapb_set_player_state(
      slot,
      input.alive ? 1 : 0,
      teamInt,
      input.position.x,
      input.position.y,
      input.position.z,
      input.velocity.x,
      input.velocity.y,
      input.velocity.z,
      input.yawRad,
      input.pitchRad,
      input.health,
      input.armor,
      mapGaramWeaponToYapbId(input.activeWeaponId),
      input.clip,
      input.reserve,
      input.cash,
      input.isBot ? 1 : 0,
      mapGaramDifficultyToYapb(input.difficulty)
    );
  }

  public stepBot(slot: number, dt: number, gameTimeSec: number): void {
    this.ensureAlive();
    if (slot < 1 || slot > 32) return;
    this.exports.yapb_step_bot(slot, dt, gameTimeSec);
  }

  public getBotCommand(slot: number): BotWasmCommand | null {
    this.ensureAlive();
    if (slot < 1 || slot > 32 || this.cmdScratchPtr === 0) return null;

    const ok = this.exports.yapb_get_bot_command(slot, this.cmdScratchPtr);
    if (ok === 0) return null;

    const view = this.getMemoryView();
    const p = this.cmdScratchPtr;
    const goalNodeId = view.getInt32(p + 32, true);
    const currentNodeId = view.getInt32(p + 36, true);

    return {
      moveForward: view.getFloat32(p + 0, true),
      moveStrafe: view.getFloat32(p + 4, true),
      wishDirX: view.getFloat32(p + 8, true),
      wishDirZ: view.getFloat32(p + 12, true),
      aimYawRad: view.getFloat32(p + 16, true),
      aimPitchRad: view.getFloat32(p + 20, true),
      buttons: view.getInt32(p + 24, true),
      targetSlot: view.getInt32(p + 28, true),
      goalNodeId,
      currentNodeId,
      buyWeaponId: view.getInt32(p + 40, true),
      isShooting: view.getInt32(p + 44, true),
      isReloading: view.getInt32(p + 48, true),
      isDucking: view.getInt32(p + 52, true),
      isJumping: view.getInt32(p + 56, true),
      hasLosToTarget: view.getInt32(p + 60, true),
      taskId: view.getInt32(p + 64, true),
      goalNodeKey: this.getNavNodeKey(goalNodeId),
      currentNodeKey: this.getNavNodeKey(currentNodeId),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    if (this.cmdScratchPtr !== 0) {
      this.exports.yapb_free(this.cmdScratchPtr);
      this.cmdScratchPtr = 0;
    }
    this.syncedPlayers.clear();
    this.nodeKeyToId.clear();
    this.nodeIdToKey.length = 0;
    this.disposed = true;
  }

  private getMemoryView(): DataView {
    const buf = this.exports.memory.buffer;
    if (buf !== this.cachedMemBuffer || !this.cachedView) {
      this.cachedMemBuffer = buf;
      this.cachedView = new DataView(buf);
      this.cachedBytes = new Uint8Array(buf);
    }
    return this.cachedView;
  }

  private ensureAlive(): void {
    if (this.disposed) {
      throw new Error('YapbWasmRuntime has been disposed');
    }
  }

  private handleTrace(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    ignoreFlags: number,
    hullNum: number,
    ignoreEntId: number,
    outFractionPtr: number,
    outEndXPtr: number,
    outEndYPtr: number,
    outEndZPtr: number,
    outNormXPtr: number,
    outNormYPtr: number,
    outNormZPtr: number,
    outHitEntIdPtr: number,
    outStartSolidPtr: number,
    outAllSolidPtr: number
  ): void {
    const view = this.getMemoryView();
    const dx = ex - sx;
    const dy = ey - sy;
    const dz = ez - sz;
    const dist = Math.hypot(dx, dy, dz);

    let bestFrac = 1.0;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    let bestEntId = 0;
    let startSolid = 0;
    let allSolid = 0;

    if (dist > 1e-6) {
      const ray = this.rayScratch;
      ray.origin.x = sx;
      ray.origin.y = sy;
      ray.origin.z = sz;
      ray.direction.x = dx / dist;
      ray.direction.y = dy / dist;
      ray.direction.z = dz / dist;

      const { hx, hy, hz } = getHullHalfExtents(hullNum);
      const blocks = this.hostEnv.blocks;
      const grid = this.hostEnv.spatialGrid;
      const scratch = this.traceScratch;

      const testBlock = (b: MapBlockCollider): void => {
        if (b.collisionMask !== undefined && (b.collisionMask & 2) === 0) return;
        if (
          !intersectRayAABBInto(
            ray,
            b.minX - hx,
            b.maxX + hx,
            b.minY - hy,
            b.maxY + hy,
            b.minZ - hz,
            b.maxZ + hz,
            scratch
          )
        ) {
          return;
        }
        if (scratch.tNear > dist) return;
        if (scratch.tNear <= 0) {
          startSolid = 1;
          if (scratch.tFar >= dist) {
            allSolid = 1;
          }
          bestFrac = 0;
          bestNx = scratch.nx;
          bestNy = scratch.ny;
          bestNz = scratch.nz;
          bestEntId = 0;
          return;
        }
        const frac = scratch.tNear / dist;
        if (frac < bestFrac) {
          bestFrac = frac;
          bestNx = scratch.nx;
          bestNy = scratch.ny;
          bestNz = scratch.nz;
          bestEntId = 0;
        }
      };

      if (grid && hullNum === 0) {
        grid.queryRay(ray, dist, (idx) => {
          testBlock(blocks[idx]);
        });
      } else if (grid) {
        const minX = (sx < ex ? sx : ex) - hx;
        const maxX = (sx > ex ? sx : ex) + hx;
        const minZ = (sz < ez ? sz : ez) - hz;
        const maxZ = (sz > ez ? sz : ez) + hz;
        grid.queryAABB(minX, maxX, minZ, maxZ, (idx) => {
          testBlock(blocks[idx]);
        });
      } else {
        for (let i = 0; i < blocks.length; i++) {
          testBlock(blocks[i]);
        }
      }

      // If monsters/players are not ignored ((ignoreFlags & 1) === 0), also test synced players
      if ((ignoreFlags & 1) === 0 && hullNum === 0 && bestFrac > 0) {
        for (const [slot, rec] of this.syncedPlayers) {
          if (!rec.alive || slot === ignoreEntId) continue;
          const height = rec.isCrouching ? 1.35 : 1.82;
          if (
            !intersectRayAABBInto(
              ray,
              rec.x - 0.41,
              rec.x + 0.41,
              rec.y,
              rec.y + height,
              rec.z - 0.41,
              rec.z + 0.41,
              scratch
            )
          ) {
            continue;
          }
          if (scratch.tNear > dist) continue;
          const frac = scratch.tNear <= 0 ? 0 : scratch.tNear / dist;
          if (frac < bestFrac) {
            bestFrac = frac;
            bestNx = scratch.nx;
            bestNy = scratch.ny;
            bestNz = scratch.nz;
            bestEntId = slot;
          }
        }
      }
    }

    const endX = sx + dx * bestFrac;
    const endY = sy + dy * bestFrac;
    const endZ = sz + dz * bestFrac;

    if (outFractionPtr !== 0) view.setFloat32(outFractionPtr, bestFrac, true);
    if (outEndXPtr !== 0) view.setFloat32(outEndXPtr, endX, true);
    if (outEndYPtr !== 0) view.setFloat32(outEndYPtr, endY, true);
    if (outEndZPtr !== 0) view.setFloat32(outEndZPtr, endZ, true);
    if (outNormXPtr !== 0) view.setFloat32(outNormXPtr, bestNx, true);
    if (outNormYPtr !== 0) view.setFloat32(outNormYPtr, bestNy, true);
    if (outNormZPtr !== 0) view.setFloat32(outNormZPtr, bestNz, true);
    if (outHitEntIdPtr !== 0) view.setInt32(outHitEntIdPtr, bestEntId, true);
    if (outStartSolidPtr !== 0) view.setInt32(outStartSolidPtr, startSolid, true);
    if (outAllSolidPtr !== 0) view.setInt32(outAllSolidPtr, allSolid, true);
  }
}
