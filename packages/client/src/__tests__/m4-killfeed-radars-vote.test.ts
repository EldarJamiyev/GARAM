import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { MAP_REGISTRY, VoteSessionManager, validateClientPacket } from '@garam/shared';
import { getCs2goMapRadarUrl } from '../render/CS2GoAssetCatalog.js';
import { HUDManager } from '../ui/HUDManager.js';

class MiniEl {
  tagName: string;
  id = '';
  className = '';
  innerHTML = '';
  textContent = '';
  children: MiniEl[] = [];
  style: Record<string, string> = {};
  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  appendChild(ch: MiniEl) {
    this.children.push(ch);
    return ch;
  }
  remove() {}
  querySelectorAll() {
    return [];
  }
  querySelector() {
    return null;
  }
}

describe('M4 Killfeed Modifiers, All-16 Calibrated Radars & F1/F2 Vote Protocol', () => {
  beforeEach(() => {
    delete (globalThis as Record<string, unknown>).document;
  });

  it('serves calibrated PNG radar files + overview coords for all 16 maps and lower layers', () => {
    const radarsDir = path.resolve(process.cwd(), 'packages/client/public/maps/radars');
    const coordsPath = path.join(radarsDir, 'overview-coords.json');
    expect(fs.existsSync(coordsPath)).toBe(true);
    const coords = JSON.parse(fs.readFileSync(coordsPath, 'utf8')) as Record<string, { scale: number }>;

    const mapIds = Object.keys(MAP_REGISTRY);
    expect(mapIds.length).toBeGreaterThanOrEqual(16);
    for (const mapId of mapIds) {
      const url = getCs2goMapRadarUrl(mapId, false);
      expect(url).toBe(`/maps/radars/${mapId}.png`);
      expect(fs.existsSync(path.join(radarsDir, `${mapId}.png`))).toBe(true);
      expect(coords[mapId]?.scale).toBeGreaterThan(0);
    }

    for (const lowerMap of ['de_nuke', 'cs2_nuke', 'de_vertigo', 'de_anubis']) {
      const lowerUrl = getCs2goMapRadarUrl(lowerMap, true);
      expect(lowerUrl).toBe(`/maps/radars/${lowerMap}_lower.png`);
      expect(fs.existsSync(path.join(radarsDir, `${lowerMap}_lower.png`))).toBe(true);
    }
  });

  it('renders all CS2 killfeed modifiers including Blind, Airborne, No-Scope, Smoke, Wallbang & +FlashAssist', () => {
    const killfeed = new MiniEl('div');
    (globalThis as Record<string, unknown>).document = {
      getElementById: (id: string) => (id === 'killfeed' ? killfeed : null),
      createElement: (tag: string) => new MiniEl(tag),
      querySelectorAll: () => [],
    };
    const hud = new HUDManager();
    hud.addKillEntry({
      killer: 'Sovereign',
      killerTeam: 'Vanguard',
      flashAssisterName: 'Flanker',
      flashAssisterTeam: 'Vanguard',
      victim: 'Bot_Viper',
      victimTeam: 'Syndicate',
      weaponId: 'sovereign-awp',
      isHeadshot: true,
      isWallbang: true,
      isNoScope: true,
      isAirborne: true,
      isThroughSmoke: true,
      isAttackerFlashed: true,
      isLocalInvolved: true,
    });

    expect(killfeed.children).toHaveLength(1);
    const html = killfeed.children[0].innerHTML;
    expect(html).toContain('Flanker');
    expect(html).toContain('kill-flashed-icon');
    expect(html).toContain('kill-airborne-icon');
    expect(html).toContain('kill-ns-icon');
    expect(html).toContain('kill-smoke-icon');
    expect(html).toContain('kill-wb-icon');
    expect(html).toContain('kill-hs-icon');
  });

  it('validates call_vote/cast_vote packets and resolves VoteSessionManager quorum cleanly', () => {
    expect(validateClientPacket({ type: 'call_vote', issue: 'timeout' })).toEqual({
      type: 'call_vote',
      issue: 'timeout',
    });
    expect(validateClientPacket({ type: 'cast_vote', vote: 'yes' })).toEqual({
      type: 'cast_vote',
      vote: 'yes',
    });
    expect(validateClientPacket({ type: 'call_vote', issue: 'evil' })).toBeNull();

    const mgr = new VoteSessionManager();
    const start = mgr.startVote({
      callerId: 'p1',
      callerName: 'Sovereign',
      team: 'Vanguard',
      issue: 'timeout',
      eligibleVoterIds: ['p1', 'p2', 'p3'],
    });
    expect(start.ok).toBe(true);
    expect(start.state?.yesRequired).toBe(2);
    const second = mgr.castVote('p2', 'yes');
    expect(second.state?.active).toBe(false);
    expect(second.state?.result).toBe('passed');
  });
});
