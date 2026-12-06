import {
  parseMatchZyGet5Config,
  type MatchZyGet5Config,
  type MatchZyGoingLiveEvent,
  type MatchZyLiveEvent,
  type MatchZyMapResultEvent,
  type MatchZyRoundEndedEvent,
  type MatchZySeriesStartedEvent,
  type MatchZyStatsTeam,
  type MatchZyWinner,
} from './MatchZyGet5Schema.js';

export type MatchZyStage =
  | 'WARMUP'
  | 'KNIFE_ROUND'
  | 'KNIFE_VETO_CHOICE'
  | 'LIVE'
  | 'PAUSED_TACTICAL'
  | 'PAUSED_TECH'
  | 'OVERTIME'
  | 'FINISHED';

export interface RoundBackupSnapshot {
  roundNumber: number;
  ctScore: number;
  tScore: number;
  ctLossStreak: number;
  tLossStreak: number;
  cashByPlayer: Record<string, number>;
}

export interface MatchZyCommandResult {
  handled: boolean;
  notice: string;
  swapTeamsRequired?: boolean;
  startLiveMatchRequired?: boolean;
  startKnifeRoundRequired?: boolean;
  restoreSnapshot?: RoundBackupSnapshot;
}

export interface PracticePlayerPosition {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface PracticeModeState {
  enabled: boolean;
  dryRun: boolean;
  noFlashPlayers: string[];
  savedPositions: Record<string, PracticePlayerPosition>;
  grenadeHistoryCount: number;
}

export class MatchZyController {
  public stage: MatchZyStage = 'WARMUP';
  public teamReady: Record<'Vanguard' | 'Syndicate', boolean> = {
    Vanguard: false,
    Syndicate: false,
  };
  public unreadyPauseConfirm: Record<'Vanguard' | 'Syndicate', boolean> = {
    Vanguard: false,
    Syndicate: false,
  };
  public tacticalTimeoutsRemaining: Record<'Vanguard' | 'Syndicate', number> = {
    Vanguard: 3,
    Syndicate: 3,
  };
  public knifeWinner: 'Vanguard' | 'Syndicate' | null = null;
  public coaches = new Map<string, 'Vanguard' | 'Syndicate'>();
  public loadedConfig: MatchZyGet5Config | null = null;
  public currentMapNumber = 0;
  public practiceMode: PracticeModeState = {
    enabled: false,
    dryRun: false,
    noFlashPlayers: [],
    savedPositions: {},
    grenadeHistoryCount: 0,
  };
  public liveEvents: MatchZyLiveEvent[] = [];
  private liveEventListeners = new Set<(evt: MatchZyLiveEvent) => void>();
  private backups = new Map<number, RoundBackupSnapshot>();

  public onLiveEvent(listener: (evt: MatchZyLiveEvent) => void): () => void {
    this.liveEventListeners.add(listener);
    return () => this.liveEventListeners.delete(listener);
  }

  public emitLiveEvent<T extends MatchZyLiveEvent>(evt: T): T {
    this.liveEvents.push(evt);
    for (const listener of this.liveEventListeners) {
      listener(evt);
    }
    return evt;
  }

  public loadGet5Config(rawConfig: unknown, rng: () => number = Math.random): MatchZyGet5Config {
    const parsed = parseMatchZyGet5Config(rawConfig, rng);
    this.loadedConfig = parsed;
    this.currentMapNumber = 0;
    this.stage = 'WARMUP';
    this.teamReady = { Vanguard: false, Syndicate: false };
    this.knifeWinner = null;
    if (parsed.team1.coaches) {
      for (const id of Object.keys(parsed.team1.coaches)) this.coaches.set(id, 'Vanguard');
    }
    if (parsed.team2.coaches) {
      for (const id of Object.keys(parsed.team2.coaches)) this.coaches.set(id, 'Syndicate');
    }
    this.emitSeriesStart();
    return parsed;
  }

  public emitSeriesStart(): MatchZySeriesStartedEvent {
    const cfg = this.loadedConfig;
    return this.emitLiveEvent({
      event: 'series_start',
      matchid: cfg?.matchid ?? 1,
      team1: { id: cfg?.team1.id ?? 'team1', name: cfg?.team1.name ?? 'Vanguard' },
      team2: { id: cfg?.team2.id ?? 'team2', name: cfg?.team2.name ?? 'Syndicate' },
      num_maps: cfg?.num_maps ?? 1,
    });
  }

  public emitGoingLive(mapNumber = this.currentMapNumber): MatchZyGoingLiveEvent {
    return this.emitLiveEvent({
      event: 'going_live',
      matchid: this.loadedConfig?.matchid ?? 1,
      map_number: mapNumber,
    });
  }

  public emitRoundEnd(payload: {
    roundNumber: number;
    roundTimeMs: number;
    reason: number;
    winner: MatchZyWinner;
    team1: MatchZyStatsTeam;
    team2: MatchZyStatsTeam;
    mapNumber?: number;
  }): MatchZyRoundEndedEvent {
    return this.emitLiveEvent({
      event: 'round_end',
      matchid: this.loadedConfig?.matchid ?? 1,
      map_number: payload.mapNumber ?? this.currentMapNumber,
      round_number: payload.roundNumber,
      round_time: payload.roundTimeMs,
      reason: payload.reason,
      winner: payload.winner,
      team1: payload.team1,
      team2: payload.team2,
    });
  }

