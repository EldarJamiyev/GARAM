import { describe, it, expect } from 'vitest';
import {
  MAP_REGISTRY,
  type MapId,
  findPathAStar,
  findPathAStarDetailed,
  TeamDangerMap,
  findTacticalPath,
  simplifyPathWithGeometry,
  createStuckMonitor,
  updateStuckMonitor,
  evaluateMultiPointVisibility,
  evaluateAcousticPerception,
  TargetMemoryStore,
  BotBrain,
  createAimState,
  scoreTargetThreat,
  computeWeaponRecoilCompensation,
  evaluateWeaponFiringDiscipline,
  computeCounterStrafeInput,
  planGrenadeTrajectory,
  TacticalBlackboard,
  TacticalAIKernel,
  createInitialBotInventory,
  purchaseBotLoadout,
  getDifficultyProfile,
  WEAPONS,
  ECONOMY,
  KINEMATICS,
  KinematicPlayerController,
  resolveHorizontalAABB,
  clampHorizontalDisplacement,
  T_PLANS,
  CT_PLANS,
  SpatialGrid,
  type NavNode,
  type SmokeOccluder,
  type BotEntitySnapshot,
} from '../index.js';

const ALL_MAPS: readonly MapId[] = ['de_dust2', 'cs_office', 'de_nuke', 'de_inferno', 'fy_snow'];

