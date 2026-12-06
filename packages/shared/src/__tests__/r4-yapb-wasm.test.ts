import { describe, it, expect, afterEach } from 'vitest';
import {
  MAP_REGISTRY,
  SpatialGrid,
  TacticalAIKernel,
  YapbWasmRuntime,
  loadYapbWasmFromNodeFile,
  hasLineOfSight,
  KINEMATICS,
  type BotEntitySnapshot,
  type SmokeOccluder,
  type Vec3,
} from '../index.js';

function eyePos(pos: Vec3, isCrouching = false): Vec3 {
  return {
    x: pos.x,
    y: pos.y + (isCrouching ? KINEMATICS.EYE_HEIGHT_CROUCH : KINEMATICS.EYE_HEIGHT_STAND),
    z: pos.z,
  };
}

function yawBetween(from: Vec3, to: Vec3): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

function makeEntity(overrides: Partial<BotEntitySnapshot> & { id: string; team: 'Vanguard' | 'Syndicate'; position: Vec3 }): BotEntitySnapshot {
  return {
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    health: 100,
    armor: 100,
    isAlive: true,
    isCrouching: false,
    activeWeaponId: 'garam-47',
    ammoInMag: 30,
    reserveAmmo: 90,
    isReloading: false,
    isScoped: false,
    blindTimerSec: 0,
    hasDefuseKit: overrides.team === 'Vanguard',
    difficulty: 'ELITE',
    ...overrides,
  };
}

