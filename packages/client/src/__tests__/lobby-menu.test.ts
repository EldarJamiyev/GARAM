import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { DE_DUST2_COLLIDERS, AABBCollider } from '@garam/shared';
import { LobbyUI, LOADOUT_CATEGORY_WEAPON_IDS } from '../ui/LobbyUI.js';
import {
  CS2_COMPETITIVE_RANKS,
  CS2_DANGERZONE_RANKS,
  CS2_FACEIT_LEVELS,
  CS2_PREMIER_TIERS,
  CS2_PROFILE_LEVELS,
  CS2_SERVICE_MEDALS,
  XP_PER_PROFILE_LEVEL,
  applyXpGain,
  buildRankFallbackSvgDataUri,
  claimServiceMedalPrestige,
  computeXpProgress,
  getCompetitiveRankDef,
  getProfileLevelDef,
} from '../ui/CS2RankSystem.js';
import {
  BuyOperatorPreview,
  computeLobbyStageFraming,
  resolvePreviewWeaponId,
} from '../ui/BuyOperatorPreview.js';
import { DUST2_LOBBY_CAMERA } from '../render/SceneManager.js';
import { settingsStore } from '../core/SettingsStore.js';
import { KUTUZA_KNIFE_CATALOG, KUTUZA_OPERATOR_POOLS } from '../render/KutuzaAssetCatalog.js';

interface NodeFsSubset {
  readFileSync(path: string, encoding: 'utf8'): string;
  existsSync(path: string): boolean;
  readdirSync(path: string): string[];
}

function urlToLocalPath(u: URL): string {
  const p = decodeURIComponent(u.pathname);
  return /^\/[A-Za-z]:/.test(p) ? p.slice(1) : p;
}

const NODE_FS_MODULE = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS_MODULE)) as NodeFsSubset;

const REPO_ROOT = urlToLocalPath(new URL('../../../../', import.meta.url));
const CLIENT_ROOT = urlToLocalPath(new URL('../../', import.meta.url));
const INDEX_HTML_PATH = urlToLocalPath(new URL('../../index.html', import.meta.url));

class MockClassList {
  private set = new Set<string>();
  constructor(initial = '') {
    for (const c of initial.split(/\s+/).filter(Boolean)) this.set.add(c);
  }
  add(...names: string[]): void {
    for (const n of names) this.set.add(n);
  }
  remove(...names: string[]): void {
    for (const n of names) this.set.delete(n);
  }
  toggle(name: string, force?: boolean): boolean {
    if (force === undefined) {
      if (this.set.has(name)) {
        this.set.delete(name);
        return false;
      }
      this.set.add(name);
      return true;
    }
    if (force) this.set.add(name);
    else this.set.delete(name);
    return force;
  }
  contains(name: string): boolean {
    return this.set.has(name);
  }
}

class MockEl {
  public id = '';
  public tagName: string;
  public type = '';
  public value = '';
  public src = '';
  public alt = '';
  public textContent = '';
  public dataset: Record<string, string> = {};
  public style: Record<string, string> = {};
  public attrs: Record<string, string> = {};
  public children: MockEl[] = [];
  public classList: MockClassList;
  public onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<(e: Record<string, unknown>) => void>>();

  constructor(tagName = 'div', id = '', className = '', attrs: Record<string, string> = {}) {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.classList = new MockClassList(className);
    this.attrs = { ...attrs };
  }

  set className(val: string) {
    this.classList = new MockClassList(val);
  }

  set innerHTML(val: string) {
    if (val === '') this.children = [];
  }

  append(...nodes: MockEl[]): void {
    this.children.push(...nodes);
  }

  appendChild(node: MockEl): MockEl {
    this.children.push(node);
    return node;
  }

  getAttribute(k: string): string | null {
    return this.attrs[k] ?? null;
  }

  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }

  addEventListener(type: string, cb: (e: Record<string, unknown>) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }

  dispatch(type: string, extra: Record<string, unknown> = {}): void {
    const ev = {
      type,
      target: this,
      stopPropagation: () => {},
      preventDefault: () => {},
      ...extra,
    };
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev);
    }
  }

  click(): void {
    this.dispatch('click');
  }
}

