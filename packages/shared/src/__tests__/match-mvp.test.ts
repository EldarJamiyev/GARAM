import { describe, it, expect } from 'vitest';
import { computeMatchMvp, formatKdRatio, MatchParticipantScore } from '../index.js';

describe('MatchMvp Pure Logic & Standings', () => {
  it('formats K/D ratios accurately across zero-death and standard ratios', () => {
    expect(formatKdRatio(0, 0)).toBe('0.00');
    expect(formatKdRatio(5, 0)).toBe('5.00');
    expect(formatKdRatio(10, 4)).toBe('2.50');
    expect(formatKdRatio(-3, 2)).toBe('0.00');
  });

  it('selects the operator with the highest kills across both factions as Match MVP', () => {
    const participants: MatchParticipantScore[] = [
      { id: 'v1', name: 'Vanguard One', team: 'Vanguard', kills: 14, deaths: 8, isLocalPlayer: true },
      { id: 'v2', name: 'Kestrel', team: 'Vanguard', kills: 9, deaths: 10, isBot: true },
      { id: 's1', name: 'Obsidian Ace', team: 'Syndicate', kills: 21, deaths: 7, isBot: true },
      { id: 's2', name: 'Viper', team: 'Syndicate', kills: 11, deaths: 12, isBot: true },
    ];

    const summary = computeMatchMvp({
      winner: 'Vanguard',
      ctScore: 13,
      tScore: 11,
      participants,
    });

    expect(summary.mvp?.id).toBe('s1');
    expect(summary.mvp?.kills).toBe(21);
    expect(summary.kdRatio).toBe('3.00');
    expect(summary.isTiedTopKills).toBe(false);
    expect(summary.standings.vanguard.map((p) => p.id)).toEqual(['v1', 'v2']);
    expect(summary.standings.syndicate.map((p) => p.id)).toEqual(['s1', 's2']);
  });

  it('applies deterministic tie-breakers: fewer deaths -> winning faction -> local player -> alphabetical', () => {
    // 1. Fewer deaths wins tie
    const fewerDeaths = computeMatchMvp({
      winner: 'Vanguard',
      ctScore: 13,
      tScore: 9,
      participants: [
        { id: 'a', name: 'Alpha', team: 'Vanguard', kills: 16, deaths: 8 },
        { id: 'b', name: 'Bravo', team: 'Syndicate', kills: 16, deaths: 5 },
      ],
    });
    expect(fewerDeaths.mvp?.id).toBe('b');
    expect(fewerDeaths.isTiedTopKills).toBe(true);

    // 2. Winning faction wins equal kills + deaths tie
    const winningFaction = computeMatchMvp({
      winner: 'Syndicate',
      ctScore: 10,
      tScore: 13,
      participants: [
        { id: 'a', name: 'Alpha', team: 'Vanguard', kills: 15, deaths: 6, isLocalPlayer: true },
        { id: 'b', name: 'Zulu', team: 'Syndicate', kills: 15, deaths: 6, isBot: true },
      ],
    });
    expect(winningFaction.mvp?.id).toBe('b');

    // 3. Local player wins tie on same winning team + deaths
    const localWin = computeMatchMvp({
      winner: 'Vanguard',
      ctScore: 13,
      tScore: 7,
      participants: [
        { id: 'bot', name: 'Aardvark', team: 'Vanguard', kills: 12, deaths: 4, isBot: true },
        { id: 'me', name: 'Zephyr', team: 'Vanguard', kills: 12, deaths: 4, isLocalPlayer: true },
      ],
    });
    expect(localWin.mvp?.id).toBe('me');

    // 4. Alphabetical callsign breaks remaining ties
    const alphaWin = computeMatchMvp({
      winner: 'Vanguard',
      ctScore: 13,
      tScore: 7,
      participants: [
        { id: 'b', name: 'Bravo', team: 'Vanguard', kills: 10, deaths: 4 },
        { id: 'a', name: 'Alpha', team: 'Vanguard', kills: 10, deaths: 4 },
      ],
    });
    expect(alphaWin.mvp?.id).toBe('a');
  });

  it('handles empty participant lists safely without throwing', () => {
    const empty = computeMatchMvp({
      winner: 'Vanguard',
      ctScore: 13,
      tScore: 0,
      participants: [],
    });
    expect(empty.mvp).toBeNull();
    expect(empty.kdRatio).toBe('0.00');
    expect(empty.topKillCount).toBe(0);
    expect(empty.standings.vanguard).toEqual([]);
    expect(empty.standings.syndicate).toEqual([]);
  });
});