describe('Sprint R4 — YaPB C++20 WASM Runtime & TacticalAIKernel Integration', () => {
  const activeRuntimes: YapbWasmRuntime[] = [];

  afterEach(() => {
    while (activeRuntimes.length > 0) {
      activeRuntimes.pop()?.dispose();
    }
  });

  it('instantiates yapb_bot.wasm, syncs de_dust2 navgraph, and supports alloc/free ABI', async () => {
    const desc = MAP_REGISTRY.de_dust2;
    const grid = new SpatialGrid(desc.blocks, 10);
    const bytes = await loadYapbWasmFromNodeFile();
    const runtime = await YapbWasmRuntime.instantiate(bytes, {
      blocks: desc.blocks,
      spatialGrid: grid,
      activeSmokes: [],
    });
    activeRuntimes.push(runtime);

    expect(runtime.init(16, 'ELITE')).toBe(1);
    runtime.syncNavGraph(desc.aiConfig.navGraph, 'de_dust2');

    const ptr = runtime.alloc(64);
    expect(ptr).toBeGreaterThan(0);
    runtime.free(ptr);

    const cstr = runtime.allocCString('de_dust2');
    expect(cstr).toBeGreaterThan(0);
    runtime.free(cstr);

    const ctPos = desc.spawnPoints.VANGUARD_CT;
    runtime.syncPlayerState(1, {
      alive: true,
      team: 'Vanguard',
      position: ctPos,
      velocity: { x: 0, y: 0, z: 0 },
      yawRad: 0,
      pitchRad: 0,
      health: 100,
      armor: 100,
      activeWeaponId: 'vanguard-m4',
      clip: 30,
      reserve: 90,
      cash: 4000,
      isBot: true,
      difficulty: 'ELITE',
    });

    runtime.stepBot(1, 1 / 64, 2.0);
    const cmd = runtime.getBotCommand(1);
    expect(cmd).not.toBeNull();
    expect(Number.isFinite(cmd!.aimYawRad)).toBe(true);
    expect(Number.isFinite(cmd!.aimPitchRad)).toBe(true);
    expect(cmd!.currentNodeId).toBeGreaterThanOrEqual(0);
  });

  it('blocks enemy LOS and firing across solid de_dust2 walls', async () => {
    const desc = MAP_REGISTRY.de_dust2;
    const grid = new SpatialGrid(desc.blocks, 10);
    const bytes = await loadYapbWasmFromNodeFile();
    const runtime = await YapbWasmRuntime.instantiate(bytes, {
      blocks: desc.blocks,
      spatialGrid: grid,
      activeSmokes: [],
    });
    activeRuntimes.push(runtime);

    // CT Spawn vs T Spawn (separated by solid de_dust2 mid/catwalk structures)
    const botPos = desc.spawnPoints.VANGUARD_CT;
    const enemyPos = desc.spawnPoints.OBSIDIAN_T;
    expect(
      hasLineOfSight(eyePos(botPos), eyePos(enemyPos), desc.blocks, [], grid)
    ).toBe(false);

    const kernel = new TacticalAIKernel({
      navGraph: desc.aiConfig.navGraph,
      routes: desc.aiConfig.strategyRoutes,
      bombsites: { A: desc.bombsites.A.center, B: desc.bombsites.B.center },
      seed: 4242,
      roundId: 1,
      vanguardBotIds: ['van-1'],
      syndicateBotIds: [],
    });
    kernel.attachYapbRuntime(runtime, 'de_dust2');

    const aimYaw = yawBetween(botPos, enemyPos);
    const botEnt = makeEntity({
      id: 'van-1',
      team: 'Vanguard',
      position: botPos,
      yaw: aimYaw,
      activeWeaponId: 'vanguard-m4',
    });
    const enemyEnt = makeEntity({
      id: 'syn-1',
      team: 'Syndicate',
      position: enemyPos,
      yaw: yawBetween(enemyPos, botPos),
    });

    let simTime = 1.0;
    for (let tick = 0; tick < 40; tick++) {
      simTime += 1 / 64;
      const cmds = kernel.step(['van-1'], {
        dt: 1 / 64,
        simTimeSec: simTime,
        remainingRoundSec: 110,
        isFreezeTime: false,
        objectiveType: 'bomb',
        entities: [botEnt, enemyEnt],
        blocks: desc.blocks,
        spatialGrid: grid,
        bounds: desc.bounds,
        activeSmokes: [],
        activeFires: [],
        bomb: {
          planted: false,
          position: null,
          droppedPosition: null,
          carrierIndex: -1,
          site: null,
          remainingBombSec: 40,
        },
      });
      const kCmd = cmds.get('van-1')!;
      const wasmCmd = runtime.getBotCommand(1)!;
      expect(wasmCmd.hasLosToTarget).toBe(0);
      expect(wasmCmd.isShooting).toBe(0);
      expect(kCmd.fire).toBe(false);
    }
  });

  it('engages on clear de_dust2 LOS and strictly halts fire/LOS when a live SmokeOccluder blocks sightline', async () => {
    const desc = MAP_REGISTRY.de_dust2;
    const grid = new SpatialGrid(desc.blocks, 10);
    const bytes = await loadYapbWasmFromNodeFile();
    const runtime = await YapbWasmRuntime.instantiate(bytes, {
      blocks: desc.blocks,
      spatialGrid: grid,
      activeSmokes: [],
    });
    activeRuntimes.push(runtime);

    // Open CT Spawn -> A Ramp sightline on de_dust2 (11.1m)
    const botPos = { x: 2.96, y: 1.625, z: -56.24 };
    const enemyPos = { x: 14.06, y: 2.0, z: -56.24 };
    expect(
      hasLineOfSight(eyePos(botPos), eyePos(enemyPos), desc.blocks, [], grid)
    ).toBe(true);

    const kernel = new TacticalAIKernel({
      navGraph: desc.aiConfig.navGraph,
      routes: desc.aiConfig.strategyRoutes,
      bombsites: { A: desc.bombsites.A.center, B: desc.bombsites.B.center },
      seed: 1337,
      roundId: 1,
      vanguardBotIds: ['van-1'],
      syndicateBotIds: [],
    });
    kernel.attachYapbRuntime(runtime, 'de_dust2');

    const botEnt = makeEntity({
      id: 'van-1',
      team: 'Vanguard',
      position: botPos,
      yaw: yawBetween(botPos, enemyPos),
      activeWeaponId: 'vanguard-m4',
      difficulty: 'SOVEREIGN',
    });
    const enemyEnt = makeEntity({
      id: 'syn-1',
      team: 'Syndicate',
      position: enemyPos,
      yaw: yawBetween(enemyPos, botPos),
    });

    const makeWorld = (simTimeSec: number, activeSmokes: readonly SmokeOccluder[]) => ({
      dt: 1 / 64,
      simTimeSec,
      remainingRoundSec: 110,
      isFreezeTime: false,
      objectiveType: 'bomb' as const,
      entities: [botEnt, enemyEnt],
      blocks: desc.blocks,
      spatialGrid: grid,
      bounds: desc.bounds,
      activeSmokes,
      activeFires: [],
      bomb: {
        planted: false,
        position: null,
        droppedPosition: null,
        carrierIndex: -1,
        site: null,
        remainingBombSec: 40,
      },
    });

    // Phase 1: Clear LOS -> bot acquires target and fires
    let simTime = 1.0;
    let sawClearLos = false;
    let firedOnClear = false;
    for (let tick = 0; tick < 64; tick++) {
      simTime += 1 / 64;
      const cmds = kernel.step(['van-1'], makeWorld(simTime, []));
      const wasmCmd = runtime.getBotCommand(1)!;
      const kCmd = cmds.get('van-1')!;
      if (wasmCmd.hasLosToTarget === 1) sawClearLos = true;
      if (kCmd.fire) firedOnClear = true;
      if (sawClearLos && firedOnClear) break;
    }
    expect(sawClearLos).toBe(true);
    expect(firedOnClear).toBe(true);

    // Phase 2: Deploy live volumetric SmokeOccluder directly across sightline midpoint
    const mid: Vec3 = {
      x: (botPos.x + enemyPos.x) * 0.5,
      y: botPos.y + 1.2,
      z: (botPos.z + enemyPos.z) * 0.5,
    };
    const liveSmoke: SmokeOccluder = {
      center: mid,
      radius: 3.2,
      cells: [mid],
      cellRadius: 2.6,
      clockSec: simTime,
    };

    for (let tick = 0; tick < 20; tick++) {
      simTime += 1 / 64;
      const cmds = kernel.step(['van-1'], makeWorld(simTime, [liveSmoke]));
      const wasmCmd = runtime.getBotCommand(1)!;
      const kCmd = cmds.get('van-1')!;
      expect(wasmCmd.hasLosToTarget).toBe(0);
      expect(wasmCmd.isShooting).toBe(0);
      expect(kCmd.fire).toBe(false);
    }

    // Phase 3: Smoke dissipates -> bot re-acquires clear LOS
    let reacquired = false;
    for (let tick = 0; tick < 64; tick++) {
      simTime += 1 / 64;
      kernel.step(['van-1'], makeWorld(simTime, []));
      const wasmCmd = runtime.getBotCommand(1)!;
      if (wasmCmd.hasLosToTarget === 1) {
        reacquired = true;
        break;
      }
    }
    expect(reacquired).toBe(true);
  });

  it('meets < 15.625ms 64Hz step budget with 10 active bots on de_dust2', async () => {
    const desc = MAP_REGISTRY.de_dust2;
    const grid = new SpatialGrid(desc.blocks, 10);
    const bytes = await loadYapbWasmFromNodeFile();
    const runtime = await YapbWasmRuntime.instantiate(bytes, {
      blocks: desc.blocks,
      spatialGrid: grid,
      activeSmokes: [],
    });
    activeRuntimes.push(runtime);

    const vanguardIds = ['van-1', 'van-2', 'van-3', 'van-4', 'van-5'];
    const syndicateIds = ['syn-1', 'syn-2', 'syn-3', 'syn-4', 'syn-5'];
    const allBotIds = [...vanguardIds, ...syndicateIds];

    const kernel = new TacticalAIKernel({
      navGraph: desc.aiConfig.navGraph,
      routes: desc.aiConfig.strategyRoutes,
      bombsites: { A: desc.bombsites.A.center, B: desc.bombsites.B.center },
      seed: 9001,
      roundId: 1,
      vanguardBotIds: vanguardIds,
      syndicateBotIds: syndicateIds,
    });
    kernel.attachYapbRuntime(runtime, 'de_dust2');

    const entities: BotEntitySnapshot[] = [
      ...vanguardIds.map((id, i) =>
        makeEntity({
          id,
          team: 'Vanguard',
          position: {
            x: desc.spawnPoints.VANGUARD_CT.x + (i - 2) * 2.0,
            y: desc.spawnPoints.VANGUARD_CT.y,
            z: desc.spawnPoints.VANGUARD_CT.z,
          },
          activeWeaponId: 'vanguard-m4',
        })
      ),
      ...syndicateIds.map((id, i) =>
        makeEntity({
          id,
          team: 'Syndicate',
          position: {
            x: desc.spawnPoints.OBSIDIAN_T.x + (i - 2) * 2.0,
            y: desc.spawnPoints.OBSIDIAN_T.y,
            z: desc.spawnPoints.OBSIDIAN_T.z,
          },
          activeWeaponId: 'garam-47',
        })
      ),
    ];

    let simTime = 1.0;
    const makeWorld = (t: number) => ({
      dt: 1 / 64,
      simTimeSec: t,
      remainingRoundSec: 110,
      isFreezeTime: false,
      objectiveType: 'bomb' as const,
      entities,
      blocks: desc.blocks,
      spatialGrid: grid,
      bounds: desc.bounds,
      activeSmokes: [] as SmokeOccluder[],
      activeFires: [],
      bomb: {
        planted: false,
        position: null,
        droppedPosition: null,
        carrierIndex: -1,
        site: null,
        remainingBombSec: 40,
      },
    });

    // Warm up 8 ticks (first-tick bot instantiation & V8/WASM tier-up)
    for (let i = 0; i < 8; i++) {
      simTime += 1 / 64;
      kernel.step(allBotIds, makeWorld(simTime));
    }

    const tickTimesMs: number[] = [];
    for (let i = 0; i < 64; i++) {
      simTime += 1 / 64;
      const t0 = performance.now();
      const cmds = kernel.step(allBotIds, makeWorld(simTime));
      const elapsed = performance.now() - t0;
      tickTimesMs.push(elapsed);
      expect(cmds.size).toBe(10);
    }

    const sorted = [...tickTimesMs].sort((a, b) => a - b);
    const avgMs = tickTimesMs.reduce((a, b) => a + b, 0) / tickTimesMs.length;
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)];
    expect(avgMs).toBeLessThan(8.0);
    expect(p95Ms).toBeLessThan(15.625);
  });
});
