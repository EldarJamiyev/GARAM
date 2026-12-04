import {
  applyPremierBan,
  applyPremierSidePick,
  createPremierVetoSession,
  PREMIER_ACTIVE_DUTY_POOL,
  type MapId,
  type PremierVetoState,
} from '@garam/shared';
import type { ActiveMapId, PlayerFaction } from '../core/SettingsStore.js';
import { mapDisplayLabel } from './ServerBrowser.js';

export interface PremierVetoCallbacks {
  onComplete: (mapId: ActiveMapId, startingFaction: PlayerFaction) => void;
  onCancel?: () => void;
  onUiClick?: () => void;
}

const DEFAULT_TEAM_A_WINRATES: Readonly<Record<string, number>> = {
  de_dust2: 64,
  de_mirage: 72,
  de_inferno: 58,
  de_nuke: 42,
  de_vertigo: 46,
  de_anubis: 68,
  de_ancient: 54,
};

const DEFAULT_TEAM_B_WINRATES: Readonly<Record<string, number>> = {
  de_dust2: 52,
  de_mirage: 48,
  de_inferno: 74,
  de_nuke: 69,
  de_vertigo: 61,
  de_anubis: 44,
  de_ancient: 63,
};

const MAP_SHORT_LABELS: Readonly<Record<string, string>> = {
  de_dust2: 'DUST II',
  de_mirage: 'MIRAGE',
  de_inferno: 'INFERNO',
  de_nuke: 'NUKE',
  de_vertigo: 'VERTIGO',
  de_anubis: 'ANUBIS',
  de_ancient: 'ANCIENT',
};

