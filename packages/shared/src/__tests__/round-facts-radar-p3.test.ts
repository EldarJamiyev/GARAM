import { describe, it, expect } from 'vitest';
import {
  selectRoundMvp,
  selectRoundFunFact,
  RadarContacts,
  type RoundHighlight,
} from '../index.js';

describe('P3: RoundFacts & RadarContacts 16Hz Fog-of-War Model', () => {
  it('selects objective MVP first, then ACE, then top eliminations + generates accurate fun facts', () => {
    const players: RoundHighlight[] = [
      { id: 'p1', name: 'SOVEREIGN-1', team: 'Vanguard', kills: 5, headshots: 3, knives: 0, grenades: 0 },
      { id: 'p2', name: 'Hawk', team: 'Vanguard', kills: 0, headshots: 0, knives: 0, grenades: 0 },
      { id: 'b1', name: 'Razor', team: 'Syndicate', kills: 1, headshots: 0, knives: 0, grenades: 0 },
    ];

    const aceMvp = selectRoundMvp({
      winner: 'Vanguard',
      reason: 'Terrorists Eliminated',
      durationSec: 42,
      enemyCount: 5,
      winningDeaths: 1,
      players,
    });
    expect(aceMvp?.name).toBe('SOVEREIGN-1');
    expect(aceMvp?.reason).toContain('ACE');

    const aceFact = selectRoundFunFact({
      winner: 'Vanguard',
      reason: 'Terrorists Eliminated',
      durationSec: 42,
      enemyCount: 5,
      winningDeaths: 1,
      players,
    });
    expect(aceFact).toContain('Ace! SOVEREIGN-1 killed the entire enemy team.');

    const defuseMvp = selectRoundMvp({
      winner: 'Vanguard',
      reason: 'Bomb Defused',
      durationSec: 72,
      enemyCount: 5,
      winningDeaths: 2,
      players,
      defuserName: 'Hawk',
    });
    expect(defuseMvp?.name).toBe('Hawk');
    expect(defuseMvp?.reason).toContain('defusing');

    const knifeFact = selectRoundFunFact({
      winner: 'Syndicate',
      reason: 'Counter-Terrorists Eliminated',
      durationSec: 65,
      enemyCount: 5,
      winningDeaths: 1,
      players: [
        { id: 'k1', name: 'Viper', team: 'Syndicate', kills: 2, headshots: 0, knives: 2, grenades: 0 },
      ],
    });
    expect(knifeFact).toContain('2 knife kills');
  });

  it('enforces radar fog-of-war: conceals unspotted enemies, fades ghost contacts, computes altitude & bomb rules', () => {
    const radar = new RadarContacts({
      enemySeconds: 3,
      deathSeconds: 5,
      fadeSeconds: 1,
      altitudeMeters: 2,
    });

    const basePlayers = [
      { id: 'player', team: 'Vanguard' as const, alive: true, position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      { id: 'ally1', team: 'Vanguard' as const, alive: true, position: { x: 4, y: 5, z: 2 }, yaw: 0 },
      { id: 'enemy1', team: 'Syndicate' as const, alive: true, position: { x: 18, y: -4, z: -12 }, yaw: 1 },
    ];

    // Before sighting: enemy1 MUST remain invisible
    const unspotted = radar.update({
      now: 1.0,
      round: 1,
      observer: { id: 'player', team: 'Vanguard', position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      players: basePlayers,
      sightings: [],
    });
    expect(unspotted.markers.some((m) => m.id === 'ally1')).toBe(true);
    expect(unspotted.markers.some((m) => m.id === 'enemy1')).toBe(false);
    expect(unspotted.markers.find((m) => m.id === 'ally1')?.altitude).toBe(1);

    // Gunshot reveal produces uncertain contact with -1 lower altitude
    const shotFrame = radar.update({
      now: 1.2,
      round: 1,
      observer: { id: 'player', team: 'Vanguard', position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      players: basePlayers,
      sightings: [{ id: 'enemy1', position: { x: 18, y: -4, z: -12 }, kind: 'shot', at: 1.2 }],
      bomb: { state: 'planted', position: { x: 20, y: 0, z: -20 } },
    });
    const enemyMarker = shotFrame.markers.find((m) => m.id === 'enemy1');
    expect(enemyMarker?.uncertain).toBe(true);
    expect(enemyMarker?.altitude).toBe(-1);
    expect(shotFrame.bomb?.state).toBe('planted');

    // Decay past enemySeconds (3s) evicts contact cleanly
    const decayed = radar.update({
      now: 5.0,
      round: 1,
      observer: { id: 'player', team: 'Vanguard', position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      players: basePlayers,
      sightings: [],
    });
    expect(decayed.markers.some((m) => m.id === 'enemy1')).toBe(false);
  });
});
