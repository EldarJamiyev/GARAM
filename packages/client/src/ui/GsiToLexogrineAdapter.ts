import type { ValveGsiPayload } from '@garam/shared';
import type {
  Bomb,
  CSGO,
  MapState,
  Observer,
  PhaseCountdown,
  Player,
  RoundState,
  Team,
  Weapon,
  WeaponType,
} from 'csgogsi';

export type ValveGsiWithCountdowns = ValveGsiPayload & {
  phase_countdowns?: {
    phase?: PhaseCountdown['phase'];
    phase_ends_in: string | number;
  };
};

const WEAPON_ALIAS_MAP: Record<string, string> = {
  garam47: 'weapon_ak47',
  ak47: 'weapon_ak47',
  m4a1s: 'weapon_m4a1_silencer',
  m4a1_silencer: 'weapon_m4a1_silencer',
  m4a4: 'weapon_m4a1',
  usps: 'weapon_usp_silencer',
  usp_silencer: 'weapon_usp_silencer',
  glock18: 'weapon_glock',
  glock: 'weapon_glock',
  karambit: 'weapon_knife_karambit',
  knife: 'weapon_knife',
  zeus: 'weapon_taser',
  taser: 'weapon_taser',
  he: 'weapon_hegrenade',
  flash: 'weapon_flashbang',
  smoke: 'weapon_smokegrenade',
  molotov: 'weapon_molotov',
  incendiary: 'weapon_incgrenade',
};

export function normalizeLexogrineWeaponName(rawName: string): string {
  const trimmed = rawName.trim().toLowerCase();
  if (!trimmed) return 'weapon_knife';
  const bare = trimmed.startsWith('weapon_') ? trimmed.slice('weapon_'.length) : trimmed;
  if (WEAPON_ALIAS_MAP[bare]) {
    return WEAPON_ALIAS_MAP[bare];
  }
  return trimmed.startsWith('weapon_') ? trimmed : `weapon_${bare}`;
}

function inferWeaponType(rawName: string, explicitType?: string): WeaponType {
  const validTypes: ReadonlySet<string> = new Set<WeaponType>([
    'Knife',
    'Pistol',
    'Grenade',
    'Rifle',
    'SniperRifle',
    'C4',
    'Submachine Gun',
    'Shotgun',
    'Machine Gun',
  ]);
  if (explicitType && validTypes.has(explicitType)) {
    return explicitType as WeaponType;
  }

  const normalized = normalizeLexogrineWeaponName(rawName).replace(/^weapon_/, '');
  if (normalized.includes('knife') || normalized.includes('bayonet') || normalized === 'taser') {
    return 'Knife';
  }
  if (normalized === 'c4') return 'C4';
  if (
    normalized === 'hegrenade' ||
    normalized === 'flashbang' ||
    normalized === 'smokegrenade' ||
    normalized === 'molotov' ||
    normalized === 'incgrenade' ||
    normalized === 'decoy'
  ) {
    return 'Grenade';
  }
  if (
    normalized === 'awp' ||
    normalized === 'ssg08' ||
    normalized === 'scar20' ||
    normalized === 'g3sg1'
  ) {
    return 'SniperRifle';
  }
  if (
    normalized === 'glock' ||
    normalized === 'usp_silencer' ||
    normalized === 'hkp2000' ||
    normalized === 'deagle' ||
    normalized === 'p250' ||
    normalized === 'fiveseven' ||
    normalized === 'tec9' ||
    normalized === 'cz75a' ||
    normalized === 'elite' ||
    normalized === 'revolver'
  ) {
    return 'Pistol';
  }
  if (
    normalized === 'mp9' ||
    normalized === 'mac10' ||
    normalized === 'mp7' ||
    normalized === 'mp5sd' ||
    normalized === 'ump45' ||
    normalized === 'p90' ||
    normalized === 'bizon'
  ) {
    return 'Submachine Gun';
  }
  if (
    normalized === 'nova' ||
    normalized === 'xm1014' ||
    normalized === 'mag7' ||
    normalized === 'sawedoff'
  ) {
    return 'Shotgun';
  }
  if (normalized === 'm249' || normalized === 'negev') {
    return 'Machine Gun';
  }
  return 'Rifle';
}

