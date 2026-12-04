export type VoteIssueKind = 'timeout' | 'changelevel' | 'kick' | 'scramble' | 'surrender';

export interface VoteSessionState {
  active: boolean;
  issue: VoteIssueKind;
  title: string;
  target?: string;
  callerId: string;
  callerName: string;
  team: 'Vanguard' | 'Syndicate';
  eligibleVoterIds: string[];
  votes: Record<string, 'yes' | 'no'>;
  yesVotes: number;
  noVotes: number;
  yesRequired: number;
  secondsLeft: number;
  result?: 'passed' | 'failed';
}

export class VoteSessionManager {
  private current: VoteSessionState | null = null;
  private cooldownRemaining = 0;

  public getState(): VoteSessionState | null {
    return this.current ? { ...this.current, votes: { ...this.current.votes } } : null;
  }

  public startVote(opts: {
    callerId: string;
    callerName: string;
    team: 'Vanguard' | 'Syndicate';
    issue: VoteIssueKind;
    target?: string;
    eligibleVoterIds: string[];
    durationSeconds?: number;
  }): { ok: boolean; reason?: string; state?: VoteSessionState } {
    if (this.current?.active) {
      return { ok: false, reason: 'A vote is already in progress.' };
    }
    if (this.cooldownRemaining > 0) {
      return { ok: false, reason: 'Vote cooldown active.' };
    }
    const voters = Array.from(new Set([opts.callerId, ...opts.eligibleVoterIds]));
    const yesRequired =
      opts.issue === 'kick' || opts.issue === 'surrender'
        ? Math.max(1, voters.length - 1)
        : Math.max(1, Math.floor(voters.length / 2) + 1);

    const titleMap: Record<VoteIssueKind, string> = {
      timeout: 'Call Tactical Timeout (60s)?',
      changelevel: `Change Map to ${opts.target || 'de_dust2'}?`,
      kick: `Kick Player ${opts.target || 'Target'}?`,
      scramble: 'Scramble Teams?',
      surrender: 'Surrender Match?',
    };

    const votes: Record<string, 'yes' | 'no'> = { [opts.callerId]: 'yes' };
    this.current = {
      active: true,
      issue: opts.issue,
      title: titleMap[opts.issue],
      ...(opts.target ? { target: opts.target } : {}),
      callerId: opts.callerId,
      callerName: opts.callerName,
      team: opts.team,
      eligibleVoterIds: voters,
      votes,
      yesVotes: 1,
      noVotes: 0,
      yesRequired,
      secondsLeft: opts.durationSeconds ?? 25,
    };

    if (this.current.yesVotes >= this.current.yesRequired && voters.length <= 1) {
      this.current.active = false;
      this.current.result = 'passed';
      this.cooldownRemaining = 10;
    }

    return { ok: true, state: this.getState()! };
  }

  public castVote(voterId: string, vote: 'yes' | 'no'): { accepted: boolean; state: VoteSessionState | null } {
    if (!this.current || !this.current.active) {
      return { accepted: false, state: this.getState() };
    }
    if (!this.current.eligibleVoterIds.includes(voterId)) {
      return { accepted: false, state: this.getState() };
    }
    this.current.votes[voterId] = vote;
    this.recount();
    return { accepted: true, state: this.getState() };
  }

  public tick(dtSeconds: number): VoteSessionState | null {
    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dtSeconds);
    }
    if (!this.current || !this.current.active) return null;
    this.current.secondsLeft = Math.max(0, this.current.secondsLeft - dtSeconds);
    if (this.current.secondsLeft <= 0) {
      this.current.result =
        this.current.yesVotes >= this.current.yesRequired ? 'passed' : 'failed';
      this.current.active = false;
      this.cooldownRemaining = 10;
    }
    return this.getState();
  }

  public clear(): void {
    this.current = null;
  }

  private recount(): void {
    if (!this.current) return;
    let yes = 0;
    let no = 0;
    for (const v of Object.values(this.current.votes)) {
      if (v === 'yes') yes++;
      else no++;
    }
    this.current.yesVotes = yes;
    this.current.noVotes = no;
    const total = this.current.eligibleVoterIds.length;
    if (yes >= this.current.yesRequired) {
      this.current.active = false;
      this.current.result = 'passed';
      this.cooldownRemaining = 10;
    } else if (no > total - this.current.yesRequired) {
      this.current.active = false;
      this.current.result = 'failed';
      this.cooldownRemaining = 10;
    }
  }
}
