import { describe, it, expect } from 'vitest';
import {
  TryParseBool,
  IsValidRoster,
  NormalizeRoster,
  parseMatchZyGet5Config,
  MATCHZY_SIDE_TYPES,
  MatchZyController,
  MatchAnalyticsTracker,
  type MatchZyLiveEvent,
} from '../index.js';

describe('R7 MatchZy 1:1 Get5 Schema, Practice Mode, LiveEvents & HLTV 1.0/2.0 Analytics', () => {
  it('ports MatchConfigJson TryParseBool, IsValidRoster, NormalizeRoster, and SideTypes', () => {
    expect(MATCHZY_SIDE_TYPES).toEqual(['standard', 'always_knife', 'never_knife', 'random']);

    expect(TryParseBool(true)).toEqual({ ok: true, value: true });
    expect(TryParseBool(false)).toEqual({ ok: true, value: false });
    expect(TryParseBool(1)).toEqual({ ok: true, value: true });
    expect(TryParseBool(0)).toEqual({ ok: true, value: false });
    expect(TryParseBool(' 1 ')).toEqual({ ok: true, value: true });
    expect(TryParseBool('FALSE')).toEqual({ ok: true, value: false });
    expect(TryParseBool(2)).toEqual({ ok: false, value: false });
    expect(TryParseBool('maybe')).toEqual({ ok: false, value: false });

    expect(IsValidRoster({ '76561198000000001': 's1mple' })).toBe(true);
    expect(IsValidRoster(['76561198000000001', 76561198000000002])).toBe(true);
    expect(IsValidRoster('not-a-roster')).toBe(false);
    expect(IsValidRoster([true, {}])).toBe(false);

    expect(NormalizeRoster([' 76561198000000001 ', '76561198000000001', 12345])).toEqual({
      '76561198000000001': '',
      '12345': '',
    });
    expect(NormalizeRoster({ '76561198000000001': 'Sovereign' })).toEqual({
      '76561198000000001': 'Sovereign',
    });
  });

  it('parses Get5 config and drives MatchZyController live events, never_knife, and practiceMode', () => {
    const mz = new MatchZyController();
    const received: MatchZyLiveEvent[] = [];
    mz.onLiveEvent((e) => received.push(e));

    const cfg = mz.loadGet5Config(
      {
        matchid: 4207,
        num_maps: 3,
        players_per_team: 5,
        skip_veto: '1',
        side_type: 'never_knife',
        veto_first: 'random',
        maplist: ['de_dust2', 'de_mirage', 'de_anubis'],
        team1: { id: 't1', name: 'Vanguard', players: ['76561198000000001'] },
        team2: { id: 't2', name: 'Syndicate', players: { '76561198000000002': 'Kobra' } },
      },
      () => 0.8
    );

    expect(cfg.matchid).toBe(4207);
    expect(cfg.skip_veto).toBe(true);
    expect(cfg.veto_first).toBe('team2');
    expect(cfg.team1.players).toEqual({ '76561198000000001': '' });
    expect(received[0]).toMatchObject({ event: 'series_start', matchid: 4207, num_maps: 3 });

    // never_knife skips KNIFE_ROUND and goes directly to LIVE + emits going_live
    mz.handleChatCommand('p1', 'Vanguard', '.ready');
    const goLiveRes = mz.handleChatCommand('p2', 'Syndicate', '.ready');
    expect(goLiveRes.startLiveMatchRequired).toBe(true);
    expect(mz.stage).toBe('LIVE');
    expect(received.some((e) => e.event === 'going_live' && e.map_number === 0)).toBe(true);

    const roundEvt = mz.emitRoundEnd({
      roundNumber: 1,
      roundTimeMs: 42500,
      reason: 9,
      winner: { side: 'ct', team: 'team1' },
      team1: { id: 't1', name: 'Vanguard', series_score: 0, score: 1, score_ct: 1, score_t: 0, players: [] },
      team2: { id: 't2', name: 'Syndicate', series_score: 0, score: 0, score_ct: 0, score_t: 0, players: [] },
    });
    expect(roundEvt.event).toBe('round_end');

    const mapRes = mz.emitMapResult({
      winner: { side: 'ct', team: 'team1' },
      team1: { id: 't1', name: 'Vanguard', series_score: 1, score: 13, score_ct: 8, score_t: 5, players: [] },
      team2: { id: 't2', name: 'Syndicate', series_score: 0, score: 9, score_ct: 4, score_t: 5, players: [] },
    });
    expect(mapRes.event).toBe('map_result');

    // Practice mode tracking
    expect(mz.handleChatCommand('p1', 'Vanguard', '.prac').handled).toBe(true);
    expect(mz.practiceMode.enabled).toBe(true);
    mz.handleChatCommand('p1', 'Vanguard', '.dryrun');
    mz.handleChatCommand('p1', 'Vanguard', '.noflash');
    mz.savePracticePosition('p1', { x: 1, y: 0, z: -2, yaw: 0.5, pitch: -0.1 });
    mz.recordPracticeGrenade();
    expect(mz.practiceMode.dryRun).toBe(true);
    expect(mz.practiceMode.noFlashPlayers).toContain('p1');
    expect(mz.getPracticePosition('p1')?.z).toBe(-2);
    expect(mz.practiceMode.grenadeHistoryCount).toBe(1);
    mz.handleChatCommand('p1', 'Vanguard', '.exitprac');
    expect(mz.practiceMode.enabled).toBe(false);
  });

  it('computes HLTV Rating 1.0 and HLTV Rating 2.0 (Impact, KPR, DPR, KAST%, ADR) in MatchAnalyticsTracker', () => {
    const tracker = new MatchAnalyticsTracker();
    expect(tracker.computeSummary('empty').hltvRating1).toBe(0);
    expect(tracker.computeSummary('empty').hltvRating2).toBe(0);

    tracker.recordPlayerRound('star', {
      kills: 3,
      headshotKills: 2,
      assists: 1,
      survived: true,
      tradedWithin5Sec: false,
      damageDealt: 260,
      utilityDamageDealt: 30,
      entryDuelResult: 'win',
    });
    tracker.recordPlayerRound('star', {
      kills: 1,
      headshotKills: 1,
      assists: 0,
      survived: false,
      tradedWithin5Sec: true,
      damageDealt: 110,
      utilityDamageDealt: 0,
    });

    const summary = tracker.computeSummary('star');
    expect(summary.kpr).toBe(2.0);
    expect(summary.dpr).toBe(0.5);
    expect(summary.adr).toBe(185);
    expect(summary.kastPercent).toBe(100);
    expect(summary.impact).toBeGreaterThan(3.0);
    expect(summary.hltvRating1).toBeGreaterThan(2.0);
    expect(summary.hltvRating2).toBeGreaterThan(2.0);

    expect(() => parseMatchZyGet5Config({ maplist: [] })).toThrow();
  });
});
