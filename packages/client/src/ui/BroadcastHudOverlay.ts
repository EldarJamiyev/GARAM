import { computeLossBonusDollars, type ValveGsiPayload } from '@garam/shared';
import {
  toLexogrineCsgoGame,
  type ValveGsiWithCountdowns,
} from './GsiToLexogrineAdapter.js';
import type { LexogrineHudHandle } from './LexogrineHudRoot.js';

export class BroadcastHudOverlay {
  private root: HTMLElement | null = null;
  private lexogrineHandle: LexogrineHudHandle | null = null;
  private lexogrineLoadPromise: Promise<LexogrineHudHandle | null> | null = null;
  private lastGsi: ValveGsiWithCountdowns | null = null;
  private disposed = false;
  public isVisible = false;

  public toggle(force?: boolean): void {
    if (this.disposed) return;
    const next = force !== undefined ? force : !this.isVisible;
    this.isVisible = next;
    if (next) {
      this.ensureDom();
      if (this.lexogrineHandle) {
        if (this.root) this.root.style.display = 'none';
        this.lexogrineHandle.setVisible(true);
      } else {
        if (this.root) this.root.style.display = 'flex';
        void this.mountLexogrineHud();
      }
    } else {
      if (this.root) this.root.style.display = 'none';
      this.lexogrineHandle?.setVisible(false);
    }
  }

  public async mountLexogrineHud(
    parent?: HTMLElement | null
  ): Promise<LexogrineHudHandle | null> {
    if (this.disposed || typeof document === 'undefined') return null;
    if (this.lexogrineHandle) {
      this.lexogrineHandle.setVisible(this.isVisible);
      return this.lexogrineHandle;
    }
    if (this.lexogrineLoadPromise) {
      return this.lexogrineLoadPromise;
    }

    this.lexogrineLoadPromise = import('./LexogrineHudRoot.js')
      .then((mod) => {
        if (this.disposed) return null;
        const initialGame = this.lastGsi ? toLexogrineCsgoGame(this.lastGsi) : null;
        const handle = mod.mountLexogrineHud(parent, initialGame);
        handle.setVisible(this.isVisible);
        this.lexogrineHandle = handle;
        if (this.root) this.root.style.display = 'none';
        return handle;
      })
      .catch(() => null)
      .finally(() => {
        this.lexogrineLoadPromise = null;
      });

    return this.lexogrineLoadPromise;
  }

  public updateFromGsi(gsi: ValveGsiPayload | ValveGsiWithCountdowns): void {
    if (this.disposed || !this.isVisible) return;
    this.lastGsi = gsi;
    this.ensureDom();
    if (!this.root) return;

    if (this.lexogrineHandle) {
      this.root.style.display = 'none';
      this.lexogrineHandle.setVisible(true);
      this.lexogrineHandle.update(toLexogrineCsgoGame(gsi));
      return;
    }

    const players = Object.entries(gsi.allplayers).map(([id, p]) => ({ id, ...p }));
    const ctPlayers = players.filter((p) => p.team === 'CT').slice(0, 5);
    const tPlayers = players.filter((p) => p.team === 'T').slice(0, 5);

    const ctLoss = computeLossBonusDollars(gsi.map.team_ct.consecutive_round_losses);
    const tLoss = computeLossBonusDollars(gsi.map.team_t.consecutive_round_losses);

    const renderPlayerCard = (p: (typeof players)[number], isCt: boolean) => {
      const dead = p.state.health <= 0;
      const accent = isCt ? '#38bdf8' : '#f59e0b';
      const hpBar = Math.max(0, Math.min(100, p.state.health));
      return `
        <div style="display:flex;flex-direction:column;gap:3px;padding:6px 8px;border-radius:4px;
          background:${dead ? 'rgba(15,23,42,0.52)' : 'rgba(10,16,28,0.88)'};
          border-${isCt ? 'left' : 'right'}:3px solid ${dead ? '#475569' : accent};opacity:${dead ? '0.52' : '1'};">
          <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;color:#f8fafc;">
            <span>${p.name}</span>
            <span style="color:${dead ? '#94a3b8' : accent};">${dead ? 'DEAD' : `${p.state.health} HP`}</span>
          </div>
          <div style="height:3px;background:rgba(255,255,255,0.1);border-radius:2px;overflow:hidden;">
            <div style="height:100%;width:${hpBar}%;background:${accent};"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;">
            <span>${p.active_weapon.toUpperCase()}</span>
            <span>$${p.state.money} · ${p.match_stats.kills}/${p.match_stats.deaths}</span>
          </div>
        </div>
      `;
    };

    this.root.innerHTML = `
      <div style="position:fixed;top:98px;left:50%;transform:translateX(-50%);display:flex;gap:18px;align-items:center;
        padding:6px 18px;background:rgba(9,13,22,0.92);border:1px solid rgba(148,163,184,0.28);border-radius:6px;">
        <div style="text-align:right;font-size:11px;">
          <div style="color:#38bdf8;font-weight:800;">CT EQUIP $${gsi.map.team_ct.equip_value.toLocaleString()}</div>
          <div style="color:#94a3b8;">LOSS BONUS $${ctLoss}</div>
        </div>
        <div style="font-size:18px;font-weight:900;color:#fff;letter-spacing:2px;">
          <span style="color:#38bdf8;">${gsi.map.team_ct.score}</span> : <span style="color:#f59e0b;">${gsi.map.team_t.score}</span>
        </div>
        <div style="text-align:left;font-size:11px;">
          <div style="color:#f59e0b;font-weight:800;">T EQUIP $${gsi.map.team_t.equip_value.toLocaleString()}</div>
          <div style="color:#94a3b8;">LOSS BONUS $${tLoss}</div>
        </div>
      </div>
      <div style="position:fixed;left:12px;bottom:140px;width:210px;display:flex;flex-direction:column;gap:5px;">
        ${ctPlayers.map((p) => renderPlayerCard(p, true)).join('')}
      </div>
      <div style="position:fixed;right:12px;bottom:140px;width:210px;display:flex;flex-direction:column;gap:5px;">
        ${tPlayers.map((p) => renderPlayerCard(p, false)).join('')}
      </div>
    `;
  }

  public destroy(): void {
    this.disposed = true;
    this.isVisible = false;
    this.lexogrineHandle?.destroy();
    this.lexogrineHandle = null;
    this.lexogrineLoadPromise = null;
    this.lastGsi = null;
    this.root?.remove();
    this.root = null;
  }

  public dispose(): void {
    this.destroy();
  }

  private ensureDom(): void {
    if (this.root || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'cs2-broadcast-hud';
    el.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:95;display:none;font-family:'Barlow Condensed',Inter,sans-serif;";
    (document.getElementById('ui-overlay') ?? document.body).appendChild(el);
    this.root = el;
  }
}
