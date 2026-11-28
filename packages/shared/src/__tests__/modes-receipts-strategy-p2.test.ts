import { describe, it, expect } from 'vitest';
import {
  getModeRules,
  deathmatchKillPoints,
  MatchSimulation,
  BinaryCodec,
  isEquipmentReceiptRefundable,
  EquipmentReceiptEntry,
  DEFAULT_TEAM_LOADOUTS,
  sanitizeFactionLoadout,
  BotRoundStrategy,
  BotStrategyRoutes,
  BotBrain,
  NetOperatorState,
} from '../index.js';

describe('P2: MatchModes (Casual 10v10 / DM), 20-Player BinaryCodec, Receipts, Loadouts & BotRoundStrategy', () => {
  it('configures Competitive MR12, Casual MR8 (10v10 free armor+kit), and FFA Deathmatch rules + points', () => {
    const comp = new MatchSimulation({ mode: 'competitive' });
    expect(comp.maxRounds).toBe(24);
    expect(comp.rules.maxPlayers).toBe(10);

    const casual = new MatchSimulation({ mode: 'casual' });
    expect(casual.maxRounds).toBe(15);
    expect(casual.roundsToWin).toBe(8);
    expect(casual.rules.maxPlayers).toBe(20);
    expect(casual.rules.freeArmorAndHelmet).toBe(true);
    expect(casual.rules.freeDefuseKit).toBe(true);
    expect(casual.rules.friendlyFire).toBe(false);

    const dm = getModeRules('deathmatch');
    expect(dm.respawnDelaySec).toBe(2);
    expect(dm.spawnProtectionSec).toBe(10);
    expect(deathmatchKillPoints('garam-karambit')).toBe(25);
    expect(deathmatchKillPoints('glock-18')).toBeGreaterThanOrEqual(16);
    expect(deathmatchKillPoints('garam-47')).toBeGreaterThanOrEqual(8);
  });

  it('encodes & decodes up to 20 simultaneous operators cleanly in BinaryCodec for 10v10 Casual', () => {
    const players: NetOperatorState[] = Array.from({ length: 20 }, (_, i) => ({
      id: `p_${i}`,
      entitySlot: i,
      name: `Op_${i}`,
      team: i < 10 ? 'Vanguard' : 'Syndicate',
      x: i * 1.5,
      y: 0.5,
      z: -i * 0.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0.25,
      pitch: 0,
      health: 100,
      armor: 100,
      hasHelmet: true,
      hasDefuseKit: i < 10,
      activeWeapon: 'garam-47',
      currentAmmo: 30,
      reserveAmmo: 90,
      isScoped: false,
      isReloading: false,
      isCrouching: false,
      isDead: false,
      ping: 15,
      kills: i,
      deaths: 0,
    }));

    const encoded = BinaryCodec.encodeSnapshot({
      tick: 128,
      serverTimestamp: 5000,
      lastAckSeq: 42,
      roundPhase: 'ROUND_LIVE',
      roundTime: 95,
      ctScore: 4,
      tScore: 3,
      bomb: {
        isPlanted: false,
        site: null,
        x: 0,
        y: 0,
        z: 0,
        timeRemaining: 0,
        plantProgress: 0,
        defuseProgress: 0,
      },
      players,
    });

    const decoded = BinaryCodec.decodeSnapshot(encoded)!;
    expect(decoded).not.toBeNull();
    expect(decoded.players).toHaveLength(20);
    expect(decoded.players[19].entitySlot).toBe(19);
    expect(decoded.players[19].x).toBeCloseTo(19 * 1.5, 1);
  });

  it('invalidates armor refunds upon taking damage & enforces 15-slot faction loadouts', () => {
    const receipts: EquipmentReceiptEntry[] = [
      {
        kind: 'kevlar',
        price: 650,
        beforeArmor: 0,
        beforeHelmet: false,
        beforeKit: false,
        afterArmor: 100,
        afterHelmet: false,
        afterKit: false,
        damagedAfterPurchase: false,
      },
    ];
    expect(isEquipmentReceiptRefundable(receipts, 'kevlar', 100, false, false)).toBe(true);

    // Damage invalidates refund
    receipts[0].damagedAfterPurchase = true;
    expect(isEquipmentReceiptRefundable(receipts, 'kevlar', 100, false, false)).toBe(false);

    expect(DEFAULT_TEAM_LOADOUTS.Vanguard).toHaveLength(15);
    expect(DEFAULT_TEAM_LOADOUTS.Syndicate).toHaveLength(15);
    // Reject T-only Glock-18 from Vanguard loadout while keeping valid picks
    const cleaned = sanitizeFactionLoadout('Vanguard', [
      'usp-s', 'desert-eagle', 'glock-18', 'vanguard-m4', 'm4a4',
    ]);
    expect(cleaned).not.toContain('glock-18');
    expect(cleaned).toContain('vanguard-m4');
  });

  it('executes BotRoundStrategy plans, resistance/plant rotations & reciprocal right-pass steering', () => {
    const routes: BotStrategyRoutes = {
      directRotations: true,
      lanes: {
        longA: [{ position: { x: 20, y: 0, z: -10 }, radius: 2, timeout: 5 }],
        shortA: [{ position: { x: 5, y: 0, z: -8 }, radius: 2, timeout: 5 }],
        tunnelsB: [{ position: { x: -20, y: 0, z: -10 }, radius: 2, timeout: 5 }],
        midB: [{ position: { x: 0, y: 0, z: -5 }, radius: 2, timeout: 5 }],
      },
      sites: { a: { x: 22, y: 0, z: -25 }, b: { x: -22, y: 0, z: -25 } },
      anchors: {
        a: [{ x: 24, y: 0, z: -26 }, { x: 18, y: 0, z: -24 }],
        b: [{ x: -24, y: 0, z: -26 }, { x: -18, y: 0, z: -24 }],
      },
    };

    const strat = new BotRoundStrategy({
      team: 'Syndicate',
      round: 1,
      seed: 42,
      members: [0, 1, 2, 3, 4],
      routes,
    });
    strat.update({
      dt: 0.5,
      remainingSec: 90,
      allies: [0, 1, 2, 3, 4].map((index) => ({
        index,
        position: { x: 0, y: 0, z: 0 },
        alive: true,
      })),
      reports: [],
      bomb: { planted: false, position: null, carrierIndex: 0 },
    });
    expect(strat.order(0)).not.toBeNull();

    // Planted bomb at B forces convergence onto B site
    strat.update({
      dt: 0.5,
      remainingSec: 35,
      allies: [{ index: 0, position: { x: -20, y: 0, z: -20 }, alive: true }],
      reports: [],
      bomb: { planted: true, position: { x: -22, y: 0, z: -25 }, carrierIndex: -1, site: 'b' },
    });
    expect(strat.rotationReason).toBe('plant');
    expect(strat.site).toBe('b');

    // Symmetrical reciprocal right-hand passing deflection prevents oncoming zero-lock
    const sep = BotBrain.computeCorridorSeparation(
      { x: 0, y: 0, z: 0 },
      0,
      -1,
      0,
      [{ x: 0, y: 0, z: -1.1 }]
    );
    const sepOpp = BotBrain.computeCorridorSeparation(
      { x: 0, y: 0, z: -1.1 },
      0,
      1,
      1,
      [{ x: 0, y: 0, z: 0 }]
    );
    expect(Math.abs(sep.dirX)).toBeGreaterThan(0.05);
    expect(sep.dirX * sepOpp.dirX).toBeLessThan(0);
    expect(sep.speedMultiplier).toBeGreaterThan(0.4);
  });
});