function parsePositionVec(position?: string): number[] {
  if (!position) return [0, 0, 0];
  const parts = position
    .split(',')
    .map((v) => Number.parseFloat(v.trim()))
    .filter((v) => Number.isFinite(v));
  return parts.length >= 3 ? parts.slice(0, 3) : [0, 0, 0];
}

function buildLocalWeapons(
  weapons: ValveGsiPayload['player']['weapons']
): Weapon[] {
  return Object.entries(weapons).map(([id, weapon]) => ({
    id,
    name: normalizeLexogrineWeaponName(weapon.name),
    paintkit: 'default',
    type: inferWeaponType(weapon.name, weapon.type),
    ammo_clip: weapon.ammo_clip,
    ammo_reserve: weapon.ammo_reserve,
    state: weapon.state,
  }));
}

function buildTeam(
  raw: ValveGsiPayload['map']['team_ct'],
  side: 'CT' | 'T'
): Team {
  return {
    id: null,
    logo: null,
    country: null,
    name: side === 'CT' ? 'Vanguard' : 'Syndicate',
    side,
    orientation: side === 'CT' ? 'left' : 'right',
    score: raw.score,
    consecutive_round_losses: raw.consecutive_round_losses,
    timeouts_remaining: raw.timeouts_remaining,
    matches_won_this_series: 0,
    extra: {},
  };
}

/**
 * Converts GARAM's `ValveGsiPayload` snapshot into a complete `csgogsi` `CSGO`
 * game-state object ready for `third_party/cs2-react-hud`'s `<Layout />`.
 */
