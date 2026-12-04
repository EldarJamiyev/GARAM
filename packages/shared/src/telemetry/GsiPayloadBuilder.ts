export interface GsiPlayerSnapshot {
  id: string;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  observerSlot: number;
  health: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  flashed?: number;
  smoked?: number;
  burning?: number;
  cash: number;
  roundKills: number;
  roundHeadshots: number;
  kills: number;
  assists: number;
  deaths: number;
  mvps: number;
  score: number;
  activeWeaponId: string;
  weapons: Array<{ name: string; type: string; state: 'active' | 'holstered'; ammoClip?: number; ammoReserve?: number }>;
  equipValue: number;
  position?: { x: number; y: number; z: number };
}

export interface GsiBuildInput {
  mapId: string;
  mode?: 'competitive' | 'casual' | 'deathmatch' | 'premier';
  roundNumber: number;
  matchPhase: 'FREEZE_TIME' | 'ROUND_LIVE' | 'ROUND_END' | 'MATCH_OVER' | 'WARMUP';
  ctScore: number;
  tScore: number;
  ctLossStreak: number;
  tLossStreak: number;
  ctTimeoutsRemaining?: number;
  tTimeoutsRemaining?: number;
  bombState?: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  bombCountdown?: number;
  bombPosition?: { x: number; y: number; z: number };
  winTeam?: 'Vanguard' | 'Syndicate';
  localPlayerId: string;
  players: readonly GsiPlayerSnapshot[];
  timestampSec?: number;
  authToken?: string;
}

export interface ValveGsiPayload {
  provider: {
    name: string;
    appid: number;
    version: number;
    steamid: string;
    timestamp: number;
  };
  map: {
    mode: string;
    name: string;
    phase: 'warmup' | 'live' | 'intermission' | 'gameover';
    round: number;
    team_ct: {
      score: number;
      consecutive_round_losses: number;
      timeouts_remaining: number;
      equip_value: number;
    };
    team_t: {
      score: number;
      consecutive_round_losses: number;
      timeouts_remaining: number;
      equip_value: number;
    };
  };
  round: {
    phase: 'freezetime' | 'live' | 'over';
    win_team?: 'CT' | 'T';
    bomb?: 'planted' | 'exploded' | 'defused';
  };
  player: {
    steamid: string;
    name: string;
    observer_slot: number;
    team: 'CT' | 'T';
    activity: 'playing' | 'menu';
    state: {
      health: number;
      armor: number;
      helmet: boolean;
      defusekit?: boolean;
      flashed: number;
      smoked: number;
      burning: number;
      money: number;
      round_kills: number;
      round_killhs: number;
      equip_value: number;
    };
    match_stats: {
      kills: number;
      assists: number;
      deaths: number;
      mvps: number;
      score: number;
    };
    weapons: Record<string, { name: string; type: string; state: 'active' | 'holstered'; ammo_clip?: number; ammo_reserve?: number }>;
  };
  bomb?: {
    state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
    countdown?: string;
    position?: string;
  };
  allplayers: Record<
    string,
    {
      name: string;
      observer_slot: number;
      team: 'CT' | 'T';
      state: {
        health: number;
        armor: number;
        helmet: boolean;
        money: number;
        round_kills: number;
        equip_value: number;
      };
      match_stats: {
        kills: number;
        assists: number;
        deaths: number;
      };
      active_weapon: string;
    }
  >;
  auth?: { token: string };
}

export function computeLossBonusDollars(consecutiveLosses: number): number {
  const capped = Math.max(0, Math.min(4, consecutiveLosses));
  return 1400 + capped * 500;
}

