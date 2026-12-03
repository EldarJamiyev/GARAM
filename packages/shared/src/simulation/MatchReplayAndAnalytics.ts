import type { Vec3 } from '../maps/DeCitadelData.js';

export interface PlayerRoundLedger {
  kills: number;
  headshotKills: number;
  assists: number;
  survived: boolean;
  tradedWithin5Sec: boolean;
  damageDealt: number;
  utilityDamageDealt: number;
  entryDuelResult?: 'win' | 'loss';
}

export interface ComputedPlayerMatchAnalytics {
  playerId: string;
  roundsPlayed: number;
  kills: number;
  deaths: number;
  assists: number;
  adr: number;
  kastPercent: number;
  headshotPercent: number;
  entryWinPercent: number;
  utilityDamage: number;
  multiKillRounds: number;
}

/**
 * Computes authentic Counter-Strike 2 Post-Match Analytics (`ADR`, `KAST%`, `HS%`, `EntryWin%`, `UtilityDamage`).
 */
export class MatchAnalyticsTracker {
  private roundsByPlayer = new Map<string, PlayerRoundLedger[]>();

  public recordPlayerRound(playerId: string, ledger: PlayerRoundLedger): void {
    let list = this.roundsByPlayer.get(playerId);
    if (!list) {
      list = [];
      this.roundsByPlayer.set(playerId, list);
    }
    list.push({ ...ledger });
  }

  public computeSummary(playerId: string): ComputedPlayerMatchAnalytics {
    const rounds = this.roundsByPlayer.get(playerId) ?? [];
    const n = rounds.length;
    if (n === 0) {
      return {
        playerId,
        roundsPlayed: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        adr: 0,
        kastPercent: 0,
        headshotPercent: 0,
        entryWinPercent: 0,
        utilityDamage: 0,
        multiKillRounds: 0,
      };
    }

    let kills = 0;
    let hsKills = 0;
    let deaths = 0;
    let assists = 0;
    let totalDamage = 0;
    let utilDamage = 0;
    let kastRounds = 0;
    let entryAttempts = 0;
    let entryWins = 0;
    let multiKillRounds = 0;

    for (const r of rounds) {
      kills += r.kills;
      hsKills += r.headshotKills;
      assists += r.assists;
      if (!r.survived) deaths++;
      totalDamage += r.damageDealt;
      utilDamage += r.utilityDamageDealt;
      if (r.kills > 0 || r.assists > 0 || r.survived || r.tradedWithin5Sec) {
        kastRounds++;
      }
      if (r.kills >= 2) multiKillRounds++;
      if (r.entryDuelResult) {
        entryAttempts++;
        if (r.entryDuelResult === 'win') entryWins++;
      }
    }

    return {
      playerId,
      roundsPlayed: n,
      kills,
      deaths,
      assists,
      adr: Number((totalDamage / n).toFixed(1)),
      kastPercent: Number(((kastRounds / n) * 100).toFixed(1)),
      headshotPercent: kills > 0 ? Number(((hsKills / kills) * 100).toFixed(1)) : 0,
      entryWinPercent: entryAttempts > 0 ? Number(((entryWins / entryAttempts) * 100).toFixed(1)) : 0,
      utilityDamage: Math.round(utilDamage),
      multiKillRounds,
    };
  }
}

export interface ReplayActorFrame {
  id: string;
  team: 'Vanguard' | 'Syndicate';
  pos: Vec3;
  yaw: number;
  pitch: number;
  hp: number;
  weaponId: string;
}

export interface ReplayTickFrame {
  tick: number;
  round: number;
  timeSec: number;
  actors: ReplayActorFrame[];
}

export interface ReplayBookmark {
  tick: number;
  round: number;
  kind: 'round_start' | 'kill' | 'bomb_plant' | 'bomb_defuse';
  label: string;
}

export interface CstvDemoArchive {
  magic: 'CS2DEM_V1';
  mapId: string;
  tickRate: number;
  frames: ReplayTickFrame[];
  bookmarks: ReplayBookmark[];
}

/**
 * CSTV `.cs2dem` Match Replay Recorder & Random-Access Scrubber.
 */
export class CstvReplayRecorder {
  public readonly mapId: string;
  public readonly tickRate: number;
  private frames: ReplayTickFrame[] = [];
  private bookmarks: ReplayBookmark[] = [];
  private maxFrames: number;

  constructor(mapId = 'de_dust2', tickRate = 64, maxFrames = 7680) {
    this.mapId = mapId;
    this.tickRate = tickRate;
    this.maxFrames = maxFrames;
  }

  public recordFrame(frame: ReplayTickFrame): void {
    if (this.frames.length >= this.maxFrames) {
      this.frames.shift();
    }
    this.frames.push({
      tick: frame.tick,
      round: frame.round,
      timeSec: frame.timeSec,
      actors: frame.actors.map((a) => ({ ...a, pos: { ...a.pos } })),
    });
  }

  public addBookmark(bookmark: ReplayBookmark): void {
    this.bookmarks.push({ ...bookmark });
  }

  public seekToTick(targetTick: number): ReplayTickFrame | null {
    if (this.frames.length === 0) return null;
    let lo = 0;
    let hi = this.frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.frames[mid].tick < targetTick) lo = mid + 1;
      else hi = mid;
    }
    return this.frames[lo] ?? null;
  }

  public seekToRound(round: number): ReplayTickFrame | null {
    return this.frames.find((f) => f.round === round) ?? null;
  }

  public exportDemoJson(): string {
    const archive: CstvDemoArchive = {
      magic: 'CS2DEM_V1',
      mapId: this.mapId,
      tickRate: this.tickRate,
      frames: this.frames,
      bookmarks: this.bookmarks,
    };
    return JSON.stringify(archive);
  }

  public static importDemoJson(raw: string): CstvReplayRecorder {
    const parsed = JSON.parse(raw) as CstvDemoArchive;
    if (!parsed || parsed.magic !== 'CS2DEM_V1' || !Array.isArray(parsed.frames)) {
      throw new Error('Invalid CS2DEM_V1 replay archive');
    }
    const rec = new CstvReplayRecorder(parsed.mapId, parsed.tickRate);
    rec.frames = parsed.frames;
    rec.bookmarks = Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [];
    return rec;
  }
}
