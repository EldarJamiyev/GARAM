export interface RoundHighlight {
  id: string;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  kills: number;
  headshots: number;
  knives: number;
  grenades: number;
}

export interface RoundFactInput {
  winner: 'Vanguard' | 'Syndicate';
  reason: string;
  durationSec: number;
  enemyCount: number;
  winningDeaths: number;
  players: readonly RoundHighlight[];
  firstKill?: { name: string; seconds: number };
  planterName?: string;
  defuserName?: string;
}

export interface RoundMvpAward {
  id: string;
  name: string;
  reason: string;
  badgeText: string;
}

/**
 * Selects the CS2-style round MVP using native priority order:
 * 1) Defusal / Plant objective winner when round ended by bomb.
 * 2) Ace on winning team when opposing team had > 1 player.
 * 3) Highest elimination count on the winning team (headshot tiebreak).
 */
export function selectRoundMvp(input: RoundFactInput): RoundMvpAward | null {
  const winners = input.players.filter((p) => p.team === input.winner);
  if (winners.length === 0) return null;

  const lowerReason = input.reason.toLowerCase();
  if (lowerReason.includes('defused') && input.defuserName) {
    const defuser = winners.find((p) => p.name === input.defuserName) ?? winners[0];
    return {
      id: defuser.id,
      name: defuser.name,
      reason: 'for defusing the bomb',
      badgeText: `MVP: ${defuser.name} for defusing the bomb`,
    };
  }
  if (lowerReason.includes('detonated') && input.planterName) {
    const planter = winners.find((p) => p.name === input.planterName) ?? winners[0];
    return {
      id: planter.id,
      name: planter.name,
      reason: 'for planting the bomb',
      badgeText: `MVP: ${planter.name} for planting the bomb`,
    };
  }

  const ranked = [...winners].sort(
    (a, b) => b.kills - a.kills || b.headshots - a.headshots
  );
  const top = ranked[0];
  if (!top || top.kills <= 0) return null;

  if (input.enemyCount > 1 && top.kills >= input.enemyCount) {
    return {
      id: top.id,
      name: top.name,
      reason: 'for an ACE round',
      badgeText: `MVP: ${top.name} for an ACE round`,
    };
  }

  return {
    id: top.id,
    name: top.name,
    reason: 'for most eliminations',
    badgeText: `MVP: ${top.name} for most eliminations`,
  };
}

/**
 * Selects an authentic CS2 end-of-round fun fact backed strictly by measured
 * round events (porting cs2go round-facts.ts priority order).
 */
export function selectRoundFunFact(input: RoundFactInput): string {
  const rankedByKills = [...input.players].sort(
    (a, b) => b.kills - a.kills || b.headshots - a.headshots
  );
  const best = rankedByKills[0];

  if (best && input.enemyCount > 1 && best.kills >= input.enemyCount) {
    return `Ace! ${best.name} killed the entire enemy team.`;
  }

  const topKnife = [...input.players].sort((a, b) => b.knives - a.knives)[0];
  if (topKnife && topKnife.knives >= 2) {
    return `${topKnife.name} had ${topKnife.knives} knife kills this round.`;
  }

  const topGrenade = [...input.players].sort((a, b) => b.grenades - a.grenades)[0];
  if (topGrenade && topGrenade.grenades >= 2) {
    return `${topGrenade.name} killed ${topGrenade.grenades} enemies with grenades.`;
  }

  const topHeadshot = [...input.players].sort((a, b) => b.headshots - a.headshots)[0];
  if (topHeadshot && topHeadshot.headshots >= 3) {
    return `${topHeadshot.name} killed ${topHeadshot.headshots} enemies with headshots that round.`;
  }

  const secs = Math.max(1, Math.round(input.durationSec));
  if (secs <= 45 && input.players.some((p) => p.kills > 0)) {
    return `That round took only ${secs} ${secs === 1 ? 'second' : 'seconds'}!`;
  }

  const winLabel = input.winner === 'Vanguard' ? 'Vanguard' : 'Syndicate';
  const loseLabel = input.winner === 'Vanguard' ? 'Syndicate' : 'Vanguard';

  if (input.players.every((p) => p.kills === 0)) {
    return `${winLabel} won without killing any ${loseLabel}.`;
  }

  if (input.winningDeaths === 0) {
    return `${winLabel} won without taking any casualties.`;
  }

  if (best && best.kills >= 3) {
    return `${best.name} killed ${best.kills} opponents.`;
  }

  if (input.reason.toLowerCase().includes('eliminated')) {
    return `The ${winLabel} team eliminated the ${loseLabel} team in ${secs} ${secs === 1 ? 'second' : 'seconds'}.`;
  }

  if (input.firstKill) {
    const firstSec = Math.max(1, Math.round(input.firstKill.seconds));
    return `${firstSec} ${firstSec === 1 ? 'second' : 'seconds'} into the round, ${input.firstKill.name} got the first kill.`;
  }

  if (best && best.kills > 0) {
    return `${best.name} killed ${best.kills} ${best.kills === 1 ? 'opponent' : 'opponents'}.`;
  }

  return `${winLabel} wins — ${input.reason}`;
}
