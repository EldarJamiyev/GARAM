import { settingsStore } from '../core/SettingsStore.js';
import {
  getProfileLevelDef,
  getServiceMedalDef,
} from './CS2RankSystem.js';
import { hasCsgoWeaponIcon, renderCsgoWeaponIconHtml } from './CsgoWeaponIcons.js';

export interface ScoreboardPlayerData {
  id: string;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  kills: number;
  deaths: number;
  assists: number;
  adr: number;
  cash: number;
  isAlive: boolean;
  ping: number;
  weaponId?: string;
  level?: number;
  mvps?: number;
  isLocal?: boolean;
  kastPercent?: number;
  headshotPercent?: number;
  hltvRating?: number;
}

export function computeHltvRating(kills: number, deaths: number, assists: number, adr: number): number {
  const kpr = Math.min(2.5, kills * 0.08);
  const dpr = Math.min(1.5, deaths * 0.06);
  const impact = 2.13 * kpr + 0.42 * (assists * 0.05) - 0.41;
  const rating = 0.0073 * 70 + 0.3591 * kpr - 0.5329 * dpr + 0.2372 * impact + 0.0032 * Math.max(0, adr) + 0.1587;
  return Number(Math.max(0.2, Math.min(2.9, rating)).toFixed(2));
}

export interface ScoreboardHalfBreakdown {
  ctFirst: number;
  ctSecond: number;
  tFirst: number;
  tSecond: number;
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>'"]/g, (tag) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  }[tag] || tag));
}

/**
 * Splits round outcomes into 1st-half (rounds 1..12) and 2nd-half (rounds 13+) tallies.
 * Falls back cleanly to live scoreboard totals when full round history is not populated.
 */
export function computeScoreboardHalves(
  roundHistory: ReadonlyArray<{ winner: 'Vanguard' | 'Syndicate' }>,
  ctTotal: number,
  tTotal: number
): ScoreboardHalfBreakdown {
  if (roundHistory.length > 0) {
    let ctFirst = 0;
    let ctSecond = 0;
    let tFirst = 0;
    let tSecond = 0;
    for (let i = 0; i < roundHistory.length; i++) {
      const winner = roundHistory[i].winner;
      if (i < 12) {
        if (winner === 'Vanguard') ctFirst++;
        else tFirst++;
      } else {
        if (winner === 'Vanguard') ctSecond++;
        else tSecond++;
      }
    }
    // Reconcile if caller passed higher authoritative score totals (e.g., multiplayer snapshot)
    if (ctFirst + ctSecond === ctTotal && tFirst + tSecond === tTotal) {
      return { ctFirst, ctSecond, tFirst, tSecond };
    }
  }
  const ctFirst = Math.min(12, Math.max(0, ctTotal));
  const ctSecond = Math.max(0, ctTotal - 12);
  const tFirst = Math.min(12, Math.max(0, tTotal));
  const tSecond = Math.max(0, tTotal - 12);
  return { ctFirst, ctSecond, tFirst, tSecond };
}

function getDeterministicHash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function resolveOperatorLevel(player: ScoreboardPlayerData): number {
  if (typeof player.level === 'number' && player.level > 0) return Math.min(40, Math.max(1, Math.floor(player.level)));
  if (player.isLocal || player.id === 'player') {
    return getProfileLevelDef(settingsStore.settings.profileLevel).level;
  }
  const presets: Record<string, number> = {
    'Vanguard-Alpha': 5,
    'Vanguard-Bravo': 8,
    'Vanguard-Charlie': 14,
    'Vanguard-Delta': 21,
    'Syndicate-Viper': 11,
    'Syndicate-Specter': 17,
    'Syndicate-Kobra': 26,
    'Syndicate-Reaper': 33,
    'Syndicate-Nomad': 39,
  };
  const cleanName = player.name.replace(/^★\s*/, '').replace(/\s*\(You\)$/i, '').trim();
  if (presets[cleanName]) return presets[cleanName];
  return 1 + (getDeterministicHash(player.id || cleanName) % 40);
}

export function resolveOperatorMvps(player: ScoreboardPlayerData): number {
  if (typeof player.mvps === 'number' && player.mvps >= 0) return player.mvps;
  if (player.kills > 0) return Math.min(9, player.kills);
  return 0;
}

