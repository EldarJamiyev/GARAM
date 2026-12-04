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
  private backups = new Map<number, RoundBackupSnapshot>();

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

      default:
        return { handled: false, notice: '' };
    }
  }
}
