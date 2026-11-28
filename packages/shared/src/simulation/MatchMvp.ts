export type MatchTeam = 'Vanguard' | 'Syndicate';

export interface MatchParticipantScore {
  id: string;
  name: string;
  team: MatchTeam;
  kills: number;
  deaths: number;
  isLocalPlayer?: boolean;
  isBot?: boolean;
}

export interface MatchMvpInput {
  winner: MatchTeam;
  ctScore: number;
  tScore: number;
  participants: readonly MatchParticipantScore[];
}

export interface MatchMvpSummary {
  mvp: MatchParticipantScore | null;
  winner: MatchTeam;
  ctScore: number;
  tScore: number;
  kdRatio: string;
  isTiedTopKills: boolean;
  topKillCount: number;
  standings: {
    vanguard: MatchParticipantScore[];
    syndicate: MatchParticipantScore[];
  };
}

function sanitizeCount(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function formatKdRatio(kills: number, deaths: number): string {
  const k = sanitizeCount(kills);
  const d = sanitizeCount(deaths);
  if (d === 0) return k > 0 ? k.toFixed(2) : '0.00';
  return (k / d).toFixed(2);
}

/**
 * Deterministically selects the Match MVP (player with the most kills across the match)
 * and builds sorted per-team final standings.
 * Tie-breakers when kills are equal:
 *  1. Fewer deaths
 *  2. Member of the match-winning faction
 *  3. Local player (human tie-break preference)
 *  4. Alphabetical callsign
 */
export function computeMatchMvp(input: MatchMvpInput): MatchMvpSummary {
  const normalized: MatchParticipantScore[] = input.participants.map((p) => ({
    ...p,
    kills: sanitizeCount(p.kills),
    deaths: sanitizeCount(p.deaths),
  }));

  const compareStandings = (a: MatchParticipantScore, b: MatchParticipantScore): number => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (a.deaths !== b.deaths) return a.deaths - b.deaths;
    const aWin = a.team === input.winner ? 1 : 0;
    const bWin = b.team === input.winner ? 1 : 0;
    if (bWin !== aWin) return bWin - aWin;
    const aLocal = a.isLocalPlayer ? 1 : 0;
    const bLocal = b.isLocalPlayer ? 1 : 0;
    if (bLocal !== aLocal) return bLocal - aLocal;
    return a.name.localeCompare(b.name);
  };

  const overallSorted = [...normalized].sort(compareStandings);
  const mvp = overallSorted.length > 0 ? overallSorted[0] : null;
  const topKillCount = mvp ? mvp.kills : 0;
  const isTiedTopKills =
    mvp !== null &&
    overallSorted.filter((p) => p.kills === topKillCount).length > 1;

  const vanguard = normalized
    .filter((p) => p.team === 'Vanguard')
    .sort(compareStandings);
  const syndicate = normalized
    .filter((p) => p.team === 'Syndicate')
    .sort(compareStandings);

  return {
    mvp,
    winner: input.winner,
    ctScore: sanitizeCount(input.ctScore),
    tScore: sanitizeCount(input.tScore),
    kdRatio: mvp ? formatKdRatio(mvp.kills, mvp.deaths) : '0.00',
    isTiedTopKills,
    topKillCount,
    standings: {
      vanguard,
      syndicate,
    },
  };
}