  public emitMapResult(payload: {
    winner: MatchZyWinner;
    team1: MatchZyStatsTeam;
    team2: MatchZyStatsTeam;
    mapNumber?: number;
  }): MatchZyMapResultEvent {
    return this.emitLiveEvent({
      event: 'map_result',
      matchid: this.loadedConfig?.matchid ?? 1,
      map_number: payload.mapNumber ?? this.currentMapNumber,
      winner: payload.winner,
      team1: payload.team1,
      team2: payload.team2,
    });
  }

  public setPracticeMode(enabled: boolean, options?: { dryRun?: boolean }): void {
    this.practiceMode.enabled = enabled;
    if (!enabled) {
      this.practiceMode.dryRun = false;
      this.practiceMode.noFlashPlayers = [];
    } else if (options?.dryRun !== undefined) {
      this.practiceMode.dryRun = options.dryRun;
    }
  }

  public toggleNoFlash(playerId: string): boolean {
    const idx = this.practiceMode.noFlashPlayers.indexOf(playerId);
    if (idx >= 0) {
      this.practiceMode.noFlashPlayers.splice(idx, 1);
      return false;
    }
    this.practiceMode.noFlashPlayers.push(playerId);
    return true;
  }

  public savePracticePosition(playerId: string, pos: PracticePlayerPosition): void {
    this.practiceMode.savedPositions[playerId] = { ...pos };
  }

  public getPracticePosition(playerId: string): PracticePlayerPosition | undefined {
    const saved = this.practiceMode.savedPositions[playerId];
    return saved ? { ...saved } : undefined;
  }

  public recordPracticeGrenade(): number {
    this.practiceMode.grenadeHistoryCount++;
    return this.practiceMode.grenadeHistoryCount;
  }

  public saveRoundBackup(snapshot: RoundBackupSnapshot): void {
    this.backups.set(snapshot.roundNumber, {
      ...snapshot,
      cashByPlayer: { ...snapshot.cashByPlayer },
    });
  }

  public getRoundBackup(roundNumber: number): RoundBackupSnapshot | undefined {
    const found = this.backups.get(roundNumber);
    return found ? { ...found, cashByPlayer: { ...found.cashByPlayer } } : undefined;
  }

  public completeKnifeRound(winner: 'Vanguard' | 'Syndicate'): void {
    if (this.stage !== 'KNIFE_ROUND') return;
    this.knifeWinner = winner;
    this.stage = 'KNIFE_VETO_CHOICE';
  }