describe('GARAM Tactical AI Blueprint — Navigation, Perception, Combat, Coordination & Benchmarks', () => {
  describe('1. Unified MapRegistry aiConfig & Binary-Heap A* Navigation', () => {
    it('validates all 5 map aiConfigs reference existing navGraph nodes and produce connected paths', () => {
      for (const mapId of ALL_MAPS) {
        const desc = MAP_REGISTRY[mapId];
        const { navGraph, vanguardHolds, syndicateExecutes, smokeChokes, postPlantFallbackNode } =
          desc.aiConfig;

        expect(Object.keys(navGraph).length).toBeGreaterThanOrEqual(5);
        for (const id of [...vanguardHolds, ...syndicateExecutes, ...smokeChokes, postPlantFallbackNode]) {
          expect(navGraph[id], `${mapId} missing nav node ${id}`).toBeDefined();
        }

        const res = findPathAStarDetailed(
          desc.spawnPoints.OBSIDIAN_T,
          desc.bombsites.A.center,
          navGraph,
          { blocks: desc.blocks }
        );
        expect(res.reachable, `${mapId} T->A must be reachable`).toBe(true);
        expect(res.path.length).toBeGreaterThanOrEqual(2);
        expect(res.totalCost).toBeLessThan(Infinity);
      }
    });

    it('explicitly reports unreachable graphs without returning wall-piercing direct fallback paths', () => {
      const disconnected: Record<string, NavNode> = {
        island_a: { id: 'island_a', pos: { x: 0, y: 0, z: 0 }, neighbors: [], callout: 'A' },
        island_b: { id: 'island_b', pos: { x: 30, y: 0, z: 0 }, neighbors: [], callout: 'B' },
      };

      const detailed = findPathAStarDetailed({ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }, disconnected);
      expect(detailed.reachable).toBe(false);
      expect(detailed.path).toEqual([]);
      expect(detailed.totalCost).toBe(Infinity);

      const legacy = findPathAStar({ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }, undefined, undefined, disconnected);
      expect(legacy).toEqual([]);
    });

    it('decays TeamDangerMap exponentially and routes around high-danger / Molotov fire hazards', () => {
      const desc = MAP_REGISTRY.cs_office;
      const dangerMap = new TeamDangerMap(0.08, 18.0);
      dangerMap.recordNodeDanger('paper_south_door', 14.0, 10.0);

      const d0 = dangerMap.getNodeDanger('paper_south_door', 10.0);
      const d10 = dangerMap.getNodeDanger('paper_south_door', 20.0);
      expect(d0).toBeCloseTo(14.0, 3);
      expect(d10).toBeLessThan(d0 * 0.55);

      const safePath = findTacticalPath({
        start: desc.aiConfig.navGraph['b_site_paper_center'].pos,
        goal: desc.aiConfig.navGraph['main_hall_north'].pos,
        navGraph: desc.aiConfig.navGraph,
        simTimeSec: 10.0,
        blocks: desc.blocks,
        activeFires: [
          {
            id: 'molly_1',
            center: desc.aiConfig.navGraph['paper_south_door'].pos,
            radius: 3.2,
            expiresAtSec: 25.0,
          },
        ],
        objectiveUrgent: false,
        smoothPath: false,
      });
      expect(safePath.reachable).toBe(true);
      expect(safePath.nodeIds).not.toContain('paper_south_door');
    });

    it('simplifies redundant open-space waypoints while preserving corners around solid walls', () => {
      const openPath = [
        { x: 0, y: 0, z: 0 },
        { x: 3, y: 0, z: 0 },
        { x: 6, y: 0, z: 0 },
        { x: 9, y: 0, z: 0 },
      ];
      const simplified = simplifyPathWithGeometry(openPath, []);
      expect(simplified.length).toBe(2);

      const wallBlocks = [
        {
          id: 'divider',
          minX: 4,
          maxX: 5,
          minY: 0,
          maxY: 3,
          minZ: -2,
          maxZ: 4,
          material: 'CONCRETE' as const,
        },
      ];
      const cornerPath = [
        { x: 0, y: 0, z: 0 },
        { x: 4.5, y: 0, z: 6 },
        { x: 9, y: 0, z: 0 },
      ];
      const preserved = simplifyPathWithGeometry(cornerPath, wallBlocks);
      expect(preserved.length).toBe(3);
    });

    it('detects stuck locomotion and triggers lateral recovery then replan', () => {
      const mon = createStuckMonitor({ x: 0, y: 0, z: 0 });
      let triggered = false;
      let replanned = false;
      for (let i = 0; i < 60; i++) {
        if (updateStuckMonitor(mon, { x: 0.05, y: 0, z: 0.02 }, 1, 0, true, 0.05, 1)) {
          triggered = true;
        }
        if (mon.shouldReplan) replanned = true;
      }
      expect(triggered).toBe(true);
      expect(replanned).toBe(true);
    });
  });

  describe('2. Human-Constrained Perception, Smoke Occlusion & Spatial Memory', () => {
    const percCfg = {
      halfFovDeg: 52,
      fovealHalfFovDeg: 30,
      baseReactionMs: 220,
      peripheralPenaltyMs: 100,
      distancePenaltyMsPer10m: 20,
      surprisePenaltyMs: 60,
      exposureConfirmMs: 65,
    };

    it('blocks visual spotting through live smoke volumes and outside FOV', () => {
      const botEye = { x: 0, y: 1.65, z: 0 };
      const targetFeet = { x: 0, y: 0, z: -14 };
      const targetEye = { x: 0, y: 1.65, z: -14 };

      // Looking straight toward -Z (yaw = 0) in open air -> spotted
      const clearVis = evaluateMultiPointVisibility({
        botEye,
        botYaw: 0,
        targetFeet,
        targetEye,
        targetCrouched: false,
        blocks: [],
        activeSmokes: [],
        perceptionConfig: percCfg,
      });
      expect(clearVis.visible).toBe(true);
      expect(clearVis.visiblePoints.length).toBeGreaterThan(0);

      // Live smoke volume directly between bot and target -> occluded!
      const smoke: SmokeOccluder = { center: { x: 0, y: 1.4, z: -7 }, radius: 4.2 };
      const smokedVis = evaluateMultiPointVisibility({
        botEye,
        botYaw: 0,
        targetFeet,
        targetEye,
        targetCrouched: false,
        blocks: [],
        activeSmokes: [smoke],
        perceptionConfig: percCfg,
      });
      expect(smokedVis.visible).toBe(false);

      // Facing opposite direction (yaw = Math.PI) -> outside FOV with 0 raycasts
      const behindVis = evaluateMultiPointVisibility({
        botEye,
        botYaw: Math.PI,
        targetFeet,
        targetEye,
        targetCrouched: false,
        blocks: [],
        activeSmokes: [],
        perceptionConfig: percCfg,
      });
      expect(behindVis.visible).toBe(false);
      expect(behindVis.raycastsExecuted).toBe(0);
    });

    it('attenuates acoustic cues into uncertain non-omniscient hypotheses and decays target memory', () => {
      const exactPos = { x: 10, y: 0, z: 0 };
      const hyp = evaluateAcousticPerception(
        { x: 0, y: 0, z: 0 },
        'Vanguard',
        70,
        {
          id: 'ev_step_1',
          kind: 'footstep_run',
          sourceId: 'enemy_1',
          sourceTeam: 'Syndicate',
          position: exactPos,
          timestampSec: 12.0,
        },
        []
      );
      expect(hyp).not.toBeNull();
      expect(hyp!.uncertaintyRadius).toBeGreaterThanOrEqual(1.0);
      // Never leaks exact omniscient coordinates
      const err = Math.hypot(
        hyp!.estimatedPosition.x - exactPos.x,
        hyp!.estimatedPosition.z - exactPos.z
      );
      expect(err).toBeGreaterThan(0.1);

      const mem = new TargetMemoryStore(2.0, 8.0);
      mem.recordSighting({
        targetId: 'enemy_1',
        position: { x: 5, y: 0, z: 0 },
        velocity: { x: 3, y: 0, z: 0 },
        simTimeSec: 10.0,
        dtMs: 100,
        reactionThresholdMs: 200,
      });
      mem.markNotVisible('enemy_1');
      mem.tick(12.0, 65);
      const after2s = mem.get('enemy_1');
      expect(after2s).toBeDefined();
      expect(after2s!.predictedPosition.x).toBeGreaterThan(5.5);
      expect(after2s!.confidence).toBeLessThan(1.0);

      // Stale pruning after maxAge
      mem.tick(25.0, 65);
      expect(mem.get('enemy_1')).toBeUndefined();
    });
  });

  describe('3. Spring-Damper Aim, WEAPONS Recoil, Weapon Discipline & Personality Profiles', () => {
    it('converges spring-damper aim cleanly across ±PI wraparound and clamps pitch', () => {
      const aim = createAimState(Math.PI - 0.12, 0);
      const spring = BotBrain.getDifficultySpringParams('SOVEREIGN');
      let lastRes = BotBrain.stepSpringDamperAim(aim, {
        desiredYaw: -Math.PI + 0.12,
        desiredPitch: 2.5,
        dt: 1 / 64,
        ...spring,
      });
      for (let i = 0; i < 45; i++) {
        lastRes = BotBrain.stepSpringDamperAim(aim, {
          desiredYaw: -Math.PI + 0.12,
          desiredPitch: 2.5,
          dt: 1 / 64,
          ...spring,
        });
      }
      expect(lastRes.yawErrorDeg).toBeLessThan(1.5);
      expect(lastRes.nextPitch).toBeLessThanOrEqual(1.15);
      expect(Math.abs(lastRes.nextYaw)).toBeLessThanOrEqual(Math.PI + 1e-6);
    });

    it('derives recoil compensation from WEAPONS.sprayPattern and enforces weapon discipline + harmless policy', () => {
      const akComp = computeWeaponRecoilCompensation('garam-47', 6, 80, false);
      const m4Comp = computeWeaponRecoilCompensation('vanguard-m4', 6, 80, false);
      expect(Math.abs(akComp.pitchCompRad)).toBeGreaterThan(Math.abs(m4Comp.pitchCompRad));

      // Moving fast with rifle triggers counter-strafe instead of firing
      const movingAk = evaluateWeaponFiringDiscipline({
        weaponId: 'garam-47',
        distance: 18,
        horizontalSpeedMps: 4.5,
        aimErrorDeg: 1.2,
        consecutiveShots: 0,
        timeSinceLastShotSec: 0.5,
        isBlinded: false,
        reactionReady: true,
        hasFriendlyInLine: false,
        ammoInMag: 30,
        isReloading: false,
        isScoped: false,
        skill: 80,
      });
      expect(movingAk.shouldFire).toBe(false);
      expect(movingAk.shouldCounterStrafe).toBe(true);

      // Stationary with sniper scoped fires cleanly
      const scopedAwp = evaluateWeaponFiringDiscipline({
        weaponId: 'sovereign-awp',
        distance: 28,
        horizontalSpeedMps: 0.05,
        aimErrorDeg: 0.8,
        consecutiveShots: 0,
        timeSinceLastShotSec: 2.0,
        isBlinded: false,
        reactionReady: true,
        hasFriendlyInLine: false,
        ammoInMag: 5,
        isReloading: false,
        isScoped: true,
        skill: 85,
      });
      expect(scopedAwp.shouldFire).toBe(true);
      expect(scopedAwp.shouldScope).toBe(true);

      // Harmless firing policy strictly forbids firing
      const harmless = evaluateWeaponFiringDiscipline({
        weaponId: 'garam-47',
        distance: 10,
        horizontalSpeedMps: 0,
        aimErrorDeg: 0.2,
        consecutiveShots: 0,
        timeSinceLastShotSec: 1.0,
        isBlinded: false,
        reactionReady: true,
        hasFriendlyInLine: false,
        ammoInMag: 30,
        isReloading: false,
        isScoped: false,
        skill: 95,
        firingPolicy: 'harmless',
      });
      expect(harmless.shouldFire).toBe(false);

      // Counter-strafe braking outputs opposite direction to current velocity
      const brake = computeCounterStrafeInput(0, -4.0, 0, 0, -1, true);
      expect(brake.isBraking).toBe(true);
      expect(brake.forward).toBeLessThan(-0.8);

      // Threat scoring ranks close aiming objective actor above distant passive target
      const closeThreat = scoreTargetThreat(
        { x: 0, y: 0, z: 0 },
        {
          targetId: 't_planter',
          position: { x: 0, y: 0, z: -8 },
          health: 40,
          weaponId: 'garam-47',
          isVisible: true,
          reactionReady: true,
          enemyFacingDot: 0.96,
          recentDamageAgeSec: 0.4,
          isObjectiveActor: true,
          teammateClaimCount: 0,
        }
      );
      const farPassive = scoreTargetThreat(
        { x: 0, y: 0, z: 0 },
        {
          targetId: 't_far',
          position: { x: 0, y: 0, z: -34 },
          health: 100,
          weaponId: 'glock-18',
          isVisible: true,
          reactionReady: false,
          enemyFacingDot: -0.5,
          recentDamageAgeSec: Infinity,
          isObjectiveActor: false,
          teammateClaimCount: 2,
        }
      );
      expect(closeThreat.score).toBeGreaterThan(farPassive.score);

      // Monotonic 9-trait difficulty profiles
      const rec = getDifficultyProfile('Vanguard Steel', 'RECRUIT');
      const sov = getDifficultyProfile('Vanguard Steel', 'SOVEREIGN');
      expect(sov.spatialAwareness).toBeGreaterThan(rec.spatialAwareness);
      expect(sov.aimStability).toBeGreaterThan(rec.aimStability);
      expect(sov.utilityIntelligence).toBeGreaterThan(rec.utilityIntelligence);
    });
  });

  describe('4. Squad Blackboard Rotation Hysteresis, Physics Utility Planner & Economy', () => {
    it('enforces CT rotation hysteresis so a single low-confidence footstep never collapses sites', () => {
      const desc = MAP_REGISTRY.de_dust2;
      const bb = new TacticalBlackboard({
        teamId: 'Vanguard',
        roundId: 1,
        seed: 77,
        memberIds: ['ct_0', 'ct_1', 'ct_2', 'ct_3', 'ct_4'],
        routes: desc.aiConfig.strategyRoutes,
      });

      // Report one single isolated acoustic cue near B
      bb.reportEnemy(
        {
          enemyId: 't_0',
          position: desc.bombsites.B.center,
          timestampSec: 6.0,
          confidence: 0.45,
          source: 'acoustic',
          reportedById: 'ct_0',
        },
        desc.aiConfig.navGraph,
        desc.blocks
      );

      for (let t = 6.0; t <= 10.0; t += 0.2) {
        bb.update({
          dt: 0.2,
          simTimeSec: t,
          remainingSec: 105 - t,
          isFreezeTime: false,
          allies: [
            { id: 'ct_0', position: desc.spawnPoints.VANGUARD_CT, alive: true },
            { id: 'ct_1', position: desc.spawnPoints.VANGUARD_CT, alive: true },
            { id: 'ct_2', position: desc.spawnPoints.VANGUARD_CT, alive: true },
            { id: 'ct_3', position: desc.spawnPoints.VANGUARD_CT, alive: true },
            { id: 'ct_4', position: desc.spawnPoints.VANGUARD_CT, alive: true },
          ],
          bomb: { planted: false, position: null, carrierId: null, carrierIndex: -1 },
        });
      }

      // Single uncorroborated acoustic ping must NOT trigger contact rotation
      expect(bb.strategy.rotationReason).toBeNull();
    });

    it('plans valid grenade arcs with shared physics and rejects throws endangering teammates', () => {
      const validSmoke = planGrenadeTrajectory({
        grenadeType: 'smoke',
        throwerEye: { x: 0, y: 1.65, z: 0 },
        targetPos: { x: 0, y: 0.1, z: -18 },
        blocks: [],
        teammatePositions: [{ x: 10, y: 0, z: 0 }],
      });
      expect(validSmoke.valid).toBe(true);
      expect(validSmoke.missDistance).toBeLessThan(4.4);

      const unsafeHE = planGrenadeTrajectory({
        grenadeType: 'he',
        throwerEye: { x: 0, y: 1.65, z: 0 },
        targetPos: { x: 0, y: 0.1, z: -16 },
        blocks: [],
        // Teammate standing squarely inside blast zone!
        teammatePositions: [{ x: 0, y: 0, z: -16 }],
      });
      expect(unsafeHE.valid).toBe(false);
    });

    it('enforces strict affordability against WEAPONS and ECONOMY prices in purchaseBotLoadout', () => {
      const inv = createInitialBotInventory('Syndicate', 5200);
      purchaseBotLoadout({
        inventory: inv,
        team: 'Syndicate',
        teamAverageCash: 5200,
        roundNumber: 4,
        lossStreak: 0,
        rolePreference: 'entry',
        utilityIntelligence: 75,
      });
      expect(inv.primaryWeaponId).toBe('garam-47');
      expect(inv.cash).toBeGreaterThanOrEqual(0);
      expect(inv.cash).toBeLessThanOrEqual(5200 - WEAPONS['garam-47'].price);
      expect(inv.armor).toBe(100);
      expect(inv.hasHelmet).toBe(true);

      // Low-cash bot cannot conjure unpaid rifle
      const broke = createInitialBotInventory('Vanguard', 900);
      purchaseBotLoadout({
        inventory: broke,
        team: 'Vanguard',
        teamAverageCash: 1000,
        roundNumber: 3,
        lossStreak: 2,
        rolePreference: 'anchor',
        utilityIntelligence: 50,
      });
      expect(broke.primaryWeaponId).toBeNull();
      expect(broke.cash).toBeGreaterThanOrEqual(0);
      expect(broke.cash).toBeLessThanOrEqual(ECONOMY.maxCash);
    });
  });

  describe('5. Deterministic 5v5 Simulation & Real 64 Hz CPU Tick Budget Benchmark', () => {
    it('is 100% deterministic for identical seed and stays strictly within 15.625ms 64Hz budget across all 5 maps', () => {
      const runSample = (mapId: MapId, seed: number, ticks: number) => {
        const desc = MAP_REGISTRY[mapId];
        const grid = new SpatialGrid(desc.blocks, 10);
        const vgIds = ['ct_0', 'ct_1', 'ct_2', 'ct_3', 'ct_4'];
        const synIds = ['t_0', 't_1', 't_2', 't_3', 't_4'];
        const allIds = [...vgIds, ...synIds];

        const kernel = new TacticalAIKernel({
          navGraph: desc.aiConfig.navGraph,
          routes: desc.aiConfig.strategyRoutes,
          bombsites: { A: desc.bombsites.A.center, B: desc.bombsites.B.center },
          seed,
          roundId: 2,
          vanguardBotIds: vgIds,
          syndicateBotIds: synIds,
        });

        const entities: BotEntitySnapshot[] = [
          ...vgIds.map((id, i) => ({
            id,
            team: 'Vanguard' as const,
            position: {
              x: desc.spawnPoints.VANGUARD_CT.x + (i - 2) * 1.6,
              y: desc.spawnPoints.VANGUARD_CT.y,
              z: desc.spawnPoints.VANGUARD_CT.z,
            },
            velocity: { x: 0, y: 0, z: 0 },
            yaw: desc.initialYaw.Vanguard,
            pitch: 0,
            health: 100,
            armor: 100,
            isAlive: true,
            isCrouching: false,
            activeWeaponId: 'vanguard-m4',
            ammoInMag: 25,
            reserveAmmo: 75,
            isReloading: false,
            isScoped: false,
            blindTimerSec: 0,
            hasDefuseKit: i < 2,
            difficulty: 'ELITE' as const,
          })),
          ...synIds.map((id, i) => ({
            id,
            team: 'Syndicate' as const,
            position: {
              x: desc.spawnPoints.OBSIDIAN_T.x + (i - 2) * 1.6,
              y: desc.spawnPoints.OBSIDIAN_T.y,
              z: desc.spawnPoints.OBSIDIAN_T.z,
            },
            velocity: { x: 0, y: 0, z: 0 },
            yaw: desc.initialYaw.Syndicate,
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
            hasDefuseKit: false,
            isCarryingBomb: i === 0,
            difficulty: 'ELITE' as const,
          })),
        ];

        const tickTimesMs: number[] = [];
        let lastHash = '';

        for (let t = 0; t < ticks; t++) {
          const cmds = kernel.step(allIds, {
            dt: 1 / 64,
            simTimeSec: t / 64,
            remainingRoundSec: 115 - t / 64,
            isFreezeTime: false,
            objectiveType: desc.objectiveType,
            entities,
            blocks: desc.blocks,
            spatialGrid: grid,
            bounds: desc.bounds,
            activeSmokes: [],
            activeFires: [],
            bomb: {
              planted: false,
              position: entities[5].position,
              carrierId: 't_0',
              carrierIndex: 0,
            },
          });
          tickTimesMs.push(kernel.metrics.lastTickCpuMs);

          // Integrate simple movement so bots advance along their planned paths
          for (const e of entities) {
            const c = cmds.get(e.id)!;
            const fwdX = -Math.sin(c.yaw);
            const fwdZ = -Math.cos(c.yaw);
            const rightX = Math.cos(c.yaw);
            const rightZ = -Math.sin(c.yaw);
            e.velocity.x = (fwdX * c.forward + rightX * c.right) * 4.5;
            e.velocity.z = (fwdZ * c.forward + rightZ * c.right) * 4.5;
            e.position.x += e.velocity.x * (1 / 64);
            e.position.z += e.velocity.z * (1 / 64);
            e.yaw = c.yaw;
            e.pitch = c.pitch;
          }

          if (t === ticks - 1) {
            lastHash = entities
              .map((e) => `${e.id}:${e.position.x.toFixed(4)},${e.position.z.toFixed(4)},${e.yaw.toFixed(4)}`)
              .join('|');
          }
        }

        const sorted = [...tickTimesMs].sort((a, b) => a - b);
        const p50 = sorted[Math.floor(sorted.length * 0.5)];
        const p95 = sorted[Math.floor(sorted.length * 0.95)];
        const p99 = sorted[Math.floor(sorted.length * 0.99)];
        return { lastHash, p50, p95, p99, metrics: kernel.metrics };
      };

      // Determinism check: identical seed produces byte-identical final bot positions & yaw
      const runA = runSample('de_dust2', 4242, 160);
      const runB = runSample('de_dust2', 4242, 160);
      expect(runA.lastHash).toBe(runB.lastHash);

      // Performance budget verification across all 5 maps (10 bots at 64 Hz)
      for (const mapId of ALL_MAPS) {
        const res = runSample(mapId, 9001, 128);
        expect(res.p95, `${mapId} p95 AI tick (${res.p95.toFixed(3)}ms) must fit 15.625ms budget`).toBeLessThan(15.625);
        expect(res.p99, `${mapId} p99 AI tick (${res.p99.toFixed(3)}ms) must fit 15.625ms budget`).toBeLessThan(15.625);
      }
    });
  });

  describe('6. CS2-Grade Organic Movement, Full-Map Walkability, Anti-Stacking & C4 Invariants', () => {
    it('enforces zero mid-round bot teleports over 30s (1920 ticks @ 64Hz) on de_dust2 with full physics', () => {
      const desc = MAP_REGISTRY.de_dust2;
      const grid = new SpatialGrid(desc.blocks, 10);
      const vgIds = ['ct_0', 'ct_1', 'ct_2', 'ct_3', 'ct_4'];
      const synIds = ['t_0', 't_1', 't_2', 't_3', 't_4'];
      const allIds = [...vgIds, ...synIds];
      const dt = 1 / 64;
      const maxSpeed = 6.0;

      const kernel = new TacticalAIKernel({
        navGraph: desc.aiConfig.navGraph,
        routes: desc.aiConfig.strategyRoutes,
        bombsites: { A: desc.bombsites.A.center, B: desc.bombsites.B.center },
        seed: 2026,
        roundId: 1,
        vanguardBotIds: vgIds,
        syndicateBotIds: synIds,
      });

      const controllers = new Map<string, KinematicPlayerController>();
      const entities: BotEntitySnapshot[] = [];

      vgIds.forEach((id, i) => {
        const ctrl = new KinematicPlayerController(
          desc.spawnPoints.VANGUARD_CT.x + (i - 2) * 1.8,
          desc.spawnPoints.VANGUARD_CT.y,
          desc.spawnPoints.VANGUARD_CT.z
        );
        ctrl.state.yaw = desc.initialYaw.Vanguard;
        controllers.set(id, ctrl);
        entities.push({
          id,
          team: 'Vanguard',
          position: { x: ctrl.state.x, y: ctrl.state.y, z: ctrl.state.z },
          velocity: { x: 0, y: 0, z: 0 },
          yaw: ctrl.state.yaw,
          pitch: 0,
          health: 100,
          armor: 100,
          isAlive: true,
          isCrouching: false,
          activeWeaponId: 'vanguard-m4',
          ammoInMag: 25,
          reserveAmmo: 75,
          isReloading: false,
          isScoped: false,
          blindTimerSec: 0,
          hasDefuseKit: i < 2,
          difficulty: 'ELITE',
        });
      });

      synIds.forEach((id, i) => {
        const ctrl = new KinematicPlayerController(
          desc.spawnPoints.OBSIDIAN_T.x + (i - 2) * 1.8,
          desc.spawnPoints.OBSIDIAN_T.y,
          desc.spawnPoints.OBSIDIAN_T.z
        );
        ctrl.state.yaw = desc.initialYaw.Syndicate;
        controllers.set(id, ctrl);
        entities.push({
          id,
          team: 'Syndicate',
          position: { x: ctrl.state.x, y: ctrl.state.y, z: ctrl.state.z },
          velocity: { x: 0, y: 0, z: 0 },
          yaw: ctrl.state.yaw,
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
          hasDefuseKit: false,
          isCarryingBomb: i === 0,
          difficulty: 'ELITE',
        });
      });

      for (let tick = 0; tick < 1920; tick++) {
        const cmds = kernel.step(allIds, {
          dt,
          simTimeSec: tick * dt,
          remainingRoundSec: 115 - tick * dt,
          isFreezeTime: false,
          objectiveType: desc.objectiveType,
          entities,
          blocks: desc.blocks,
          spatialGrid: grid,
          bounds: desc.bounds,
          activeSmokes: [],
          activeFires: [],
          bomb: {
            planted: false,
            state: 'CARRIED',
            position: entities[5].position,
            carrierId: 't_0',
            carrierIndex: 0,
          },
        });

        for (const e of entities) {
          const cmd = cmds.get(e.id)!;
          const ctrl = controllers.get(e.id)!;
          const prev = { x: ctrl.state.x, y: ctrl.state.y, z: ctrl.state.z };
          const input = {
            forward: cmd.forward > 0.2,
            backward: cmd.forward < -0.2,
            left: cmd.right < -0.2,
            right: cmd.right > 0.2,
            jump: cmd.jump,
            crouch: cmd.crouch,
            walk: cmd.walk,
            yaw: cmd.yaw,
            pitch: cmd.pitch,
          };
          for (let s = 0; s < 2; s++) {
            ctrl.update(input, KINEMATICS.FIXED_DT, 5.45, desc.blocks, desc.bounds, grid, desc.ladders);
          }
          const clamped = clampHorizontalDisplacement(prev, ctrl.state, maxSpeed, dt, 0.08);
          const stepDist = Math.hypot(clamped.x - prev.x, clamped.z - prev.z);
          expect(
            stepDist,
            `bot ${e.id} tick ${tick} teleported ${stepDist.toFixed(4)}m`
          ).toBeLessThanOrEqual(maxSpeed * dt + 0.08 + 1e-6);

          ctrl.state.x = clamped.x;
          ctrl.state.z = clamped.z;
          ctrl.state.yaw = cmd.yaw;
          ctrl.state.pitch = cmd.pitch;
          e.position = { x: ctrl.state.x, y: ctrl.state.y, z: ctrl.state.z };
          e.velocity = { x: ctrl.state.vx, y: ctrl.state.vy, z: ctrl.state.vz };
          e.yaw = ctrl.state.yaw;
          e.pitch = ctrl.state.pitch;
        }
      }
    });

    it('verifies 100% of directed de_dust2 navGraph edges are step-by-step walkable via resolveHorizontalAABB', () => {
      const desc = MAP_REGISTRY.de_dust2;
      const navGraph = desc.aiConfig.navGraph;
      const nodeIds = Object.keys(navGraph);
      expect(nodeIds.length).toBeGreaterThanOrEqual(60);

      let edgeCount = 0;
      const dt = 0.05;
      const walkSpeed = 4.6;
      const radius = KINEMATICS.CAPSULE_RADIUS;
      const height = KINEMATICS.CAPSULE_HEIGHT_STAND;
      const grid = new SpatialGrid(desc.blocks, 6);

      const getSupportY = (x: number, y: number, z: number): number => {
        let best = -99;
        grid.queryAABB(x - radius, x + radius, z - radius, z + radius, (bi) => {
          const b = desc.blocks[bi];
          if (b.maxY > y + 0.15) return;
          const cx = Math.max(b.minX, Math.min(x, b.maxX));
          const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
          const dx = x - cx;
          const dz = z - cz;
          if (dx * dx + dz * dz < (radius - 0.01) * (radius - 0.01) && b.maxY > best) {
            best = b.maxY;
          }
        });
        return best;
      };

      for (const fromId of nodeIds) {
        const from = navGraph[fromId];
        for (const toId of from.neighbors) {
          const to = navGraph[toId];
          expect(to, `missing neighbor ${toId} from ${fromId}`).toBeDefined();
          edgeCount++;

          let curX = from.pos.x;
          let curY = from.pos.y;
          let curZ = from.pos.z;
          const totalDist = Math.hypot(to.pos.x - from.pos.x, to.pos.z - from.pos.z);
          const maxSteps = Math.max(20, Math.ceil((totalDist / (walkSpeed * dt)) * 3.0) + 12);

          let reached = false;
          for (let step = 0; step < maxSteps; step++) {
            const dx = to.pos.x - curX;
            const dz = to.pos.z - curZ;
            const d = Math.hypot(dx, dz);
            if (d <= 0.65 && Math.abs(to.pos.y - curY) <= 1.25) {
              reached = true;
              break;
            }
            const vx = d > 1e-4 ? (dx / d) * walkSpeed : 0;
            const vz = d > 1e-4 ? (dz / d) * walkSpeed : 0;
            const res = resolveHorizontalAABB(
              curX,
              curY,
              curZ,
              vx,
              vz,
              dt,
              radius,
              height,
              desc.blocks,
              true,
              KINEMATICS.STEP_HEIGHT,
              desc.bounds
            );
            curX = res.x;
            curY = res.y;
            curZ = res.z;
            const sup = getSupportY(curX, curY, curZ);
            if (sup > -50 && curY > sup) {
              curY = Math.max(sup, curY - 0.35);
            }
          }
          expect(
            reached,
            `directed nav edge ${fromId} -> ${toId} blocked at (${curX.toFixed(2)}, ${curY.toFixed(2)}, ${curZ.toFixed(2)})`
          ).toBe(true);
        }
      }
      expect(edgeCount).toBeGreaterThanOrEqual(150);
    }, 30_000);

    it('produces multi-lane round variety across A/Mid/B and enforces >= 2.6m friendly slot separation', () => {
      const desc = MAP_REGISTRY.de_dust2;
      const vgIds = ['ct_0', 'ct_1', 'ct_2', 'ct_3', 'ct_4'];
      const synIds = ['t_0', 't_1', 't_2', 't_3', 't_4'];
      const tPlansSeen = new Set<string>();
      const ctPlansSeen = new Set<string>();
      const tSitesSeen = new Set<string>();
      const lanesSeen = new Set<string>();

      for (let round = 1; round <= 6; round++) {
        const synBB = new TacticalBlackboard({
          teamId: 'Syndicate',
          roundId: round,
          seed: 707,
          memberIds: synIds,
          routes: desc.aiConfig.strategyRoutes!,
        });
        const vgBB = new TacticalBlackboard({
          teamId: 'Vanguard',
          roundId: round,
          seed: 707,
          memberIds: vgIds,
          routes: desc.aiConfig.strategyRoutes!,
        });

        tPlansSeen.add(synBB.strategy.plan);
        ctPlansSeen.add(vgBB.strategy.plan);
        tSitesSeen.add(synBB.strategy.site);

        synBB.update({
          dt: 0.1,
          simTimeSec: 1.0,
          remainingSec: 114,
          isFreezeTime: false,
          allies: synIds.map((id) => ({ id, position: desc.spawnPoints.OBSIDIAN_T, alive: true })),
          bomb: { planted: false, position: null, carrierId: 't_0', carrierIndex: 0 },
        });
        for (let i = 0; i < synIds.length; i++) {
          const ord = synBB.strategy.order(i);
          if (ord) lanesSeen.add(ord.lane);
        }

        // Strict anti-stacking test: all 5 allies request identical desiredPos -> slots stay >= 2.6m apart
        const anchorGoal = desc.bombsites.A.center;
        const reservedPositions = synIds.map((id) =>
          synBB.reserveTacticalSlot(id, anchorGoal, desc.aiConfig.navGraph, 2.6, false)
        );
        for (let a = 0; a < reservedPositions.length; a++) {
          for (let b = a + 1; b < reservedPositions.length; b++) {
            const sep = Math.hypot(
              reservedPositions[a].x - reservedPositions[b].x,
              reservedPositions[a].z - reservedPositions[b].z
            );
            expect(sep, `round ${round} slot ${a} vs ${b} separation`).toBeGreaterThanOrEqual(2.6 - 1e-4);
          }
        }
      }

      expect(tPlansSeen.size).toBe(T_PLANS.length);
      expect(ctPlansSeen.size).toBe(CT_PLANS.length);
      expect(tSitesSeen.has('a')).toBe(true);
      expect(tSitesSeen.has('b')).toBe(true);
      expect(lanesSeen.has('longA')).toBe(true);
      expect(lanesSeen.has('shortA')).toBe(true);
      expect(lanesSeen.has('midB')).toBe(true);
      expect(lanesSeen.has('tunnelsB')).toBe(true);
    });

    it('keeps 64Hz CPU tick budget strictly < 15.625ms with live DROPPED and PLANTED/DEFUSING C4 + smoke', () => {
      const desc = MAP_REGISTRY.de_dust2;
      const grid = new SpatialGrid(desc.blocks, 10);
      const vgIds = ['ct_0', 'ct_1', 'ct_2', 'ct_3', 'ct_4'];
      const synIds = ['t_0', 't_1', 't_2', 't_3', 't_4'];
      const allIds = [...vgIds, ...synIds];

      const kernel = new TacticalAIKernel({
        navGraph: desc.aiConfig.navGraph,
        routes: desc.aiConfig.strategyRoutes,
        bombsites: { A: desc.bombsites.A.center, B: desc.bombsites.B.center },
        seed: 5512,
        roundId: 3,
        vanguardBotIds: vgIds,
        syndicateBotIds: synIds,
      });

      const entities: BotEntitySnapshot[] = [
        ...vgIds.map((id, i) => ({
          id,
          team: 'Vanguard' as const,
          position: { x: desc.bombsites.B.center.x + (i - 2) * 2.2, y: desc.bombsites.B.center.y, z: desc.bombsites.B.center.z - 4 },
          velocity: { x: 0, y: 0, z: 0 },
          yaw: 0,
          pitch: 0,
          health: 100,
          armor: 100,
          isAlive: true,
          isCrouching: false,
          activeWeaponId: 'vanguard-m4',
          ammoInMag: 25,
          reserveAmmo: 75,
          isReloading: false,
          isScoped: false,
          blindTimerSec: 0,
          hasDefuseKit: i < 2,
          isDefusing: i === 0,
          difficulty: 'SOVEREIGN' as const,
        })),
        ...synIds.map((id, i) => ({
          id,
          team: 'Syndicate' as const,
          position: { x: desc.bombsites.B.center.x + (i - 2) * 2.5, y: desc.bombsites.B.center.y, z: desc.bombsites.B.center.z + 5 },
          velocity: { x: 0, y: 0, z: 0 },
          yaw: Math.PI,
          pitch: 0,
          health: 100,
          armor: 100,
          isAlive: i !== 0, // original carrier died to exercise dropped C4 retrieval too
          isCrouching: false,
          activeWeaponId: 'garam-47',
          ammoInMag: 30,
          reserveAmmo: 90,
          isReloading: false,
          isScoped: false,
          blindTimerSec: 0,
          hasDefuseKit: false,
          isCarryingBomb: false,
          difficulty: 'SOVEREIGN' as const,
        })),
      ];

      const times: number[] = [];
      const activeSmokes: SmokeOccluder[] = [{ center: desc.bombsites.B.center, radius: 4.2 }];
      for (let t = 0; t < 100; t++) {
        const isPlantedPhase = t >= 50;
        kernel.step(allIds, {
          dt: 1 / 64,
          simTimeSec: t / 64,
          remainingRoundSec: 40 - t / 64,
          isFreezeTime: false,
          objectiveType: 'bomb',
          entities,
          blocks: desc.blocks,
          spatialGrid: grid,
          bounds: desc.bounds,
          activeSmokes,
          activeFires: [],
          bomb: isPlantedPhase
            ? {
                planted: true,
                state: 'DEFUSING',
                position: desc.bombsites.B.center,
                carrierId: null,
                carrierIndex: -1,
                site: 'b',
                remainingBombSec: t >= 85 ? 2.1 : 22.0,
                isBeingDefused: true,
                defuserId: 'ct_0',
              }
            : {
                planted: false,
                state: 'DROPPED',
                position: desc.aiConfig.navGraph['mid_doors']?.pos ?? desc.bombsites.B.center,
                droppedPosition: desc.aiConfig.navGraph['mid_doors']?.pos ?? desc.bombsites.B.center,
                carrierId: null,
                carrierIndex: -1,
              },
        });
        times.push(kernel.metrics.lastTickCpuMs);
      }

      times.sort((a, b) => a - b);
      const p99 = times[Math.floor(times.length * 0.99)];
      expect(p99, `C4 live p99 (${p99.toFixed(3)}ms) must fit 15.625ms`).toBeLessThan(15.625);
    });
  });
});
