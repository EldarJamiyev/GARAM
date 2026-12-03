import { describe, it, expect } from 'vitest';
import {
  findBestAuthoredLineup,
  evaluateRetakeSaveDecision,
  selectBotForTeammateWeaponDrop,
} from '../index.js';

describe('CS2 Tactical Bot Execute Lineups, Retake Save IQ & Weapon Drop Requests', () => {
  it('selects authored map smoke execute lineups across Dust2, Mirage, Anubis, and Ancient', () => {
    const xbox = findBestAuthoredLineup('de_dust2', 'Syndicate', { x: -12, y: 0, z: 16 }, 'smoke');
    expect(xbox?.id).toBe('d2_xbox_smoke');

    const mirWindow = findBestAuthoredLineup('de_mirage', 'Syndicate', { x: -24, y: 0, z: 2 }, 'smoke');
    expect(mirWindow?.id).toBe('mir_window_smoke');

    const anubisDoors = findBestAuthoredLineup('de_anubis', 'Syndicate', { x: -1, y: 0, z: 1 }, 'smoke');
    expect(anubisDoors?.id).toBe('anu_mid_doors_smoke');

    const ancientDonut = findBestAuthoredLineup('de_ancient', 'Syndicate', { x: 1, y: 0, z: -1 }, 'smoke');
    expect(ancientDonut?.id).toBe('anc_donut_smoke');
  });

  it('triggers Retake Save IQ in unwinnable 1v4 retakes or mathematically impossible defuse timers', () => {
    // 1v4 with an AWP and 19s left -> SAVE
    const saveAwp = evaluateRetakeSaveDecision({
      aliveDefenders: 1,
      aliveAttackers: 4,
      weaponId: 'sovereign-awp',
      remainingBombSec: 19,
      hasDefuseKit: true,
      distanceToBombMeters: 28,
    });
    expect(saveAwp).toEqual({ shouldSave: true, reason: 'low_odds_high_value' });

    // 7.5s left WITHOUT a defuse kit (requires 10.0s!) -> SAVE (impossible!)
    const impossibleNoKit = evaluateRetakeSaveDecision({
      aliveDefenders: 3,
      aliveAttackers: 1,
      weaponId: 'usp-s',
      remainingBombSec: 7.5,
      hasDefuseKit: false,
      distanceToBombMeters: 4,
    });
    expect(impossibleNoKit).toEqual({ shouldSave: true, reason: 'time_impossible' });

    // Winnable 2v2 with kit and 22s remaining -> DO NOT SAVE, RETAKE!
    const retake = evaluateRetakeSaveDecision({
      aliveDefenders: 2,
      aliveAttackers: 2,
      weaponId: 'm4a4',
      remainingBombSec: 22,
      hasDefuseKit: true,
      distanceToBombMeters: 18,
    });
    expect(retake.shouldSave).toBe(false);
  });

  it('selects the richest living friendly bot to drop a primary rifle during Freeze Time', () => {
    const pick = selectBotForTeammateWeaponDrop(
      [
        { id: 'b1', name: 'PoorBot', team: 'Vanguard', isDead: false, cash: 1900 },
        { id: 'b2', name: 'RichBot', team: 'Vanguard', isDead: false, cash: 6200 },
        { id: 'b3', name: 'EnemyRich', team: 'Syndicate', isDead: false, cash: 9000 },
      ],
      'Vanguard'
    );
    expect(pick).toEqual({ botId: 'b2', dropWeaponId: 'm4a4', cost: 2900 });
  });
});
