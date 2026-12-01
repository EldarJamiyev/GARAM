import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  buildBottomRightUtilityList,
  formatHudCallout,
  getFactionCrestImageUrl,
  getFireModeIndicatorSvg,
  getHudWeaponSilhouetteSvg,
  getOperatorPortraitUrl,
  getUtilitySlotIconSvg,
} from '../ui/HudPresentation.js';

const INDEX_HTML_PATH = new URL('../../index.html', import.meta.url);

describe('CS2 Borderless PC Gameplay HUD Presentation & DOM Contracts', () => {
  it('formats Dust II and tactical zone callouts into clean CS2 title case while preserving acronyms', () => {
    expect(formatHudCallout('MID DOORS')).toBe('Mid Doors');
    expect(formatHudCallout('ct spawn')).toBe('CT Spawn');
    expect(formatHudCallout('t_spawn')).toBe('T Spawn');
    expect(formatHudCallout('A LONG')).toBe('A Long');
    expect(formatHudCallout('B TUNNELS')).toBe('B Tunnels');
    expect(formatHudCallout('de_dust2')).toBe('Dust II');
    expect(formatHudCallout('  ')).toBe('');
  });

  it('maps CT and T roster slots to bundled portrait assets and faction crests', () => {
    expect(getOperatorPortraitUrl('Vanguard', 0, true)).toBe('/icons/avatars/bot-ct.png');
    expect(getOperatorPortraitUrl('Vanguard', 3, false)).toBe('/icons/avatars/bot-ct.png');
    expect(getOperatorPortraitUrl('Syndicate', 0, false)).toBe('/icons/avatars/bot-t.png');
    expect(getOperatorPortraitUrl('Syndicate', 1, false)).toBe('/icons/avatars/bot-phoenix.png');
    expect(getOperatorPortraitUrl('Syndicate', 0, true)).toBe('/icons/avatars/bot-phoenix.png');

    expect(getFactionCrestImageUrl('Vanguard')).toBe('/icons/hud/team-ct.svg');
    expect(getFactionCrestImageUrl('Syndicate')).toBe('/icons/hud/team-t.svg');
  });

  it('produces crisp SVG silhouettes for firearms, knives, utilities, defuse kit, and fire modes', () => {
    for (const weaponId of [
      'm4a4',
      'vanguard-m4',
      'garam-47',
      'sovereign-awp',
      'usp-s',
      'glock-18',
      'desert-eagle',
      'garam-karambit',
      'butterfly-knife',
      'c4',
    ]) {
      expect(getHudWeaponSilhouetteSvg(weaponId)).toContain('<svg');
    }

    for (const utilId of ['defuse-kit', 'flashbang', 'smoke-grenade', 'he-grenade', 'molotov']) {
      expect(getUtilitySlotIconSvg(utilId)).toContain('<svg');
    }

    expect(getFireModeIndicatorSvg('auto')).toContain('<svg');
    expect(getFireModeIndicatorSvg('semi')).toContain('<svg');
    expect(getFireModeIndicatorSvg('burst')).toContain('<svg');
    expect(getFireModeIndicatorSvg('melee')).toBe('');
  });

  it('orders bottom-right utility icons with Vanguard defuse kit first and clamps grenade counts', () => {
    expect(
      buildBottomRightUtilityList(true, 'Vanguard', {
        flashbang: 2,
        'smoke-grenade': 1,
        'he-grenade': 1,
        molotov: 0,
      })
    ).toEqual(['defuse-kit', 'flashbang', 'flashbang', 'smoke-grenade', 'he-grenade']);

    expect(
      buildBottomRightUtilityList(true, 'Syndicate', {
        flashbang: 1,
        'smoke-grenade': 1,
      })
    ).toEqual(['flashbang', 'smoke-grenade']);
  });

  it('preserves all gameplay HUD DOM IDs in packages/client/index.html', () => {
    const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
    const requiredHudIds = [
      'ui-overlay',
      'cs2-top-matchbar',
      'team-roster-ct',
      'team-roster-t',
      'round-header',
      'round-timer',
      'score-ct',
      'score-t',
      'alive-ct',
      'alive-t',
      'hud-callout',
      'cs2-tactical-toast',
      'killfeed',
      'left-comms-stack',
      'team-chat-log',
      'team-chat-form',
      'team-chat-input',
      'cs2-radio-feed',
      'hud-bottom',
      'hud-cash',
      'hud-velocity-block',
      'hud-speed',
      'hud-armor-badge',
      'hud-armor',
      'hud-armor-fill',
      'hud-hp',
      'hud-hp-fill',
      'cs2-center-badge',
      'cs2-kill-flare',
      'cs2-kill-cards',
      'cs2-faction-emblem',
      'cs2-faction-crest-img',
      'hud-ammo-cur',
      'hud-ammo-res',
      'hud-firemode-icon',
      'reload-indicator',
      'reload-fill',
      'slot-bar',
      'slot-1',
      'slot-2',
      'slot-3',
      'slot-4',
      'slot-5',
      'hud-weapon-name',
    ];
    for (const id of requiredHudIds) {
      expect(html, `Missing HUD element #${id}`).toContain(`id="${id}"`);
    }
  });
});
