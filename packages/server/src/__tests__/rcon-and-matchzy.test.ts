import { describe, it, expect } from 'vitest';
import { verifyRconPassword } from '../RconApi.js';
import { GameRoom } from '../GameRoom.js';

describe('M5 RCON Auth, GSI Snapshot & Tournament Commands', () => {
  it('validates constant-time RCON passwords cleanly', () => {
    expect(verifyRconPassword('garam-secret-2026', 'garam-secret-2026')).toBe(true);
    expect(verifyRconPassword('wrong-password', 'garam-secret-2026')).toBe(false);
    expect(verifyRconPassword(undefined, 'garam-secret-2026')).toBe(false);
  });

  it('serves live Valve GSI snapshots and executes RCON pause/forceready/status commands on GameRoom', () => {
    const room = new GameRoom();
    const gsi = room.getGsiPayload();
    expect(gsi.provider.appid).toBe(730);
    expect(gsi.map.name).toBe('de_dust2');
    expect(Object.keys(gsi.allplayers).length).toBeGreaterThan(0);

    const status = room.executeRconCommand('status');
    expect(status.ok).toBe(true);
    expect(status.output).toContain('map=de_dust2');

    const forceReady = room.executeRconCommand('matchzy_forceready');
    expect(forceReady.ok).toBe(true);
    expect(room.matchZy.stage).toBe('KNIFE_ROUND');
    room.matchZy.stage = 'LIVE';

    const pauseRes = room.executeRconCommand('mp_pause_match');
    expect(pauseRes.ok).toBe(true);
    expect(room.matchZy.stage).toBe('PAUSED_TECH');

    const unpauseRes = room.executeRconCommand('mp_unpause_match');
    expect(unpauseRes.ok).toBe(true);
    expect(room.matchZy.stage).toBe('LIVE');
  });
});
