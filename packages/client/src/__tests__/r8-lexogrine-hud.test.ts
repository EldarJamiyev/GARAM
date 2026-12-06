import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildValveGsiPayload } from '@garam/shared';
import {
  toLexogrineCsgoGame,
  normalizeLexogrineWeaponName,
  type ValveGsiWithCountdowns,
} from '../ui/GsiToLexogrineAdapter.js';
import { BroadcastHudOverlay } from '../ui/BroadcastHudOverlay.js';
import { v4 as uuidv4 } from 'uuid';
import { io } from 'socket.io-client';
import OfflinePeer from 'simple-peer';

interface MockElement {
  id: string;
  innerHTML: string;
  style: Record<string, string>;
  children: MockElement[];
  parentElement: MockElement | null;
  appendChild: (child: MockElement) => MockElement;
  remove: () => void;
}

function createMockDom() {
  const byId = new Map<string, MockElement>();
  const makeEl = (): MockElement => {
    const el: MockElement = {
      id: '',
      innerHTML: '',
      style: {},
      children: [],
      parentElement: null,
      appendChild(child: MockElement) {
        child.parentElement = el;
        el.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      remove() {
        if (el.id) byId.delete(el.id);
        if (el.parentElement) {
          el.parentElement.children = el.parentElement.children.filter((c) => c !== el);
          el.parentElement = null;
        }
      },
    };
    return el;
  };

  const body = makeEl();
  const uiOverlay = makeEl();
  uiOverlay.id = 'ui-overlay';
  body.appendChild(uiOverlay);

  const mockDocument = {
    body,
    createElement: () => makeEl(),
    getElementById: (id: string) => byId.get(id) ?? null,
  };

  return { mockDocument, uiOverlay, byId };
}

function createSamplePayload(): ValveGsiWithCountdowns {
  const base = buildValveGsiPayload({
    mapId: 'de_dust2',
    mode: 'competitive',
    roundNumber: 7,
    matchPhase: 'ROUND_LIVE',
    ctScore: 4,
    tScore: 3,
    ctLossStreak: 1,
    tLossStreak: 2,
    bombState: 'planted',
    bombCountdown: 34.5,
    bombPosition: { x: 12.5, y: 1.0, z: -8.25 },
    localPlayerId: 'ct_1',
    players: [
      {
        id: 'ct_1',
        name: 'VanguardOne',
        team: 'Vanguard',
        observerSlot: 1,
        health: 88,
        armor: 100,
        hasHelmet: true,
        hasDefuseKit: true,
        cash: 4200,
        roundKills: 2,
        roundHeadshots: 1,
        kills: 14,
        assists: 3,
        deaths: 5,
        mvps: 2,
        score: 31,
        activeWeaponId: 'm4a1s',
        weapons: [
          { name: 'm4a1s', type: 'Rifle', state: 'active', ammoClip: 18, ammoReserve: 40 },
          { name: 'usps', type: 'Pistol', state: 'holstered', ammoClip: 12, ammoReserve: 24 },
          { name: 'he', type: 'Grenade', state: 'holstered', ammoReserve: 1 },
        ],
        equipValue: 4100,
      },
      {
        id: 't_1',
        name: 'SyndicateAce',
        team: 'Syndicate',
        observerSlot: 6,
        health: 100,
        armor: 100,
        hasHelmet: true,
        hasDefuseKit: false,
        cash: 1950,
        roundKills: 1,
        roundHeadshots: 1,
        kills: 11,
        assists: 1,
        deaths: 6,
        mvps: 1,
        score: 23,
        activeWeaponId: 'garam47',
        weapons: [
          { name: 'garam47', type: 'Rifle', state: 'active', ammoClip: 25, ammoReserve: 60 },
        ],
        equipValue: 3700,
      },
    ],
  });

  return {
    ...base,
    phase_countdowns: {
      phase: 'bomb',
      phase_ends_in: '34.5',
    },
  };
}

describe('R8 Lexogrine cs2-react-hud integration & GsiToLexogrineAdapter', () => {
  const originalDocument = (globalThis as { document?: unknown }).document;

  beforeEach(() => {
    const { mockDocument } = createMockDom();
    (globalThis as { document?: unknown }).document = mockDocument;
  });

  afterEach(() => {
    (globalThis as { document?: unknown }).document = originalDocument;
  });

  it('normalizes GARAM weapon IDs to CS2 Lexogrine SVG weapon keys', () => {
    expect(normalizeLexogrineWeaponName('garam47')).toBe('weapon_ak47');
    expect(normalizeLexogrineWeaponName('m4a1s')).toBe('weapon_m4a1_silencer');
    expect(normalizeLexogrineWeaponName('usps')).toBe('weapon_usp_silencer');
    expect(normalizeLexogrineWeaponName('glock18')).toBe('weapon_glock');
    expect(normalizeLexogrineWeaponName('karambit')).toBe('weapon_knife_karambit');
  });

  it('maps ValveGsiPayload into a complete csgogsi CSGO game object', () => {
    const gsi = createSamplePayload();
    const game = toLexogrineCsgoGame(gsi);

    expect(game.provider.name).toBe('Counter-Strike: Global Offensive');
    expect(game.provider.appid).toBe(730);

    expect(game.map.name).toBe('de_dust2');
    expect(game.map.round).toBe(7);
    expect(game.map.team_ct.side).toBe('CT');
    expect(game.map.team_ct.orientation).toBe('left');
    expect(game.map.team_ct.score).toBe(4);
    expect(game.map.team_ct.consecutive_round_losses).toBe(1);
    expect(game.map.team_t.side).toBe('T');
    expect(game.map.team_t.orientation).toBe('right');
    expect(game.map.team_t.score).toBe(3);

    expect(game.players).toHaveLength(2);
    const ct = game.players.find((p) => p.steamid === 'ct_1');
    const t = game.players.find((p) => p.steamid === 't_1');
    expect(ct?.team.side).toBe('CT');
    expect(ct?.state.defusekit).toBe(true);
    expect(ct?.weapons[0]?.name).toBe('weapon_m4a1_silencer');
    expect(ct?.weapons[0]?.ammo_clip).toBe(18);
    expect(t?.team.side).toBe('T');
    expect(t?.weapons[0]?.name).toBe('weapon_ak47');

    expect(game.player?.steamid).toBe('ct_1');
    expect(game.observer.spectarget).toBe('ct_1');

    expect(game.bomb?.state).toBe('planted');
    expect(game.bomb?.countdown).toBeCloseTo(34.5, 2);
    expect(game.bomb?.position).toEqual([12.5, 1, -8.25]);

    expect(game.round?.phase).toBe('live');
    expect(game.round?.bomb).toBe('planted');
    expect(game.phase_countdowns.phase).toBe('bomb');
    expect(game.phase_countdowns.phase_ends_in).toBeCloseTo(34.5, 2);
  });

  it('provides safe offline shims for uuid, socket.io-client, and simple-peer', () => {
    const id = uuidv4();
    expect(id).toMatch(/^[0-9a-f-]{36}$/i);

    const sock = io('http://localhost:1349');
    expect(sock.connected).toBe(false);
    const handler = () => undefined;
    expect(() => {
      sock.on('update', handler).emit('started').off('update', handler).disconnect();
    }).not.toThrow();

    const peer = new OfflinePeer({ initiator: false });
    expect(() => {
      peer.on('signal', handler);
      peer.signal({ type: 'offer' });
      peer.destroy();
    }).not.toThrow();
  });

  it('renders BroadcastHudOverlay synchronously at top: 98px and supports destroy cleanup', () => {
    const gsi = createSamplePayload();
    const overlay = new BroadcastHudOverlay();

    overlay.toggle(true);
    overlay.updateFromGsi(gsi);

    const rootEl = (globalThis as { document: { getElementById: (id: string) => MockElement | null } }).document.getElementById('cs2-broadcast-hud');
    expect(rootEl).not.toBeNull();
    expect(rootEl?.style.display).toBe('flex');
    expect(rootEl?.innerHTML).toContain('top:98px');
    expect(rootEl?.innerHTML).toContain(`CT EQUIP $${(4100).toLocaleString()}`);
    expect(rootEl?.innerHTML).toContain(`T EQUIP $${(3700).toLocaleString()}`);
    expect(rootEl?.innerHTML).toContain('LOSS BONUS $1900');
    expect(rootEl?.innerHTML).toContain('LOSS BONUS $2400');

    expect(typeof overlay.mountLexogrineHud).toBe('function');
    overlay.destroy();
    expect(overlay.isVisible).toBe(false);
    expect(
      (globalThis as { document: { getElementById: (id: string) => MockElement | null } }).document.getElementById('cs2-broadcast-hud')
    ).toBeNull();
  });

  it('keeps LexogrineHudRoot, third_party Layout.tsx, and ByMykel normalized catalog intact', () => {
    const clientRoot = path.resolve(__dirname, '../..');
    const repoRoot = path.resolve(clientRoot, '../..');

    expect(fs.existsSync(path.join(clientRoot, 'src/ui/LexogrineHudRoot.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(repoRoot, 'third_party/cs2-react-hud/src/HUD/Layout/Layout.tsx'))).toBe(true);

    const bymykelPath = path.join(clientRoot, 'public/skins/bymykel-normalized.json');
    expect(fs.existsSync(bymykelPath)).toBe(true);
    const parsed = JSON.parse(fs.readFileSync(bymykelPath, 'utf8')) as {
      source?: string;
      localSkinsCount?: number;
      featuredStickers?: unknown[];
    };
    expect(parsed.source).toBe('ByMykel/CSGO-API');
    expect(parsed.localSkinsCount).toBeGreaterThan(1000);
    expect(Array.isArray(parsed.featuredStickers)).toBe(true);
    expect(parsed.featuredStickers!.length).toBeGreaterThan(0);
  });

  it('lazy-loads LexogrineHudRoot and third_party Layout.tsx through Vite/Vitest aliases', async () => {
    const origWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      location: { search: '', href: 'http://localhost:3000/' },
      parent: {},
    };
    try {
      const mod = await import('../ui/LexogrineHudRoot.js');
      expect(typeof mod.mountLexogrineHud).toBe('function');
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });
});