  public handleChatCommand(
    senderId: string,
    senderTeam: 'Vanguard' | 'Syndicate',
    rawMessage: string
  ): MatchZyCommandResult {
    const trimmed = rawMessage.trim();
    if (!trimmed.startsWith('.')) {
      return { handled: false, notice: '' };
    }
    const [rawCmd, ...args] = trimmed.split(/\s+/);
    const cmd = rawCmd.toLowerCase();

    switch (cmd) {
      case '.ready': {
        this.teamReady[senderTeam] = true;
        if (this.stage === 'WARMUP' && this.teamReady.Vanguard && this.teamReady.Syndicate) {
          const skipKnife =
            this.loadedConfig?.side_type === 'never_knife' ||
            this.loadedConfig?.map_sides[this.currentMapNumber] === 'team1_ct' ||
            this.loadedConfig?.map_sides[this.currentMapNumber] === 'team1_t';
          if (skipKnife) {
            this.stage = 'LIVE';
            this.emitGoingLive();
            return {
              handled: true,
              notice: 'MatchZy: Both teams READY — Skipping Knife per Get5 config, MATCH IS LIVE!',
              startLiveMatchRequired: true,
            };
          }
          this.stage = 'KNIFE_ROUND';
          return {
            handled: true,
            notice: 'MatchZy: Both teams READY — Starting Knife Round for Side Pick!',
            startKnifeRoundRequired: true,
          };
        }
        return {
          handled: true,
          notice: `MatchZy: ${senderTeam} marked READY.`,
        };
      }

      case '.unready': {
        if (this.stage !== 'WARMUP') {
          return { handled: true, notice: 'MatchZy: Cannot .unready once live.' };
        }
        this.teamReady[senderTeam] = false;
        return { handled: true, notice: `MatchZy: ${senderTeam} marked NOT READY.` };
      }

      case '.stay': {
        if (this.stage !== 'KNIFE_VETO_CHOICE') {
          return { handled: true, notice: 'MatchZy: Side choice only available after knife round.' };
        }
        if (this.knifeWinner && senderTeam !== this.knifeWinner) {
          return { handled: true, notice: `MatchZy: Only ${this.knifeWinner} may choose .stay or .switch.` };
        }
        this.stage = 'LIVE';
        this.emitGoingLive();
        return {
          handled: true,
          notice: `MatchZy: ${senderTeam} chose .stay — MATCH IS LIVE!`,
          swapTeamsRequired: false,
          startLiveMatchRequired: true,
        };
      }

      case '.switch':
      case '.swap': {
        if (this.stage !== 'KNIFE_VETO_CHOICE') {
          return { handled: true, notice: 'MatchZy: Side choice only available after knife round.' };
        }
        if (this.knifeWinner && senderTeam !== this.knifeWinner) {
          return { handled: true, notice: `MatchZy: Only ${this.knifeWinner} may choose .stay or .switch.` };
        }
        this.stage = 'LIVE';
        this.emitGoingLive();
        return {
          handled: true,
          notice: `MatchZy: ${senderTeam} chose .switch — Swapping sides and GOING LIVE!`,
          swapTeamsRequired: true,
          startLiveMatchRequired: true,
        };
      }

      case '.pause': {
        if (this.stage !== 'LIVE' && this.stage !== 'OVERTIME') {
          return { handled: true, notice: 'MatchZy: Can only pause during LIVE or OVERTIME.' };
        }
        if (this.tacticalTimeoutsRemaining[senderTeam] <= 0) {
          return { handled: true, notice: `MatchZy: ${senderTeam} has 0 tactical timeouts left.` };
        }
        this.tacticalTimeoutsRemaining[senderTeam]--;
        this.stage = 'PAUSED_TACTICAL';
        this.unreadyPauseConfirm = { Vanguard: false, Syndicate: false };
        return {
          handled: true,
          notice: `MatchZy: ${senderTeam} called Tactical Timeout (${this.tacticalTimeoutsRemaining[senderTeam]} remaining). Both teams type .unpause to resume.`,
        };
      }

      case '.tech': {
        if (this.stage !== 'LIVE' && this.stage !== 'OVERTIME') {
          return { handled: true, notice: 'MatchZy: Can only call .tech during LIVE or OVERTIME.' };
        }
        this.stage = 'PAUSED_TECH';
        this.unreadyPauseConfirm = { Vanguard: false, Syndicate: false };
        return { handled: true, notice: `MatchZy: ${senderTeam} initiated Technical Pause.` };
      }

      case '.unpause': {
        if (this.stage !== 'PAUSED_TACTICAL' && this.stage !== 'PAUSED_TECH') {
          return { handled: true, notice: 'MatchZy: Match is not paused.' };
        }
        this.unreadyPauseConfirm[senderTeam] = true;
        if (this.unreadyPauseConfirm.Vanguard && this.unreadyPauseConfirm.Syndicate) {
          this.stage = 'LIVE';
          this.unreadyPauseConfirm = { Vanguard: false, Syndicate: false };
          return { handled: true, notice: 'MatchZy: Both teams confirmed .unpause — Match RESUMED!' };
        }
        return {
          handled: true,
          notice: `MatchZy: ${senderTeam} ready to unpause. Waiting on opposing team.`,
        };
      }

      case '.backup': {
        const roundArg = parseInt(args[0] ?? '0', 10);
        const snap =
          roundArg > 0
            ? this.getRoundBackup(roundArg)
            : Array.from(this.backups.values()).pop();
        if (!snap) {
          return { handled: true, notice: 'MatchZy: No round backup snapshot found.' };
        }
        return {
          handled: true,
          notice: `MatchZy: Restoring round ${snap.roundNumber} (${snap.ctScore}-${snap.tScore}).`,
          restoreSnapshot: snap,
        };
      }

      case '.coach': {
        const targetSide =
          args[0]?.toLowerCase() === 't' || args[0]?.toLowerCase() === 'syndicate'
            ? 'Syndicate'
            : args[0]?.toLowerCase() === 'ct' || args[0]?.toLowerCase() === 'vanguard'
              ? 'Vanguard'
              : senderTeam;
        this.coaches.set(senderId, targetSide);
        return {
          handled: true,
          notice: `MatchZy: Registered player as tactical COACH for ${targetSide}.`,
        };
      }

      case '.prac': {
        this.setPracticeMode(true);
        return { handled: true, notice: 'MatchZy: Practice Mode ENABLED (.noflash, .dryrun, .exitprac).' };
      }

      case '.exitprac': {
        this.setPracticeMode(false);
        return { handled: true, notice: 'MatchZy: Practice Mode DISABLED.' };
      }

      case '.dryrun': {
        if (!this.practiceMode.enabled) {
          return { handled: true, notice: 'MatchZy: .dryrun requires Practice Mode (.prac).' };
        }
        this.practiceMode.dryRun = !this.practiceMode.dryRun;
        return {
          handled: true,
          notice: `MatchZy: Practice DryRun ${this.practiceMode.dryRun ? 'ENABLED' : 'DISABLED'}.`,
        };
      }

      case '.noflash': {
        if (!this.practiceMode.enabled) {
          return { handled: true, notice: 'MatchZy: .noflash requires Practice Mode (.prac).' };
        }
        const active = this.toggleNoFlash(senderId);
        return {
          handled: true,
          notice: `MatchZy: NoFlash ${active ? 'ENABLED' : 'DISABLED'} for ${senderId}.`,
        };
      }

      default:
        return { handled: false, notice: '' };
    }
  }
}