export function toLexogrineCsgoGame(gsi: ValveGsiWithCountdowns): CSGO {
  const teamCt = buildTeam(gsi.map.team_ct, 'CT');
  const teamT = buildTeam(gsi.map.team_t, 'T');

  const localWeapons = buildLocalWeapons(gsi.player.weapons);

  const players: Player[] = Object.entries(gsi.allplayers).map(([steamid, entry]) => {
    const isLocal = steamid === gsi.player.steamid;
    const team = entry.team === 'CT' ? teamCt : teamT;
    const weapons: Weapon[] =
      isLocal && localWeapons.length > 0
        ? localWeapons
        : entry.active_weapon
          ? [
              {
                id: 'weapon_0',
                name: normalizeLexogrineWeaponName(entry.active_weapon),
                paintkit: 'default',
                type: inferWeaponType(entry.active_weapon),
                state: 'active',
              },
            ]
          : [];

    return {
      steamid,
      name: entry.name,
      defaultName: entry.name,
      observer_slot: entry.observer_slot,
      team,
      stats: {
        kills: entry.match_stats.kills,
        assists: entry.match_stats.assists,
        deaths: entry.match_stats.deaths,
        mvps: isLocal ? gsi.player.match_stats.mvps : 0,
        score: isLocal ? gsi.player.match_stats.score : entry.match_stats.kills * 2,
      },
      weapons,
      state: {
        health: entry.state.health,
        armor: entry.state.armor,
        helmet: entry.state.helmet,
        ...(isLocal && gsi.player.state.defusekit !== undefined
          ? { defusekit: gsi.player.state.defusekit }
          : {}),
        flashed: isLocal ? gsi.player.state.flashed : 0,
        smoked: isLocal ? gsi.player.state.smoked : 0,
        burning: isLocal ? gsi.player.state.burning : 0,
        money: entry.state.money,
        round_kills: entry.state.round_kills,
        round_killhs: isLocal ? gsi.player.state.round_killhs : 0,
        round_totaldmg: 0,
        equip_value: entry.state.equip_value,
        adr: 0,
      },
      position: [0, 0, 0],
      forward: [1, 0, 0],
      avatar: null,
      country: null,
      realName: null,
      extra: {},
    };
  });

  const observedFromList = players.find((p) => p.steamid === gsi.player.steamid) ?? null;
  const observedPlayer: Player | null =
    observedFromList ??
    (gsi.player.steamid
      ? {
          steamid: gsi.player.steamid,
          name: gsi.player.name,
          defaultName: gsi.player.name,
          observer_slot: gsi.player.observer_slot,
          team: gsi.player.team === 'CT' ? teamCt : teamT,
          stats: { ...gsi.player.match_stats },
          weapons: localWeapons,
          state: {
            health: gsi.player.state.health,
            armor: gsi.player.state.armor,
            helmet: gsi.player.state.helmet,
            ...(gsi.player.state.defusekit !== undefined
              ? { defusekit: gsi.player.state.defusekit }
              : {}),
            flashed: gsi.player.state.flashed,
            smoked: gsi.player.state.smoked,
            burning: gsi.player.state.burning,
            money: gsi.player.state.money,
            round_kills: gsi.player.state.round_kills,
            round_killhs: gsi.player.state.round_killhs,
            round_totaldmg: 0,
            equip_value: gsi.player.state.equip_value,
            adr: 0,
          },
          position: [0, 0, 0],
          forward: [1, 0, 0],
          avatar: null,
          country: null,
          realName: null,
          extra: {},
        }
      : null);

  const bomb: Bomb | null = gsi.bomb
    ? {
        state: gsi.bomb.state,
        countdown:
          gsi.bomb.countdown !== undefined && Number.isFinite(Number(gsi.bomb.countdown))
            ? Number(gsi.bomb.countdown)
            : undefined,
        site: null,
        position: parsePositionVec(gsi.bomb.position),
      }
    : null;

  const inferredPhase: NonNullable<PhaseCountdown['phase']> =
    gsi.phase_countdowns?.phase ??
    (gsi.bomb?.state === 'planted'
      ? 'bomb'
      : gsi.round.phase === 'freezetime'
        ? 'freezetime'
        : gsi.round.phase === 'over'
          ? 'over'
          : gsi.map.phase === 'warmup'
            ? 'warmup'
            : 'live');

  const rawCountdown =
    gsi.phase_countdowns?.phase_ends_in !== undefined
      ? Number(gsi.phase_countdowns.phase_ends_in)
      : gsi.bomb?.countdown !== undefined
        ? Number(gsi.bomb.countdown)
        : 0;

  const phase_countdowns: PhaseCountdown = {
    phase: inferredPhase,
    phase_ends_in: Number.isFinite(rawCountdown) ? rawCountdown : 0,
  };

  const round: RoundState = {
    phase: gsi.round.phase,
    ...(gsi.round.win_team ? { win_team: gsi.round.win_team } : {}),
    ...(gsi.round.bomb ? { bomb: gsi.round.bomb } : {}),
  };

  const map: MapState = {
    mode: gsi.map.mode,
    name: gsi.map.name,
    phase: gsi.map.phase,
    round: gsi.map.round,
    team_ct: teamCt,
    team_t: teamT,
    num_matches_to_win_series: 1,
    round_wins: {},
    rounds: [],
  };

  const observer: Observer = {
    activity: gsi.player.activity,
    spectarget: gsi.player.steamid,
    position: [0, 0, 0],
    forward: [1, 0, 0],
  };

  return {
    provider: {
      name: 'Counter-Strike: Global Offensive',
      appid: 730,
      version: gsi.provider.version,
      steamid: gsi.provider.steamid,
      timestamp: gsi.provider.timestamp,
    },
    map,
    round,
    observer,
    player: observedPlayer,
    players,
    bomb,
    grenades: [],
    phase_countdowns,
    ...(gsi.auth ? { auth: gsi.auth } : {}),
  };
}
