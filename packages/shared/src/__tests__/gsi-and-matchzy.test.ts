import { describe, it, expect } from 'vitest';
import {
  buildValveGsiPayload,
  computeLossBonusDollars,
  MatchZyController,
} from '../index.js';

describe('M5 Valve GSI Payload Builder & MatchZy Tournament State Machine', () => {
  it('builds valid Valve CS2 GSI JSON payload with CT/T equipment totals and loss bonus', () => {
    expect(computeLossBonusDollars(0)).toBe(1400);
    expect(computeLossBonusDollars(4)).toBe(3400);

    const payload = buildValveGsiPayload({
      mapId: 'de_dust2',
      roundNumber: 7,
      matchPhase: 'ROUND_LIVE',
      ctScore: 4,
      tScore: 2,
      ctLossStreak: 1,
      tLossStreak: 2,
      bombState: 'planted',
      bombCountdown: 32.4,
      localPlayerId: 'p1',
      players: [
        {
          id: 'p1',
          name: 'Sovereign',
          team: 'Vanguard',
          observerSlot: 1,
          health: 100,
          armor: 100,
          hasHelmet: true,
          hasDefuseKit: true,
          cash: 4250,
          roundKills: 2,
          roundHeadshots: 1,
          kills: 9,
          assists: 2,
          deaths: 3,
          mvps: 2,
          score: 20,
          activeWeaponId: 'vanguard-m4',
          weapons: [{ name: 'vanguard-m4', type: 'Rifle', state: 'active', ammoClip: 24, ammoReserve: 90 }],
          equipValue: 3900,
        },
        {
          id: 't1',
          name: 'Kobra',
          team: 'Syndicate',
          observerSlot: 6,
          health: 64,
          armor: 100,
          hasHelmet: true,
          hasDefuseKit: false,
          cash: 1100,
          roundKills: 0,
          roundHeadshots: 0,
          kills: 5,
          assists: 1,
          deaths: 6,
          mvps: 1,
          score: 11,
          activeWeaponId: 'garam-47',
          weapons: [{ name: 'garam-47', type: 'Rifle', state: 'active' }],
          equipValue: 3700,
        },
      ],
    });

    expect(payload.provider.appid).toBe(730);
    expect(payload.map.name).toBe('de_dust2');
    expect(payload.map.team_ct.equip_value).toBe(3900);
    expect(payload.map.team_t.equip_value).toBe(3700);
    expect(payload.round.bomb).toBe('planted');
    expect(payload.bomb?.countdown).toBe('32.4');
    expect(payload.allplayers.p1.name).toBe('Sovereign');
  });

  it('drives MatchZy .ready, knife .stay/.switch, .pause/.unpause, .backup, and .coach lifecycle', () => {
    const mz = new MatchZyController();
    expect(mz.stage).toBe('WARMUP');

    expect(mz.handleChatCommand('p1', 'Vanguard', '.ready').handled).toBe(true);
    expect(mz.stage).toBe('WARMUP');
    const both = mz.handleChatCommand('p2', 'Syndicate', '.ready');
    expect(both.startKnifeRoundRequired).toBe(true);
    expect(mz.stage).toBe('KNIFE_ROUND');

    mz.completeKnifeRound('Syndicate');
    expect(mz.stage).toBe('KNIFE_VETO_CHOICE');
    const swapped = mz.handleChatCommand('p2', 'Syndicate', '.switch');
    expect(swapped.swapTeamsRequired).toBe(true);
    expect(mz.stage).toBe('LIVE');

    mz.saveRoundBackup({
      roundNumber: 5,
      ctScore: 3,
      tScore: 2,
      ctLossStreak: 1,
      tLossStreak: 0,
      cashByPlayer: { p1: 3200 },
    });

    const paused = mz.handleChatCommand('p1', 'Vanguard', '.pause');
    expect(paused.handled).toBe(true);
    expect(mz.stage).toBe('PAUSED_TACTICAL');

    mz.handleChatCommand('p1', 'Vanguard', '.unpause');
    expect(mz.stage).toBe('PAUSED_TACTICAL');
    mz.handleChatCommand('p2', 'Syndicate', '.unpause');
    expect(mz.stage).toBe('LIVE');

    const backup = mz.handleChatCommand('p1', 'Vanguard', '.backup 5');
    expect(backup.restoreSnapshot?.roundNumber).toBe(5);

    const coach = mz.handleChatCommand('coach1', 'Vanguard', '.coach t');
    expect(coach.handled).toBe(true);
    expect(mz.coaches.get('coach1')).toBe('Syndicate');
  });
});