function getStatusWeaponSvg(isAlive: boolean, weaponId?: string): string {
  if (!isAlive) {
    return '<img src="/ui/match/dead.svg" width="13" height="13" alt="Dead" class="sb-status-dead" />';
  }
  const resolvedId = weaponId && hasCsgoWeaponIcon(weaponId) ? weaponId : 'garam-47';
  return renderCsgoWeaponIconHtml(resolvedId, 'sb-csgo-weapon');
}

function getServiceMedalSvg(seed: number, isLocal: boolean, level = 13): string {
  const lvlDef = getProfileLevelDef(level);
  if (isLocal) {
    const medalDef = getServiceMedalDef(
      settingsStore.settings.serviceMedalYear,
      settingsStore.settings.serviceMedalTier
    );
    return (
      `<img src="${lvlDef.iconUrl}" width="16" height="16" alt="Rank ${lvlDef.level}: ${escapeHtml(lvlDef.title)}" title="Rank ${lvlDef.level}: ${escapeHtml(lvlDef.title)}" class="sb-medal-img" style="object-fit:contain;vertical-align:middle;" />` +
      `<img src="${medalDef.iconUrl}" width="15" height="15" alt="${escapeHtml(medalDef.title)}" title="${escapeHtml(medalDef.title)}" class="sb-medal-img" style="object-fit:contain;vertical-align:middle;margin-left:2px;" />`
    );
  }
  const botMedalTier = 1 + (seed % 4);
  const botMedal = getServiceMedalDef(2026, botMedalTier);
  return (
    `<img src="${lvlDef.iconUrl}" width="16" height="16" alt="Rank ${lvlDef.level}: ${escapeHtml(lvlDef.title)}" title="Rank ${lvlDef.level}: ${escapeHtml(lvlDef.title)}" class="sb-medal-img" style="object-fit:contain;vertical-align:middle;" />` +
    (seed % 2 === 0
      ? `<img src="${botMedal.iconUrl}" width="14" height="14" alt="${escapeHtml(botMedal.title)}" title="${escapeHtml(botMedal.title)}" class="sb-medal-img" style="object-fit:contain;vertical-align:middle;margin-left:2px;" />`
      : '')
  );
}

function getAvatarHtml(player: ScoreboardPlayerData, isLocal: boolean): string {
  if (isLocal) {
    return (
      `<span class="sb-avatar sb-avatar-local" aria-hidden="true">` +
      `<svg viewBox="0 0 24 24" width="18" height="18">` +
      `<rect width="24" height="24" rx="2" fill="#231c18"/>` +
      `<path d="M12 4.5c2.7 0 4.6 2 4.6 4.7 0 1.8-.8 3.2-1.8 4.1l3.6 3.5v2.7H5.6v-2.7l3.6-3.5c-1-.9-1.8-2.3-1.8-4.1C7.4 6.5 9.3 4.5 12 4.5z" fill="#d4c7b8"/>` +
      `<path d="M9.5 9.3l1.6.7-1.6.8zm5 0l-1.6.7 1.6.8z" fill="#141414"/>` +
      `<path d="M9 14.5h6l-3 2.5z" fill="#c83737"/>` +
      `</svg></span>`
    );
  }
  const src =
    player.team === 'Vanguard'
      ? '/icons/avatars/bot-ct.png'
      : getDeterministicHash(player.id) % 2 === 0
        ? '/icons/avatars/bot-t.png'
        : '/icons/avatars/bot-phoenix.png';
  const ring = player.team === 'Vanguard' ? 'rgba(96, 165, 250, 0.5)' : 'rgba(234, 179, 8, 0.5)';
  return `<span class="sb-avatar" style="border-color:${ring};"><img src="${src}" alt="" width="20" height="20" /></span>`;
}

export function buildPingBarsHtml(ping: number, team: 'Vanguard' | 'Syndicate', isLocal: boolean): string {
  const activeBars = ping <= 35 ? 4 : ping <= 75 ? 3 : ping <= 120 ? 2 : 1;
  const activeColor =
    ping > 110
      ? '#ef4444'
      : ping > 65
        ? '#eab308'
        : team === 'Syndicate' && !isLocal
          ? '#d99b38'
          : '#22c55e';
  const dimColor = 'rgba(148, 163, 184, 0.25)';
  let bars = '';
  for (let i = 1; i <= 4; i++) {
    const h = 3 + i * 2.4;
    const bg = i <= activeBars ? activeColor : dimColor;
    bars += `<i style="height:${h.toFixed(1)}px;background:${bg};"></i>`;
  }
  return `<span class="sb-ping-bars" aria-hidden="true">${bars}</span>`;
}

