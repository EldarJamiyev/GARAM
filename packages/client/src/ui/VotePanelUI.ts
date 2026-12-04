import { VoteSessionManager, type VoteIssueKind, type VoteSessionState } from '@garam/shared';

export interface VotePanelCallbacks {
  onVoteCastOnline?: (vote: 'yes' | 'no') => void;
  onOfflineVotePassed?: (issue: VoteIssueKind, target?: string) => void;
}

export class VotePanelUI {
  private callbacks: VotePanelCallbacks;
  private root: HTMLElement | null = null;
  private manager = new VoteSessionManager();
  private localVoted: 'yes' | 'no' | null = null;
  private serverSnapshot: {
    active: boolean;
    issue?: string;
    title?: string;
    callerName?: string;
    yesVotes: number;
    noVotes: number;
    yesRequired: number;
    secondsLeft: number;
    result?: 'passed' | 'failed';
  } | null = null;
  private hideTimeout: ReturnType<typeof setTimeout> | null = null;

  public isActive = false;

  constructor(callbacks: VotePanelCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public startOfflineVote(opts: {
    callerName: string;
    team: 'Vanguard' | 'Syndicate';
    issue: VoteIssueKind;
    target?: string;
    teammateIds?: string[];
  }): boolean {
    const voters = ['local', ...(opts.teammateIds ?? ['ally_1', 'ally_2', 'ally_3', 'ally_4'])];
    const res = this.manager.startVote({
      callerId: 'local',
      callerName: opts.callerName,
      team: opts.team,
      issue: opts.issue,
      target: opts.target,
      eligibleVoterIds: voters,
      durationSeconds: 22,
    });
    if (!res.ok || !res.state) return false;
    this.localVoted = 'yes';
    this.serverSnapshot = null;
    this.isActive = res.state.active;
    this.renderState(res.state);

    // Allies vote deterministically after short human-paced intervals
    for (let i = 1; i < voters.length; i++) {
      const voterId = voters[i];
      setTimeout(() => {
        const voteChoice: 'yes' | 'no' = opts.issue === 'timeout' || i <= 2 ? 'yes' : 'no';
        const cast = this.manager.castVote(voterId, voteChoice);
        if (cast.state) {
          this.renderState(cast.state);
          if (!cast.state.active) {
            this.finishOfflineVote(cast.state);
          }
        }
      }, 600 * i);
    }
    if (!res.state.active) {
      this.finishOfflineVote(res.state);
    }
    return true;
  }

  public applyServerVoteState(pkt: {
    active: boolean;
    issue?: string;
    title?: string;
    callerName?: string;
    yesVotes: number;
    noVotes: number;
    yesRequired: number;
    secondsLeft: number;
    result?: 'passed' | 'failed';
  }): void {
    this.serverSnapshot = pkt;
    if (!pkt.active && pkt.result) {
      this.isActive = false;
      this.renderState(pkt);
      this.scheduleHide();
      return;
    }
    if (pkt.active && !this.isActive) {
      this.localVoted = null;
    }
    this.isActive = pkt.active;
    this.renderState(pkt);
  }

  public castVote(vote: 'yes' | 'no', isOnline = false): boolean {
    if (!this.isActive) return false;
    this.localVoted = vote;
    if (isOnline) {
      this.callbacks.onVoteCastOnline?.(vote);
      if (this.serverSnapshot) this.renderState(this.serverSnapshot);
      return true;
    }
    const res = this.manager.castVote('local', vote);
    if (!res.accepted || !res.state) return false;
    this.renderState(res.state);
    if (!res.state.active) {
      this.finishOfflineVote(res.state);
    }
    return true;
  }

  public tick(dtSeconds: number): void {
    if (!this.isActive || this.serverSnapshot) return;
    const updated = this.manager.tick(dtSeconds);
    if (!updated) return;
    this.renderState(updated);
    if (!updated.active) {
      this.finishOfflineVote(updated);
    }
  }

  private finishOfflineVote(st: VoteSessionState): void {
    this.isActive = false;
    this.renderState(st);
    if (st.result === 'passed') {
      this.callbacks.onOfflineVotePassed?.(st.issue, st.target);
    }
    this.scheduleHide();
  }

  private scheduleHide(): void {
    if (this.hideTimeout) clearTimeout(this.hideTimeout);
    this.hideTimeout = setTimeout(() => {
      if (this.root && !this.isActive) {
        this.root.style.display = 'none';
      }
    }, 2400);
  }

  private ensureDom(): void {
    if (this.root || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'cs2-vote-panel';
    el.style.cssText =
      'position:fixed;left:16px;top:34%;width:270px;z-index:110;display:none;flex-direction:column;gap:8px;' +
      'padding:12px 14px;border-radius:6px;background:rgba(12,17,26,0.92);backdrop-filter:blur(6px);' +
      'border:1px solid rgba(56,189,248,0.45);box-shadow:0 12px 32px rgba(0,0,0,0.65);' +
      'color:#f8fafc;font-family:\'Barlow Condensed\',Inter,sans-serif;pointer-events:none;';
    (document.getElementById('ui-overlay') ?? document.body).appendChild(el);
    this.root = el;
  }

  private renderState(st: {
    active: boolean;
    title?: string;
    callerName?: string;
    yesVotes: number;
    noVotes: number;
    yesRequired: number;
    secondsLeft: number;
    result?: 'passed' | 'failed';
  }): void {
    this.ensureDom();
    if (!this.root) return;
    if (this.hideTimeout) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    }
    this.root.style.display = 'flex';
    const banner =
      st.result === 'passed'
        ? '<span style="color:#4ade80;">VOTE PASSED</span>'
        : st.result === 'failed'
          ? '<span style="color:#f87171;">VOTE FAILED</span>'
          : `<span style="color:#94a3b8;">${Math.ceil(st.secondsLeft)}s REMAINING</span>`;

    const yesBorder = this.localVoted === 'yes' ? '1px solid #4ade80' : '1px solid rgba(74,222,128,0.35)';
    const noBorder = this.localVoted === 'no' ? '1px solid #f87171' : '1px solid rgba(248,113,113,0.35)';

    this.root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:1px;color:#38bdf8;font-weight:700;">
        <span>CALL VOTE // ${(st.callerName || 'PLAYER').toUpperCase()}</span>
        ${banner}
      </div>
      <div style="font-size:16px;font-weight:800;letter-spacing:0.5px;color:#fff;">
        ${st.title || 'Vote in Progress'}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;font-weight:800;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 9px;border-radius:4px;background:rgba(22,101,52,0.35);border:${yesBorder};color:#86efac;">
          <span>[F1] YES</span>
          <span>${st.yesVotes} / ${st.yesRequired}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 9px;border-radius:4px;background:rgba(127,29,29,0.35);border:${noBorder};color:#fca5a5;">
          <span>[F2] NO</span>
          <span>${st.noVotes}</span>
        </div>
      </div>
    `;
  }
}