interface MockLobbyEnv {
  byId: Map<string, MockEl>;
  navTabs: MockEl[];
  loadoutCatTabs: MockEl[];
  opFactionTabs: MockEl[];
  profileRankCatTabs: MockEl[];
  factionBtns: MockEl[];
  windowListeners: Map<string, Array<(e: Record<string, unknown>) => void>>;
}

function createMockLobbyEnv(): MockLobbyEnv {
  const byId = new Map<string, MockEl>();
  const reg = (el: MockEl): MockEl => {
    if (el.id) byId.set(el.id, el);
    return el;
  };

  reg(new MockEl('div', 'blocker'));
  reg(new MockEl('div', 'lobby-turntable-stage'));
  reg(new MockEl('section', 'lobby-play-stack'));
  reg(new MockEl('aside', 'lobby-drawer-loadout', 'lobby-drawer'));
  reg(new MockEl('aside', 'lobby-drawer-operators', 'lobby-drawer'));
  reg(new MockEl('aside', 'lobby-drawer-profile', 'lobby-drawer'));
  reg(new MockEl('aside', 'lobby-drawer-settings', 'lobby-drawer'));
  reg(new MockEl('div', 'lobby-loadout-grid'));
  reg(new MockEl('div', 'lobby-operators-grid'));
  reg(new MockEl('div', 'lobby-profile-ranks-grid'));
  reg(new MockEl('div', 'loadout-active-summary'));
  reg(new MockEl('div', 'operators-active-summary'));
  reg(new MockEl('div', 'profile-drawer-summary'));
  reg(new MockEl('span', 'lobby-header-callsign'));
  reg(new MockEl('div', 'lobby-rank-plaque-btn'));
  reg(new MockEl('img', 'lobby-competitive-rank-img'));
  reg(new MockEl('div', 'lobby-profile-emblem-btn'));
  reg(new MockEl('img', 'lobby-profile-level-img'));
  reg(new MockEl('img', 'lobby-service-medal-img'));
  reg(new MockEl('div', 'lobby-profile-trigger-btn'));
  reg(new MockEl('div', 'lobby-rank-title'));
  reg(new MockEl('span', 'lobby-profile-level-label'));
  reg(new MockEl('div', 'lobby-xp-bar-fill'));
  reg(new MockEl('span', 'lobby-xp-bar-text'));
  reg(new MockEl('span', 'lobby-notif-count'));
  reg(new MockEl('button', 'lobby-notif-btn'));
  reg(new MockEl('img', 'profile-drawer-rank-img'));
  reg(new MockEl('span', 'profile-drawer-rank-title'));
  reg(new MockEl('span', 'profile-drawer-rank-sub'));
  reg(new MockEl('img', 'profile-drawer-level-img'));
  reg(new MockEl('span', 'profile-drawer-level-title'));
  reg(new MockEl('span', 'profile-drawer-xp-sub'));
  reg(new MockEl('button', 'btn-xp-add-500'));
  reg(new MockEl('button', 'btn-xp-add-2500'));
  reg(new MockEl('button', 'btn-level-prev'));
  reg(new MockEl('button', 'btn-level-next'));
  reg(new MockEl('button', 'btn-level-max'));
  reg(new MockEl('button', 'btn-claim-service-medal'));
  reg(new MockEl('button', 'btn-rank-prev'));
  reg(new MockEl('button', 'btn-rank-next'));
  reg(new MockEl('button', 'btn-rank-style-toggle'));
  reg(new MockEl('button', 'open-profile-ranks-btn'));
  reg(new MockEl('button', 'settings-xp-boost-btn'));
  reg(new MockEl('button', 'settings-level-up-btn'));
  reg(new MockEl('button', 'settings-rank-up-btn'));
  reg(new MockEl('button', 'top-settings-btn'));
  reg(new MockEl('button', 'top-sandbox-btn'));
  reg(new MockEl('button', 'topbar-controls-btn'));
  reg(new MockEl('button', 'open-controls-btn'));
  reg(new MockEl('button', 'close-controls-btn'));
  const controlsModal = reg(new MockEl('div', 'controls-modal'));
  controlsModal.style.display = 'none';
  reg(new MockEl('button', 'open-customizer-btn'));
  reg(new MockEl('button', 'spawn-btn'));
  reg(new MockEl('div', 'multiplayer-config-panel'));
  reg(new MockEl('input', 'player-callsign-input'));
  reg(new MockEl('input', 'settings-callsign-input'));
  reg(new MockEl('input', 'server-url-input'));
  reg(new MockEl('button', 'btn-righthand'));
  reg(new MockEl('span', 'asset-progress-label'));
  reg(new MockEl('span', 'asset-progress-pct'));
  reg(new MockEl('div', 'asset-progress-fill'));

  const navTabs = ['play', 'loadout', 'operators', 'settings'].map(
    (tab) => new MockEl('button', '', 'lobby-nav-tab', { 'data-tab': tab })
  );
  const loadoutCatTabs = ['rifles', 'smgs', 'heavy', 'pistols', 'knives', 'utility'].map(
    (cat) => new MockEl('button', '', 'lobby-cat-btn', { 'data-loadout-cat': cat })
  );
  const opFactionTabs = ['Vanguard', 'Syndicate'].map(
    (f) => new MockEl('button', '', 'lobby-cat-btn', { 'data-op-faction': f })
  );
  const profileRankCatTabs = [
    'competitive',
    'levels',
    'medals',
    'premier',
    'wingman',
    'collectibles',
  ].map((cat) => new MockEl('button', '', 'lobby-cat-btn', { 'data-rank-cat': cat }));
  const factionBtns = ['Vanguard', 'Syndicate'].map(
    (f) => new MockEl('button', '', 'lobby-btn', { 'data-faction': f })
  );
  const returnPlayBtns = [new MockEl('button', '', 'lobby-drawer-back', { 'data-return-play': 'true' })];

  const windowListeners = new Map<string, Array<(e: Record<string, unknown>) => void>>();

  (globalThis as unknown as { document: unknown }).document = {
    getElementById: (id: string) => byId.get(id) ?? null,
    createElement: (tag: string) => new MockEl(tag),
    querySelectorAll: (sel: string) => {
      if (sel === '#lobby-nav-tabs .lobby-nav-tab') return navTabs;
      if (sel === '#loadout-category-tabs .lobby-cat-btn') return loadoutCatTabs;
      if (sel === '#operators-faction-tabs .lobby-cat-btn') return opFactionTabs;
      if (sel === '#profile-rank-category-tabs .lobby-cat-btn') return profileRankCatTabs;
      if (sel === '#faction-selector .lobby-btn') return factionBtns;
      if (sel === '[data-return-play="true"]') return returnPlayBtns;
      return [];
    },
    body: new MockEl('body'),
  };

  (globalThis as unknown as { window: unknown }).window = {
    innerWidth: 1920,
    innerHeight: 1080,
    location: { protocol: 'http:', hostname: 'localhost' },
    addEventListener: (type: string, cb: (e: Record<string, unknown>) => void) => {
      const arr = windowListeners.get(type) ?? [];
      arr.push(cb);
      windowListeners.set(type, arr);
    },
  };

  return {
    byId,
    navTabs,
    loadoutCatTabs,
    opFactionTabs,
    profileRankCatTabs,
    factionBtns,
    windowListeners,
  };
}