/**
 * Orders Vanguard & Syndicate rosters so the local player sits cleanly at the center
 * seam between both factions (bottom of Vanguard if CT, top of Syndicate if T),
 * matching the signature gold-bordered divider highlight in Source 2 scoreboards.
 */
export function orderScoreboardRows(
  vanguardTeam: readonly ScoreboardPlayerData[],
  syndicateTeam: readonly ScoreboardPlayerData[]
): ScoreboardPlayerData[] {
  const isLocalRow = (p: ScoreboardPlayerData) => Boolean(p.isLocal) || p.id === 'player';

  const vgRegular = vanguardTeam.filter((p) => !isLocalRow(p));
  const vgLocal = vanguardTeam.filter(isLocalRow);
  const synRegular = syndicateTeam.filter((p) => !isLocalRow(p));
  const synLocal = syndicateTeam.filter(isLocalRow);

  return [...vgRegular, ...vgLocal, ...synLocal, ...synRegular];
}

export function buildScoreboardRowsHtml(
  vanguardTeam: readonly ScoreboardPlayerData[],
  syndicateTeam: readonly ScoreboardPlayerData[]
): string {
  const ordered = orderScoreboardRows(vanguardTeam, syndicateTeam);
  let html = '';

  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    const isLocal = Boolean(p.isLocal) || p.id === 'player';
    const isCt = p.team === 'Vanguard';
    const teamCls = isCt ? 'sb-row-ct' : 'sb-row-t';
    const localCls = isLocal ? ' sb-row-local' : '';
    const deadCls = p.isAlive ? '' : ' sb-row-dead';
    const stripeCls = i % 2 === 1 ? ' sb-row-alt' : '';

    const level = resolveOperatorLevel(p);
    const mvps = resolveOperatorMvps(p);
    const seed = getDeterministicHash(p.id || p.name);
    const statusSvg = getStatusWeaponSvg(p.isAlive, p.weaponId);
    const medalSvg = getServiceMedalSvg(seed, isLocal, level);
    const avatarHtml = getAvatarHtml(p, isLocal);
    const factionLabel = isCt ? 'Garam Vanguard' : 'Obsidian Syndicate';
    const mvpHtml =
      mvps > 0
        ? `<span class="sb-mvp-badge ${isCt ? 'ct' : 't'}" title="${mvps} MVP${mvps > 1 ? 's' : ''}">` +
          `<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">` +
          `<polygon points="8,1 10.1,5.6 15,6.2 11.4,9.6 12.3,14.5 8,12.1 3.7,14.5 4.6,9.6 1,6.2 5.9,5.6"/>` +
          `</svg><sup>${mvps}</sup></span>`
        : '';

    const pingColor = p.ping > 110 ? '#ef4444' : p.ping > 65 ? '#eab308' : '#34d399';

    html +=
      `<tr class="sb-row ${teamCls}${localCls}${deadCls}${stripeCls}" data-player-id="${escapeHtml(p.id)}">` +
      `<td class="sb-td-op">` +
      `<div class="sb-op-wrap">` +
      `<span class="sb-status-icon">${statusSvg}</span>` +
      `<span class="sb-level">${level}</span>` +
      `<span class="sb-medal">${medalSvg}</span>` +
      avatarHtml +
      `<span class="sb-name">${escapeHtml(p.name)}</span>` +
      `</div>` +
      `</td>` +
      `<td class="sb-td-faction">${factionLabel}</td>` +
      `<td class="sb-td-mvp">${mvpHtml}</td>` +
      `<td class="sb-td-num">${p.kills}</td>` +
      `<td class="sb-td-num">${p.assists}</td>` +
      `<td class="sb-td-num">${p.deaths}</td>` +
      `<td class="sb-td-num" title="ADR ${Math.round(p.adr)} / KAST ${Math.round(p.kastPercent ?? 70)}% / HS ${Math.round(p.headshotPercent ?? 45)}%">${Math.round(p.adr)} <small style="color:#94a3b8;font-size:10px;">(${(p.hltvRating ?? computeHltvRating(p.kills, p.deaths, p.assists, p.adr)).toFixed(2)})</small></td>` +
      `<td class="sb-td-ping">` +
      `<div class="sb-ping-wrap">` +
      `<span style="color:${pingColor};">${p.ping}ms</span>` +
      buildPingBarsHtml(p.ping, p.team, isLocal) +
      `</div>` +
      `</td>` +
      `</tr>`;
  }

  return html;
}