function computePolygonPoints(
  rates: Readonly<Record<string, number>>,
  pool: readonly MapId[],
  cx: number,
  cy: number,
  maxRadius: number
): string {
  return pool
    .map((mapId, idx) => {
      const angle = -Math.PI / 2 + (idx * Math.PI * 2) / pool.length;
      const pct = Math.max(0.15, Math.min(1, (rates[mapId] ?? 50) / 100));
      const r = pct * maxRadius;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function renderPremierSpiderChartSvg(
  pool: readonly MapId[] = PREMIER_ACTIVE_DUTY_POOL,
  teamARates: Readonly<Record<string, number>> = DEFAULT_TEAM_A_WINRATES,
  teamBRates: Readonly<Record<string, number>> = DEFAULT_TEAM_B_WINRATES
): string {
  const size = 240;
  const cx = 120;
  const cy = 120;
  const maxR = 78;

  const rings = [0.25, 0.5, 0.75, 1].map((scale) => {
    const pts = pool
      .map((_, idx) => {
        const angle = -Math.PI / 2 + (idx * Math.PI * 2) / pool.length;
        const r = maxR * scale;
        return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
      })
      .join(' ');
    return `<polygon points="${pts}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>`;
  });

  const axes = pool
    .map((mapId, idx) => {
      const angle = -Math.PI / 2 + (idx * Math.PI * 2) / pool.length;
      const x2 = cx + Math.cos(angle) * maxR;
      const y2 = cy + Math.sin(angle) * maxR;
      const lx = cx + Math.cos(angle) * (maxR + 20);
      const ly = cy + Math.sin(angle) * (maxR + 20) + 3;
      const label = MAP_SHORT_LABELS[mapId] ?? mapId.replace(/^de_/, '').toUpperCase();
      return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(148,163,184,0.25)" stroke-width="1"/>` +
        `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="#cbd5e1" font-size="9" font-weight="700" text-anchor="middle">${label}</text>`;
    })
    .join('');

  const polyA = computePolygonPoints(teamARates, pool, cx, cy, maxR);
  const polyB = computePolygonPoints(teamBRates, pool, cx, cy, maxR);

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="Premier Team Map Win Rate Radar">
      ${rings.join('')}
      ${axes}
      <polygon points="${polyB}" fill="rgba(245,158,11,0.22)" stroke="#f59e0b" stroke-width="1.8"/>
      <polygon points="${polyA}" fill="rgba(56,189,248,0.28)" stroke="#38bdf8" stroke-width="2"/>
    </svg>
  `;
}

export class PremierVetoUI {
  private callbacks: PremierVetoCallbacks;
  private overlay: HTMLElement | null = null;
  private state: PremierVetoState = createPremierVetoSession();
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  public isOpen = false;

  constructor(callbacks: PremierVetoCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): PremierVetoState {
    return this.state;
  }

  public open(): void {
    this.clearBotTimer();
    this.state = createPremierVetoSession();
    this.isOpen = true;
    this.ensureOverlay();
    if (this.overlay) {
      this.overlay.style.display = 'flex';
    }
    this.render();
  }

  public close(notifyCancel = false): void {
    this.clearBotTimer();
    this.isOpen = false;
    if (this.overlay) {
      this.overlay.style.display = 'none';
    }
    if (notifyCancel) {
      this.callbacks.onCancel?.();
    }
  }

  public banMap(mapId: MapId): boolean {
    if (this.state.phase !== 'TEAM_A_BAN_2' && this.state.phase !== 'TEAM_A_BAN_1') {
      return false;
    }
    const ok = applyPremierBan(this.state, 'A', mapId);
    if (!ok) return false;
    this.callbacks.onUiClick?.();
    this.render();
    this.scheduleBotTurnIfNeeded();
    return true;
  }

  public stepBotAiNow(): void {
    this.clearBotTimer();
    while (this.state.phase === 'TEAM_B_BAN_3' || this.state.phase === 'TEAM_B_PICK_SIDE') {
      if (this.state.phase === 'TEAM_B_BAN_3') {
        // AI bans the map where Team A has highest win rate (with B advantage tiebreaker)
        const candidates = [...this.state.remainingMaps].sort((a, b) => {
          const scoreA = (DEFAULT_TEAM_A_WINRATES[a] ?? 50) - (DEFAULT_TEAM_B_WINRATES[a] ?? 50);
          const scoreB = (DEFAULT_TEAM_A_WINRATES[b] ?? 50) - (DEFAULT_TEAM_B_WINRATES[b] ?? 50);
          return scoreB - scoreA;
        });
        const target = candidates[0];
        if (!target || !applyPremierBan(this.state, 'B', target)) break;
      } else if (this.state.phase === 'TEAM_B_PICK_SIDE') {
        const chosen = this.state.selectedMap;
        // Favor CT/Vanguard on defender-sided maps like Nuke/Inferno/Ancient
        const teamBPicksVanguard =
          chosen === 'de_nuke' || chosen === 'de_inferno' || chosen === 'de_ancient';
        applyPremierSidePick(this.state, teamBPicksVanguard ? 'Vanguard' : 'Syndicate');
        break;
      }
    }
    this.render();
  }

  private scheduleBotTurnIfNeeded(): void {
    if (this.state.phase !== 'TEAM_B_BAN_3' && this.state.phase !== 'TEAM_B_PICK_SIDE') return;
    this.clearBotTimer();
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      this.stepBotAiNow();
    }, 360);
  }

  private clearBotTimer(): void {
    if (this.botTimer !== null) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  private ensureOverlay(): void {
    if (this.overlay || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'premier-veto-overlay';
    el.style.cssText =
      'position:fixed;inset:0;z-index:260;display:none;align-items:center;justify-content:center;' +
      'background:rgba(7,10,16,0.92);backdrop-filter:blur(10px);color:#f8fafc;font-family:Inter,sans-serif;';
    document.body.appendChild(el);
    this.overlay = el;
  }

  private render(): void {
    if (!this.overlay) return;
    const st = this.state;
    const phaseBanner = (() => {
      switch (st.phase) {
        case 'TEAM_A_BAN_2':
          return `YOUR TURN — BAN ${st.bansRemainingInStep} MAP${st.bansRemainingInStep > 1 ? 'S' : ''} (PHASE 1/3)`;
        case 'TEAM_B_BAN_3':
          return `OPPONENT BANNING ${st.bansRemainingInStep} MAP${st.bansRemainingInStep > 1 ? 'S' : ''}...`;
        case 'TEAM_A_BAN_1':
          return 'FINAL DECIDER — BAN 1 MAP (REMAINING MAP WILL BE PLAYED)';
        case 'TEAM_B_PICK_SIDE':
          return 'OPPONENT SELECTING STARTING SIDE...';
        case 'COMPLETE':
          return `MATCH LOCKED: ${mapDisplayLabel(st.selectedMap ?? 'de_dust2').toUpperCase()} · STARTING ${(st.teamAStartingFaction ?? 'Vanguard').toUpperCase()}`;
      }
    })();

    const mapCards = PREMIER_ACTIVE_DUTY_POOL.map((mapId) => {
      const banEntry = st.bannedMaps.find((b) => b.mapId === mapId);
      const isSelected = st.selectedMap === mapId;
      const canBan =
        !banEntry &&
        (st.phase === 'TEAM_A_BAN_2' || st.phase === 'TEAM_A_BAN_1') &&
        st.remainingMaps.includes(mapId);

      const border = isSelected
        ? '2px solid #eab308'
        : banEntry
          ? '1px solid rgba(239,68,68,0.45)'
          : canBan
            ? '1px solid rgba(56,189,248,0.55)'
            : '1px solid rgba(148,163,184,0.22)';
      const opacity = banEntry ? '0.42' : '1';
      const statusText = isSelected
        ? 'SELECTED DECIDER'
        : banEntry
          ? `BANNED BY TEAM ${banEntry.byTeam}`
          : canBan
            ? 'CLICK TO BAN'
            : 'AVAILABLE';
      const statusColor = isSelected
        ? '#facc15'
        : banEntry
          ? '#f87171'
          : canBan
            ? '#38bdf8'
            : '#94a3b8';

      const winA = DEFAULT_TEAM_A_WINRATES[mapId] ?? 50;
      return `
        <button type="button" class="premier-map-card" data-veto-map="${mapId}" ${canBan ? '' : 'disabled'}
          style="display:flex;flex-direction:column;justify-content:space-between;padding:12px;border-radius:6px;
          background:rgba(15,23,42,0.92);border:${border};opacity:${opacity};color:#fff;text-align:left;
          cursor:${canBan ? 'pointer' : 'default'};min-height:92px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-weight:800;font-size:13px;letter-spacing:1px;">${MAP_SHORT_LABELS[mapId] ?? mapId}</span>
            <span style="font-size:10px;color:#38bdf8;font-weight:700;">${winA}% WR</span>
          </div>
          <div style="font-size:10px;font-weight:700;color:${statusColor};letter-spacing:0.6px;margin-top:8px;">
            ${statusText}
          </div>
        </button>
      `;
    }).join('');

    const canConfirm = st.phase === 'COMPLETE' && st.selectedMap !== null;

    this.overlay.innerHTML = `
      <div style="width:min(940px,94vw);background:linear-gradient(180deg,rgba(15,23,42,0.98),rgba(8,12,21,0.98));
        border:1px solid rgba(56,189,248,0.35);border-radius:8px;padding:20px 24px;box-shadow:0 24px 64px rgba(0,0,0,0.85);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(148,163,184,0.2);padding-bottom:12px;">
          <div>
            <div style="font-size:11px;letter-spacing:2px;color:#38bdf8;font-weight:700;">CS2 PREMIER // ACTIVE DUTY MAP VETO</div>
            <div style="font-size:18px;font-weight:800;letter-spacing:1px;color:#f8fafc;margin-top:2px;">${phaseBanner}</div>
          </div>
          <button type="button" id="premier-veto-close" style="background:none;border:1px solid rgba(148,163,184,0.3);color:#cbd5e1;padding:6px 12px;border-radius:4px;cursor:pointer;font-weight:700;">CANCEL</button>
        </div>

        <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:20px;margin-top:16px;align-items:center;">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
            ${mapCards}
          </div>
          <div style="display:flex;flex-direction:column;align-items:center;background:rgba(2,6,23,0.6);border:1px solid rgba(148,163,184,0.16);border-radius:8px;padding:12px;">
            <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#cbd5e1;margin-bottom:6px;">RECENT TEAM WIN-RATE RADAR</div>
            ${renderPremierSpiderChartSvg()}
            <div style="display:flex;gap:14px;font-size:10px;margin-top:4px;">
              <span style="color:#38bdf8;font-weight:700;">● TEAM A (YOU)</span>
              <span style="color:#f59e0b;font-weight:700;">● TEAM B (OPPONENT)</span>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;border-top:1px solid rgba(148,163,184,0.16);padding-top:12px;">
          <button type="button" id="premier-veto-confirm" ${canConfirm ? '' : 'disabled'}
            style="padding:9px 20px;border-radius:5px;border:none;font-weight:800;letter-spacing:1px;
            background:${canConfirm ? '#eab308' : '#334155'};color:${canConfirm ? '#090d16' : '#64748b'};cursor:${canConfirm ? 'pointer' : 'not-allowed'};">
            LOCK MAP &amp; APPLY SIDE
          </button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('.premier-map-card').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mapId = (btn as HTMLElement).dataset.vetoMap as MapId | undefined;
        if (mapId) this.banMap(mapId);
      });
    });

    this.overlay.querySelector('#premier-veto-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close(true);
    });

    this.overlay.querySelector('#premier-veto-confirm')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!st.selectedMap) return;
      const selectedMap = st.selectedMap as ActiveMapId;
      const side: PlayerFaction = st.teamAStartingFaction ?? 'Vanguard';
      this.close(false);
      this.callbacks.onComplete(selectedMap, side);
    });
  }
}