describe('GARAM Main Menu / Brand Identity Redesign', () => {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;

  beforeEach(() => {
    settingsStore.update('faction', 'Vanguard');
    settingsStore.update('preferredKnifeId', 'karambit');
    settingsStore.update('preferredAgentVanguard', 'ct_sas_ctm_sas');
    settingsStore.update('preferredAgentSyndicate', 't_phoenix_tm_phoenix');
    settingsStore.update('preferredOperatorId', 'ct_sas_ctm_sas');
    settingsStore.update('callsign', 'SOVEREIGN-1');
    settingsStore.update('gameMode', 'offline');
    settingsStore.update('profileLevel', 13);
    settingsStore.update('profileXp', 2250);
    settingsStore.update('competitiveRank', 13);
    settingsStore.update('competitiveIconStyle', 'svg');
    settingsStore.update('serviceMedalYear', 2026);
    settingsStore.update('serviceMedalTier', 1);
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = origDoc;
    (globalThis as unknown as { window: unknown }).window = origWin;
  });

  it('organizes brand reference assets cleanly and ships vector garam-mark.svg with zero checkerboard leakage', () => {
    expect(fsMod.existsSync(`${REPO_ROOT}docs/assets/brand/menu-concept.jpg`)).toBe(true);
    expect(fsMod.existsSync(`${REPO_ROOT}docs/assets/brand/garam-logo-hero.jpg`)).toBe(true);
    expect(fsMod.existsSync(`${REPO_ROOT}docs/assets/brand/garam-logo-reference.jpg`)).toBe(true);
    expect(fsMod.existsSync(`${CLIENT_ROOT}public/brand/garam-logo-hero.jpg`)).toBe(true);
    expect(fsMod.existsSync(`${CLIENT_ROOT}public/brand/garam-mark.svg`)).toBe(true);

    const rootFiles = fsMod.readdirSync(REPO_ROOT);
    expect(rootFiles.some((f: string) => f.includes('Main Menu UI Concept'))).toBe(false);
    expect(rootFiles.some((f: string) => f.includes('checkerboard'))).toBe(false);
    expect(rootFiles.some((f: string) => f.includes('standalone logo of GARAM'))).toBe(false);

    const html = fsMod.readFileSync(INDEX_HTML_PATH, 'utf8');
    expect(html).toContain('href="/brand/garam-mark.svg"');
    expect(html).not.toContain('garam-logo-reference.jpg');
    expect(html).not.toContain('checkerboard');
  });

  it('preserves all required DOM contracts and IDs in index.html for GameEventWire, PerfMonitor, and SettingsStore', () => {
    const html = fsMod.readFileSync(INDEX_HTML_PATH, 'utf8');
    const requiredIds = [
      'blocker',
      'spawn-btn',
      'software-webgl-banner',
      'map-selector',
      'mode-selector',
      'faction-selector',
      'diff-selector',
      'quality-selector',
      'fps-selector',
      'btn-righthand',
      'vol-slider',
      'sens-slider',
      'scoped-sens-slider',
      'fov-slider',
      'server-url-input',
      'player-callsign-input',
      'multiplayer-config-panel',
      'open-customizer-btn',
      'open-controls-btn',
      'close-controls-btn',
      'controls-modal',
      'asset-progress-label',
      'asset-progress-pct',
      'asset-progress-fill',
    ];
    for (const id of requiredIds) {
      expect(html, `Missing required DOM element #${id}`).toContain(`id="${id}"`);
    }
  });

  it('switches cleanly between PLAY, LOADOUT, OPERATORS, SETTINGS tabs and returns to PLAY on ESC', () => {
    const env = createMockLobbyEnv();
    const lobby = new LobbyUI({
      onDeploy: vi.fn(),
      onCustomizer: vi.fn(),
      onSensitivityChanged: vi.fn(),
      onFovChanged: vi.fn(),
      onVolumeChanged: vi.fn(),
      onDifficultyChanged: vi.fn(),
      onUiClick: vi.fn(),
    });

    expect(lobby.getActiveTab()).toBe('play');
    expect(env.byId.get('lobby-play-stack')?.classList.contains('is-hidden')).toBe(false);

    // Click LOADOUT tab
    env.navTabs[1].click();
    expect(lobby.getActiveTab()).toBe('loadout');
    expect(env.byId.get('lobby-play-stack')?.classList.contains('is-hidden')).toBe(true);
    expect(env.byId.get('lobby-drawer-loadout')?.classList.contains('is-open')).toBe(true);

    // Gear icon opens SETTINGS directly
    env.byId.get('top-settings-btn')!.click();
    expect(lobby.getActiveTab()).toBe('settings');
    expect(env.byId.get('lobby-drawer-settings')?.classList.contains('is-open')).toBe(true);

    // ESC returns smoothly to PLAY
    for (const cb of env.windowListeners.get('keydown') ?? []) {
      cb({ key: 'Escape', preventDefault: () => {} });
    }
    expect(lobby.getActiveTab()).toBe('play');
    expect(env.byId.get('lobby-play-stack')?.classList.contains('is-hidden')).toBe(false);
  });

  it('browses all 34 Kutuza firearms and 22 CS2 knives in LOADOUT with live 3D preview and 1-click knife equip', () => {
    const firearmTotal =
      LOADOUT_CATEGORY_WEAPON_IDS.rifles.length +
      LOADOUT_CATEGORY_WEAPON_IDS.smgs.length +
      LOADOUT_CATEGORY_WEAPON_IDS.heavy.length +
      LOADOUT_CATEGORY_WEAPON_IDS.pistols.length;
    expect(firearmTotal).toBe(34);

    const env = createMockLobbyEnv();
    const onPreviewWeapon = vi.fn();
    const onKnifeEquipped = vi.fn();
    new LobbyUI({
      onDeploy: vi.fn(),
      onCustomizer: vi.fn(),
      onSensitivityChanged: vi.fn(),
      onFovChanged: vi.fn(),
      onVolumeChanged: vi.fn(),
      onDifficultyChanged: vi.fn(),
      onPreviewWeapon,
      onKnifeEquipped,
    });

    env.navTabs[1].click(); // LOADOUT
    const grid = env.byId.get('lobby-loadout-grid')!;
    expect(grid.children.length).toBe(11);

    const awpCard = grid.children.find((c) => c.dataset.weaponId === 'sovereign-awp')!;
    awpCard.click();
    expect(onPreviewWeapon).toHaveBeenCalledWith('sovereign-awp');

    // Switch to KNIVES (22) and equip Butterfly Knife
    env.loadoutCatTabs[4].click();
    expect(grid.children.length).toBe(KUTUZA_KNIFE_CATALOG.length);
    expect(KUTUZA_KNIFE_CATALOG.length).toBe(22);

    const butterflyCard = grid.children.find((c) => c.dataset.knifeId === 'butterfly')!;
    const equipBtn = butterflyCard.children[1];
    equipBtn.click();
    expect(settingsStore.settings.preferredKnifeId).toBe('butterfly');
    expect(onKnifeEquipped).toHaveBeenCalledWith('butterfly');
  });

  it('lists all 85 Kutuza operators (36 Vanguard CT + 49 Syndicate T) and persists preferredOperatorId', () => {
    const env = createMockLobbyEnv();
    const onOperatorChanged = vi.fn();
    const onFactionChanged = vi.fn();
    new LobbyUI({
      onDeploy: vi.fn(),
      onCustomizer: vi.fn(),
      onSensitivityChanged: vi.fn(),
      onFovChanged: vi.fn(),
      onVolumeChanged: vi.fn(),
      onDifficultyChanged: vi.fn(),
      onOperatorChanged,
      onFactionChanged,
    });

    env.navTabs[2].click(); // OPERATORS
    const grid = env.byId.get('lobby-operators-grid')!;
    expect(grid.children.length).toBe(36);
    expect(KUTUZA_OPERATOR_POOLS.Vanguard.length).toBe(36);

    env.opFactionTabs[1].click(); // SYNDICATE T — 49
    expect(grid.children.length).toBe(49);
    expect(KUTUZA_OPERATOR_POOLS.Syndicate.length).toBe(49);

    const targetSyndicateId = KUTUZA_OPERATOR_POOLS.Syndicate[5];
    const opCard = grid.children.find((c) => c.dataset.operatorId === targetSyndicateId)!;
    opCard.click();

    expect(settingsStore.settings.preferredOperatorId).toBe(targetSyndicateId);
    expect(settingsStore.settings.preferredAgentSyndicate).toBe(targetSyndicateId);
    expect(settingsStore.settings.faction).toBe('Syndicate');
    expect(onFactionChanged).toHaveBeenCalledWith('Syndicate');
    expect(onOperatorChanged).toHaveBeenCalledWith('Syndicate', targetSyndicateId);
  });

  it('rotates 3D operator smoothly via turntable drag and resolves weapons/knives in lobby preview mode', () => {
    const env = createMockLobbyEnv();
    const onRotateOperator = vi.fn();
    new LobbyUI({
      onDeploy: vi.fn(),
      onCustomizer: vi.fn(),
      onSensitivityChanged: vi.fn(),
      onFovChanged: vi.fn(),
      onVolumeChanged: vi.fn(),
      onDifficultyChanged: vi.fn(),
      onRotateOperator,
    });

    const stage = env.byId.get('lobby-turntable-stage')!;
    stage.dispatch('pointerdown', { button: 0, clientX: 500, pointerId: 1 });
    stage.dispatch('pointermove', { button: 0, clientX: 560, pointerId: 1 });
    stage.dispatch('pointerup', { button: 0, clientX: 560, pointerId: 1 });
    expect(onRotateOperator).toHaveBeenCalledWith(60);

    expect(resolvePreviewWeaponId('Vanguard', null, 'lobby')).toBe('m4a4');
    expect(resolvePreviewWeaponId('Syndicate', null, 'lobby')).toBe('garam-47');
    expect(resolvePreviewWeaponId('Vanguard', 'butterfly', 'lobby')).toBe('butterfly');
    expect(resolvePreviewWeaponId('Vanguard', 'smoke-grenade', 'lobby')).toBe('smoke-grenade');
    expect(resolvePreviewWeaponId('Syndicate', 'smoke-grenade', 'buy')).toBe('glock-18');

    const preview = new BuyOperatorPreview(null);
    preview.setMode('lobby');
    preview.addTurntableDelta(100);
    expect(preview.getLobbyWeaponId()).toBeNull();
    preview.setLobbyWeapon('butterfly');
    expect(preview.getLobbyWeaponId()).toBe('butterfly');
    preview.dispose();
  });

  it('positions DUST2_LOBBY_CAMERA outside all DE_DUST2_COLLIDERS with unobstructed center vista and solid floor', () => {
    const origin = new THREE.Vector3(
      DUST2_LOBBY_CAMERA.position.x,
      DUST2_LOBBY_CAMERA.position.y,
      DUST2_LOBBY_CAMERA.position.z
    );

    const pointInside = (p: THREE.Vector3, c: AABBCollider) =>
      p.x >= c.minX && p.x <= c.maxX && p.y >= c.minY && p.y <= c.maxY && p.z >= c.minZ && p.z <= c.maxZ;

    for (const c of DE_DUST2_COLLIDERS) {
      expect(pointInside(origin, c)).toBe(false);
    }

    const rayHitDistance = (dir: THREE.Vector3): number => {
      let minT = Infinity;
      for (const c of DE_DUST2_COLLIDERS) {
        let tmin = -Infinity;
        let tmax = Infinity;
        const axes: Array<[number, number, number, number]> = [
          [origin.x, dir.x, c.minX, c.maxX],
          [origin.y, dir.y, c.minY, c.maxY],
          [origin.z, dir.z, c.minZ, c.maxZ],
        ];
        let hit = true;
        for (const [o, d, mn, mx] of axes) {
          if (Math.abs(d) < 1e-8) {
            if (o < mn || o > mx) {
              hit = false;
              break;
            }
          } else {
            let t1 = (mn - o) / d;
            let t2 = (mx - o) / d;
            if (t1 > t2) [t1, t2] = [t2, t1];
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) {
              hit = false;
              break;
            }
          }
        }
        if (hit && tmax > 0) {
          const t = tmin > 0 ? tmin : tmax;
          if (t < minT) minT = t;
        }
      }
      return minT;
    };

    const cam = new THREE.PerspectiveCamera(DUST2_LOBBY_CAMERA.fov, 16 / 9, 0.05, 600);
    cam.position.copy(origin);
    cam.lookAt(DUST2_LOBBY_CAMERA.target.x, DUST2_LOBBY_CAMERA.target.y, DUST2_LOBBY_CAMERA.target.z);
    cam.updateMatrixWorld(true);

    const centerDir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    expect(rayHitDistance(centerDir)).toBeGreaterThan(25);

    const lowGroundRay = new THREE.Vector3(
      DUST2_LOBBY_CAMERA.target.x - origin.x,
      -8.5,
      DUST2_LOBBY_CAMERA.target.z - origin.z
    ).normalize();
    const groundDist = rayHitDistance(lowGroundRay);
    expect(groundDist).toBeGreaterThan(3);
    expect(groundDist).toBeLessThan(20);
  });

  it('frames the grounded lobby operator cleanly below top bars at 65.5% X across desktop aspects', () => {
    for (const aspect of [16 / 9, 16 / 10, 4 / 3]) {
      const framing = computeLobbyStageFraming(aspect);
      expect(framing.topNdc).toBeLessThanOrEqual(0.72);
      expect(framing.topNdc).toBeGreaterThan(0.55);
      expect(framing.bottomNdc).toBeLessThanOrEqual(-0.82);
      expect(framing.bottomNdc).toBeGreaterThan(-0.98);

      const cam = new THREE.PerspectiveCamera(framing.fov, aspect, 0.1, 20);
      cam.position.set(framing.cameraPos.x, framing.cameraPos.y, framing.cameraPos.z);
      cam.lookAt(framing.cameraTarget.x, framing.cameraTarget.y, framing.cameraTarget.z);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();

      const projectedCenter = new THREE.Vector3(framing.rightX, 0.91, 0).project(cam);
      expect(projectedCenter.x).toBeCloseTo(0.31, 2);
    }
  });

  it('implements exact CS2 Profile XP Levels 1-40 (Recruit to Global General) and Competitive Skill Groups 1-18 with verified csgo-rank-icons-main assets', () => {
    expect(CS2_PROFILE_LEVELS.length).toBe(40);
    expect(CS2_PROFILE_LEVELS[0].level).toBe(1);
    expect(CS2_PROFILE_LEVELS[0].title).toBe('Recruit');
    expect(CS2_PROFILE_LEVELS[39].level).toBe(40);
    expect(CS2_PROFILE_LEVELS[39].title).toBe('Global General');
    expect(CS2_PROFILE_LEVELS[39].serviceMedalReady).toBe(true);

    for (const lvl of CS2_PROFILE_LEVELS) {
      const publicPath = `${CLIENT_ROOT}public/csgo-rank-icons/csgo-rank-icons-main/main/${lvl.iconPath}`;
      expect(fsMod.existsSync(publicPath), `Missing Profile Rank icon ${publicPath}`).toBe(true);
    }

    const expectedCompetitiveTitles: ReadonlyArray<[number, string]> = [
      [1, 'Silver I'],
      [2, 'Silver II'],
      [3, 'Silver III'],
      [4, 'Silver IV'],
      [5, 'Silver Elite'],
      [6, 'Silver Elite Master'],
      [7, 'Gold Nova I'],
      [8, 'Gold Nova II'],
      [9, 'Gold Nova III'],
      [10, 'Gold Nova Master'],
      [11, 'Master Guardian I'],
      [12, 'Master Guardian II'],
      [13, 'Master Guardian Elite'],
      [14, 'Distinguished Master Guardian'],
      [15, 'Legendary Eagle'],
      [16, 'Legendary Eagle Master'],
      [17, 'Supreme Master First Class'],
      [18, 'The Global Elite'],
    ];

    for (const [id, title] of expectedCompetitiveTitles) {
      const def = getCompetitiveRankDef(id);
      expect(def.id).toBe(id);
      expect(def.title).toBe(title);
      const svgDiskPath = `${CLIENT_ROOT}public/csgo-rank-icons/csgo-rank-icons-main/main/${def.svgPath}`;
      const cs2PngDiskPath = `${CLIENT_ROOT}public/csgo-rank-icons/csgo-rank-icons-main/main/${def.cs2NewPngPath}`;
      const wingmanDiskPath = `${CLIENT_ROOT}public/csgo-rank-icons/csgo-rank-icons-main/main/${def.wingmanSvgPath}`;
      expect(fsMod.existsSync(svgDiskPath), `Missing Competitive SVG ${svgDiskPath}`).toBe(true);
      expect(fsMod.existsSync(cs2PngDiskPath), `Missing CS2 Competitive PNG ${cs2PngDiskPath}`).toBe(true);
      expect(fsMod.existsSync(wingmanDiskPath), `Missing Wingman SVG ${wingmanDiskPath}`).toBe(true);
    }

    expect(CS2_DANGERZONE_RANKS.length).toBe(17);
    expect(CS2_FACEIT_LEVELS.length).toBe(11);
    expect(CS2_PREMIER_TIERS.length).toBe(8);
    expect(CS2_SERVICE_MEDALS.length).toBe(70);
    expect(buildRankFallbackSvgDataUri('MGE')).toContain('data:image/svg+xml;utf8,');
  });

  it('progresses XP across Levels 1-40, claims Service Medal prestige at Level 40, and updates LobbyUI & SettingsStore', () => {
    const step1 = applyXpGain(1, 0, 5500);
    expect(step1.level).toBe(2);
    expect(step1.xp).toBe(500);
    expect(step1.leveledUp).toBe(true);
    expect(getProfileLevelDef(step1.level).title).toBe('Private');

    const atMax = applyXpGain(39, 4000, 7500);
    expect(atMax.level).toBe(40);
    expect(atMax.xp).toBe(XP_PER_PROFILE_LEVEL);
    expect(atMax.serviceMedalReady).toBe(true);
    expect(computeXpProgress(40, XP_PER_PROFILE_LEVEL).progressPct).toBe(100);

    const prestige = claimServiceMedalPrestige(40, 2026, 1);
    expect(prestige.claimed).toBe(true);
    expect(prestige.newLevel).toBe(1);
    expect(prestige.newXp).toBe(0);
    expect(prestige.newMedalTier).toBe(2);

    const env = createMockLobbyEnv();
    const lobby = new LobbyUI({
      onDeploy: vi.fn(),
      onCustomizer: vi.fn(),
      onSensitivityChanged: vi.fn(),
      onFovChanged: vi.fn(),
      onVolumeChanged: vi.fn(),
      onDifficultyChanged: vi.fn(),
      onUiClick: vi.fn(),
    });

    expect(env.byId.get('lobby-rank-title')?.textContent).toBe('MASTER GUARDIAN ELITE');
    expect(env.byId.get('lobby-profile-level-label')?.textContent).toBe('LVL 13 · MASTER SERGEANT');
    expect(env.byId.get('lobby-xp-bar-fill')?.style.width).toBe('45%');

    // Open Profile & Ranks drawer by clicking the top-right rank plaque
    env.byId.get('lobby-rank-plaque-btn')!.click();
    expect(lobby.getActiveTab()).toBe('profile');
    expect(env.byId.get('lobby-drawer-profile')?.classList.contains('is-open')).toBe(true);
    expect(env.byId.get('lobby-profile-ranks-grid')?.children.length).toBe(20);

    // Switch to The Global Elite (18)
    lobby.setCompetitiveRank(18);
    expect(settingsStore.settings.competitiveRank).toBe(18);
    expect(env.byId.get('lobby-rank-title')?.textContent).toBe('THE GLOBAL ELITE');
    expect(env.byId.get('lobby-competitive-rank-img')?.src).toContain('/matchmaking/18.svg');

    // Toggle to CS2 Remastered Skill Group PNG style
    env.byId.get('btn-rank-style-toggle')!.click();
    expect(settingsStore.settings.competitiveIconStyle).toBe('cs2-new');
    expect(env.byId.get('lobby-competitive-rank-img')?.src).toContain('skillgroup18-new.png');

    // Jump to Level 40 Global General and claim Service Medal prestige
    env.byId.get('btn-level-max')!.click();
    expect(settingsStore.settings.profileLevel).toBe(40);
    expect(env.byId.get('lobby-profile-level-label')?.textContent).toBe('LVL 40 · GLOBAL GENERAL');
    expect(env.byId.get('lobby-xp-bar-text')?.textContent).toBe('LVL 40 · MEDAL READY');

    env.byId.get('btn-claim-service-medal')!.click();
    expect(settingsStore.settings.profileLevel).toBe(1);
    expect(settingsStore.settings.serviceMedalTier).toBe(2);
    expect(env.byId.get('lobby-profile-level-label')?.textContent).toBe('LVL 1 · RECRUIT');
  });
});
