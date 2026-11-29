import { describe, it, expect } from 'vitest';
import { GameRoom } from '../GameRoom.js';
import { WEAPONS } from '@garam/shared';

describe('Authoritative Server Bot Execution (@garam/server GameRoom)', () => {
  it('initializes authoritative bots with real pistol-round economy/inventory rather than hardcoded AK snapshots', () => {
    const room = new GameRoom('de_dust2', {
      autoStartLoop: false,
      aiSeed: 2026,
      botDifficulty: 'ELITE',
    });

    const bots = room.getServerBotsSnapshot();
    expect(bots.length).toBe(10);

    for (const b of bots) {
      // Round 1 starts at $800 -> bots MUST hold legal starting pistols (usp-s / glock-18), NOT hardcoded garam-47!
      expect(b.activeWeapon).not.toBe('garam-47');
      const def = WEAPONS[b.activeWeapon];
      expect(def).toBeDefined();
      expect(b.currentAmmo).toBe(def.magCapacity);
      expect(b.reserveAmmo).toBe(def.reserveAmmo);
      expect(b.cash).toBeGreaterThanOrEqual(0);
    }
  });

  it('executes deterministic 64Hz authoritative bot locomotion, combat, and respects harmless firing policy within 15.625ms budget', () => {
    const room = new GameRoom('fy_snow', {
      autoStartLoop: false,
      aiSeed: 777,
      botDifficulty: 'SOVEREIGN',
      botFiringPolicy: 'combat',
    });

    // Skip freeze time immediately to ROUND_LIVE
    room.phase = 'ROUND_LIVE';
    room.phaseTimer = 115;

    const initialPositions = new Map(
      room.getServerBotsSnapshot().map((b) => [b.id, { x: b.x, z: b.z }])
    );

    const tickDurationsMs: number[] = [];
    let simNowMs = 1_000_000;
    for (let i = 0; i < 320; i++) {
      const t0 = performance.now();
      simNowMs += 16;
      room.stepAuthoritativeTick(simNowMs);
      tickDurationsMs.push(performance.now() - t0);
    }

    const after = room.getServerBotsSnapshot();
    let movedCount = 0;
    let totalDamageOrAmmoSpent = 0;

    for (const b of after) {
      const orig = initialPositions.get(b.id)!;
      const moved = Math.hypot(b.x - orig.x, b.z - orig.z);
      if (moved > 1.5) movedCount++;
      const def = WEAPONS[b.activeWeapon];
      if (b.health < 100 || b.isDead || (def && b.currentAmmo < def.magCapacity)) {
        totalDamageOrAmmoSpent++;
      }
    }

    // Bots must actively navigate via dual 128Hz KinematicPlayerController substeps
    expect(movedCount).toBeGreaterThanOrEqual(6);
    // In fy_snow ice arena, Sovereign bots should spot & engage each other over 5 seconds
    expect(totalDamageOrAmmoSpent).toBeGreaterThan(0);

    // Measure actual p95 full server tick time (including 10 bots + physics + AI kernel)
    tickDurationsMs.sort((a, b) => a - b);
    const p95 = tickDurationsMs[Math.floor(tickDurationsMs.length * 0.95)];
    expect(p95, `Server full tick p95 (${p95.toFixed(3)}ms) must fit 15.625ms budget`).toBeLessThan(15.625);

    // Verify harmless policy strictly suppresses firing on a fresh room
    const harmlessRoom = new GameRoom('fy_snow', {
      autoStartLoop: false,
      aiSeed: 777,
      botDifficulty: 'SOVEREIGN',
      botFiringPolicy: 'harmless',
    });
    harmlessRoom.phase = 'ROUND_LIVE';
    harmlessRoom.phaseTimer = 115;
    for (let i = 0; i < 200; i++) {
      harmlessRoom.stepAuthoritativeTick(2_000_000 + i * 16);
    }
    for (const b of harmlessRoom.getServerBotsSnapshot()) {
      expect(b.health).toBe(100);
      expect(b.isDead).toBe(false);
    }
  });
});
