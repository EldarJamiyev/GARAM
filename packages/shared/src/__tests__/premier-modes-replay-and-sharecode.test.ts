import { describe, it, expect } from 'vitest';
import {
  createPremierVetoSession,
  applyPremierBan,
  applyPremierSidePick,
  computeCsRatingDelta,
  getCsRatingTierVisual,
  createArmsRacePlayerState,
  registerArmsRaceKill,
  ARMS_RACE_LADDER,
  MatchSimulation,
  getModeRules,
  MatchAnalyticsTracker,
  CstvReplayRecorder,
  encodeCrosshairShareCode,
  decodeCrosshairShareCode,
} from '../index.js';

describe('CS2 Premier Veto/CSR, MR3 Overtime, Timeouts, Wingman/Arms Race, CSTV Replay & Share Codes', () => {
  it('runs the full 7-map Premier Pick/Ban Veto sequence (Ban 2 -> Ban 3 -> Ban 1 -> Side Pick)', () => {
    const veto = createPremierVetoSession();
    expect(veto.phase).toBe('TEAM_A_BAN_2');

    // Team B cannot ban out of turn
    expect(applyPremierBan(veto, 'B', 'de_mirage')).toBe(false);

    expect(applyPremierBan(veto, 'A', 'de_vertigo')).toBe(true);
    expect(applyPremierBan(veto, 'A', 'de_nuke')).toBe(true);
    expect(veto.phase).toBe('TEAM_B_BAN_3');

    expect(applyPremierBan(veto, 'B', 'de_inferno')).toBe(true);
    expect(applyPremierBan(veto, 'B', 'de_ancient')).toBe(true);
    expect(applyPremierBan(veto, 'B', 'de_mirage')).toBe(true);
    expect(veto.phase).toBe('TEAM_A_BAN_1');

    expect(applyPremierBan(veto, 'A', 'de_dust2')).toBe(true);
    expect(veto.phase).toBe('TEAM_B_PICK_SIDE');
    expect(veto.selectedMap).toBe('de_anubis');

    expect(applyPremierSidePick(veto, 'Vanguard')).toBe(true);
    expect(veto.phase).toBe('COMPLETE');
    expect(veto.teamAStartingFaction).toBe('Syndicate');
  });

  it('computes CS Rating (CSR) color tiers and 5,000-band floor protection', () => {
    expect(getCsRatingTierVisual(16450).tierName).toContain('Purple');
    expect(getCsRatingTierVisual(31200).tierName).toContain('Gold');

    // Player at 15,040 losing a match stops at the 15,000 tier floor once!
    const protectedLoss = computeCsRatingDelta(15040, 15000, 'loss');
    expect(protectedLoss.nextCsr).toBe(15000);

    const streakWin = computeCsRatingDelta(15000, 16500, 'win', 3);
    expect(streakWin.delta).toBeGreaterThan(200);
  });

  it('triggers MR3 ($10,000) Overtime at 12-12 in Premier mode and enforces 4x 30s Tactical Timeouts', () => {
    const sim = new MatchSimulation({ mode: 'premier' });
    expect(sim.requestTacticalTimeout('Vanguard')).toBe(true);
    expect(sim.ctTimeoutsRemaining).toBe(3);
    expect(sim.phaseTimer).toBeGreaterThan(35);

    sim.ctScore = 12;
    sim.tScore = 11;
    sim.round = 24;
    const otRes = sim.endRound('Syndicate', 'Syndicate Eliminated Defenders');
    expect(otRes.enteredOvertime).toBe(true);
    expect(otRes.overtimeNumber).toBe(1);
    expect(otRes.overtimeCashGrant).toBe(10000);
    expect(otRes.isMatchComplete).toBe(false);
    expect(sim.roundsToWin).toBe(16);

    // Wingman 2v2 MR8 rules check
    const wingman = getModeRules('wingman');
    expect(wingman.maxPlayers).toBe(4);
    expect(wingman.maxRounds).toBe(16);
  });

  it('advances 16-tier Arms Race ladder, demotes on Knife/Zeus kill, and wins on Golden Knife', () => {
    const killer = createArmsRacePlayerState();
    const victim = createArmsRacePlayerState();
    victim.tierIndex = 4;

    // 2 kills on tier 0 promotes to tier 1
    expect(registerArmsRaceKill(killer, victim, 'garam-47').promoted).toBe(false);
    expect(registerArmsRaceKill(killer, victim, 'garam-47').promoted).toBe(true);
    expect(killer.tierIndex).toBe(1);

    // Zeus kill demotes victim from tier 4 -> tier 3!
    const zeusRes = registerArmsRaceKill(killer, victim, 'zeus-x27');
    expect(zeusRes.victimDemoted).toBe(true);
    expect(victim.tierIndex).toBe(3);

    // Golden Knife tier (tier 15) wins match immediately on knife kill
    killer.tierIndex = ARMS_RACE_LADDER.length - 1;
    const winRes = registerArmsRaceKill(killer, victim, 'garam-karambit');
    expect(winRes.matchWon).toBe(true);
    expect(killer.hasWonMatch).toBe(true);
  });

  it('computes ADR/KAST%/HS% post-match analytics and scrubs CSTV .cs2dem replays + Share Codes', () => {
    const tracker = new MatchAnalyticsTracker();
    tracker.recordPlayerRound('p1', {
      kills: 2,
      headshotKills: 1,
      assists: 0,
      survived: true,
      tradedWithin5Sec: false,
      damageDealt: 185,
      utilityDamageDealt: 32,
      entryDuelResult: 'win',
    });
    tracker.recordPlayerRound('p1', {
      kills: 0,
      headshotKills: 0,
      assists: 0,
      survived: false,
      tradedWithin5Sec: true,
      damageDealt: 45,
      utilityDamageDealt: 12,
      entryDuelResult: 'loss',
    });

    const stats = tracker.computeSummary('p1');
    expect(stats.adr).toBe(115.0);
    expect(stats.kastPercent).toBe(100.0);
    expect(stats.headshotPercent).toBe(50.0);
    expect(stats.entryWinPercent).toBe(50.0);
    expect(stats.utilityDamage).toBe(44);

    // CSTV Demo export/import & tick scrubber
    const rec = new CstvReplayRecorder('de_anubis', 64);
    rec.recordFrame({
      tick: 128,
      round: 1,
      timeSec: 2.0,
      actors: [{ id: 'p1', team: 'Vanguard', pos: { x: 10, y: 0, z: -5 }, yaw: 0, pitch: 0, hp: 100, weaponId: 'm4a4' }],
    });
    rec.recordFrame({
      tick: 256,
      round: 2,
      timeSec: 4.0,
      actors: [{ id: 'p1', team: 'Vanguard', pos: { x: 22, y: 1.2, z: -24 }, yaw: 1.5, pitch: 0, hp: 82, weaponId: 'm4a4' }],
    });
    const rehydrated = CstvReplayRecorder.importDemoJson(rec.exportDemoJson());
    expect(rehydrated.seekToTick(200)?.tick).toBe(256);
    expect(rehydrated.seekToRound(2)?.actors[0].hp).toBe(82);

    // CS2 Crosshair Share Code round-trip + tamper detection
    const spec = {
      thickness: 1.5,
      length: 6.5,
      gap: -2.0,
      outline: true,
      centerDot: false,
      dynamicSpread: true,
      color: '#00ff66',
    };
    const code = encodeCrosshairShareCode(spec);
    expect(code).toMatch(/^CSGO(-[A-Za-z0-9]{5}){5}$/);
    expect(decodeCrosshairShareCode(code)).toEqual(spec);
    // Corrupt last char -> checksum rejects!
    const corrupted = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
    expect(decodeCrosshairShareCode(corrupted)).toBeNull();
  });
});