export function buildValveGsiPayload(input: GsiBuildInput): ValveGsiPayload {
  const local =
    input.players.find((p) => p.id === input.localPlayerId) ?? input.players[0];
  const mapPhase: ValveGsiPayload['map']['phase'] =
    input.matchPhase === 'WARMUP'
      ? 'warmup'
      : input.matchPhase === 'MATCH_OVER'
        ? 'gameover'
        : 'live';
  const roundPhase: ValveGsiPayload['round']['phase'] =
    input.matchPhase === 'FREEZE_TIME'
      ? 'freezetime'
      : input.matchPhase === 'ROUND_END' || input.matchPhase === 'MATCH_OVER'
        ? 'over'
        : 'live';

  let ctEquip = 0;
  let tEquip = 0;
  const allplayers: ValveGsiPayload['allplayers'] = {};
  for (const p of input.players) {
    if (p.team === 'Vanguard') ctEquip += p.equipValue;
    else tEquip += p.equipValue;
    allplayers[p.id] = {
      name: p.name,
      observer_slot: p.observerSlot,
      team: p.team === 'Vanguard' ? 'CT' : 'T',
      state: {
        health: p.health,
        armor: p.armor,
        helmet: p.hasHelmet,
        money: p.cash,
        round_kills: p.roundKills,
        equip_value: p.equipValue,
      },
      match_stats: {
        kills: p.kills,
        assists: p.assists,
        deaths: p.deaths,
      },
      active_weapon: p.activeWeaponId,
    };
  }

  const localWeapons: ValveGsiPayload['player']['weapons'] = {};
  if (local) {
    local.weapons.forEach((w, idx) => {
      localWeapons[`weapon_${idx}`] = {
        name: `weapon_${w.name}`,
        type: w.type,
        state: w.state,
        ...(w.ammoClip !== undefined ? { ammo_clip: w.ammoClip } : {}),
        ...(w.ammoReserve !== undefined ? { ammo_reserve: w.ammoReserve } : {}),
      };
    });
  }

  const roundBomb =
    input.bombState === 'planted' || input.bombState === 'exploded' || input.bombState === 'defused'
      ? input.bombState
      : undefined;

  return {
    provider: {
      name: 'GARAM: ZERO HOUR',
      appid: 730,
      version: 2,
      steamid: local?.id ?? input.localPlayerId,
      timestamp: Math.floor(input.timestampSec ?? Date.now() / 1000),
    },
    map: {
      mode: input.mode ?? 'competitive',
      name: input.mapId,
      phase: mapPhase,
      round: input.roundNumber,
      team_ct: {
        score: input.ctScore,
        consecutive_round_losses: input.ctLossStreak,
        timeouts_remaining: input.ctTimeoutsRemaining ?? 4,
        equip_value: ctEquip,
      },
      team_t: {
        score: input.tScore,
        consecutive_round_losses: input.tLossStreak,
        timeouts_remaining: input.tTimeoutsRemaining ?? 4,
        equip_value: tEquip,
      },
    },
    round: {
      phase: roundPhase,
      ...(input.winTeam ? { win_team: input.winTeam === 'Vanguard' ? 'CT' : 'T' } : {}),
      ...(roundBomb ? { bomb: roundBomb } : {}),
    },
    player: {
      steamid: local?.id ?? input.localPlayerId,
      name: local?.name ?? 'Operator',
      observer_slot: local?.observerSlot ?? 0,
      team: local?.team === 'Syndicate' ? 'T' : 'CT',
      activity: 'playing',
      state: {
        health: local?.health ?? 0,
        armor: local?.armor ?? 0,
        helmet: local?.hasHelmet ?? false,
        ...(local?.hasDefuseKit ? { defusekit: true } : {}),
        flashed: Math.round((local?.flashed ?? 0) * 255),
        smoked: Math.round((local?.smoked ?? 0) * 255),
        burning: Math.round((local?.burning ?? 0) * 255),
        money: local?.cash ?? 0,
        round_kills: local?.roundKills ?? 0,
        round_killhs: local?.roundHeadshots ?? 0,
        equip_value: local?.equipValue ?? 0,
      },
      match_stats: {
        kills: local?.kills ?? 0,
        assists: local?.assists ?? 0,
        deaths: local?.deaths ?? 0,
        mvps: local?.mvps ?? 0,
        score: local?.score ?? 0,
      },
      weapons: localWeapons,
    },
    ...(input.bombState
      ? {
          bomb: {
            state: input.bombState,
            ...(input.bombCountdown !== undefined
              ? { countdown: input.bombCountdown.toFixed(1) }
              : {}),
            ...(input.bombPosition
              ? {
                  position: `${input.bombPosition.x.toFixed(2)}, ${input.bombPosition.y.toFixed(2)}, ${input.bombPosition.z.toFixed(2)}`,
                }
              : {}),
          },
        }
      : {}),
    allplayers,
    ...(input.authToken ? { auth: { token: input.authToken } } : {}),
  };
}
