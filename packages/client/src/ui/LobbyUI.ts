import { WEAPONS, WeaponDef } from '@garam/shared';
import {
  settingsStore,
  BotDifficulty,
  PlayerFaction,
  GameMode,
  ActiveMapId,
  GraphicsQuality,
  FpsLimit,
} from '../core/SettingsStore.js';
import { AssetManager } from '../render/AssetManager.js';
import { setupHeaderParticles } from './LobbyParticleOverlay.js';
import { fetchPublicLobbies, mapDisplayLabel, normalizeServerUrl } from './ServerBrowser.js';
import {
  KUTUZA_KNIFE_CATALOG,
  KUTUZA_OPERATOR_POOLS,
  formatKutuzaOperatorLabel,
} from '../render/KutuzaAssetCatalog.js';
import {
  CS2GO_FIREARM_SLUGS,
  loadCs2goGloveCatalog,
  loadCs2goMusicKitCatalog,
  loadCs2goSkinCatalog,
  resolveCs2goUrl,
  type Cs2goGloveEntry,
  type Cs2goMusicKitEntry,
  type Cs2goSkinCatalog,
} from '../render/CS2GoAssetCatalog.js';
import type { KitMusicPlayer, MusicCueName, MusicPlayerState } from '../audio/KitMusicPlayer.js';

export type LobbyTab = 'play' | 'loadout' | 'operators' | 'musickits' | 'settings';
export type LoadoutCategory =
  | 'rifles'
  | 'smgs'
  | 'heavy'
  | 'pistols'
  | 'knives'
  | 'gloves'
  | 'skins'
  | 'musickits'
  | 'utility';

const CUE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  mvp: 'MVP ANTHEM',
  'mvp-preview': 'MVP ANTHEM',
  menu: 'MAIN MENU',
  start: 'ROUND START',
  action: 'ACTION',
  bomb: 'BOMB PLANTED',
  countdown: '10S COUNTDOWN',
  win: 'ROUND WIN',
  deathcam: 'DEATHCAM',
};

const STUDIO_CUE_CYCLE: readonly MusicCueName[] = [
  'mvp',
  'menu',
  'start',
  'action',
  'bomb',
  'countdown',
  'win',
  'deathcam',
];

export const LOADOUT_CATEGORY_WEAPON_IDS: Record<
  Exclude<LoadoutCategory, 'knives' | 'gloves' | 'skins' | 'musickits'>,
  readonly string[]
> = {
  rifles: [
    'garam-47',
    'vanguard-m4',
    'm4a4',
    'clarion-famas',
    'defender-galil',
    'aug',
    'sg553',
    'schmidt-scout',
    'sovereign-awp',
    'scar20',
    'g3sg1',
  ],
  smgs: ['mp9', 'mp5-navy', 'p90', 'mac10', 'mp7', 'ump45', 'pp-bizon'],
  heavy: ['leone-m3', 'xm1014', 'mag7', 'sawedoff', 'm249', 'negev'],
  pistols: [
    'usp-s',
    'glock-18',
    'p2000',
    'p250',
    'dual-elites',
    'fiveseven',
    'tec9',
    'cz75a',
    'desert-eagle',
    'r8-revolver',
  ],
  utility: [
    'smoke-grenade',
    'flashbang',
    'he-grenade',
    'molotov',
    'incendiary',
    'decoy',
    'zeus-x27',
    'healthshot',
  ],
};

export interface LobbyUICallbacks {
  onDeploy: () => void;
  onCustomizer: () => void;
  onSensitivityChanged: (val: number) => void;
  onFovChanged: (val: number) => void;
  onVolumeChanged: (val: number) => void;
  onSfxVolumeChanged?: (val: number) => void;
  onMusicVolumeChanged?: (val: number) => void;
  onDifficultyChanged: (diff: BotDifficulty) => void;
  onModeChanged?: (mode: GameMode) => void;
  onFactionChanged?: (faction: PlayerFaction) => void;
  onMapChanged?: (mapId: ActiveMapId) => void;
  onQualityChanged?: (quality: GraphicsQuality) => void;
  onFpsLimitChanged?: (limit: FpsLimit) => void;
  onRightHandChanged?: (rightHanded: boolean) => void;
  onOfficeObjectiveChanged?: (mode: 'bomb' | 'hostage') => void;
  onPreviewWeapon?: (weaponId: string) => void;
  onKnifeEquipped?: (knifeId: string) => void;
  onGloveEquipped?: (gloveId: string) => void;
  onSkinEquipped?: (weaponId: string, skinId: string) => void;
  onMusicKitEquipped?: (kitId: string) => void;
  onOperatorChanged?: (faction: PlayerFaction, operatorId: string) => void;
  onRotateOperator?: (deltaPixelsX: number) => void;
  onPointerParallax?: (normX: number, normY: number) => void;
  onPlay?: () => void;
  onTabChange?: (tabName: string) => void;
  onOpenSettings?: () => void;
  onQuit?: () => void;
  onUiClick?: () => void;
  musicPlayer?: KitMusicPlayer;
}

export class LobbyUI {
  private callbacks: LobbyUICallbacks;
  private activeTab: LobbyTab = 'play';
  private activeLoadoutCategory: LoadoutCategory = 'rifles';
  private selectedLoadoutItemId: string = 'm4a4';
  private activeOperatorFaction: PlayerFaction = settingsStore.settings.faction;
  private musicKits: Cs2goMusicKitEntry[] = [];
  private glovesCatalog: Cs2goGloveEntry[] = [];
  private skinsCatalog: Cs2goSkinCatalog | null = null;
  private selectedSkinWeaponId = 'garam-47';
  private selectedMusicCue: MusicCueName = 'mvp';
  private musicSearchQuery = '';

  constructor(callbacks: LobbyUICallbacks) {
    this.callbacks = callbacks;
    this.bindEvents();
    this.renderLoadoutGrid();
    this.renderOperatorsGrid();
    this.setActiveTab('play', true);
    void this.initArmoryCatalogs();
  }

  private async initArmoryCatalogs(): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    try {
      const player = this.callbacks.musicPlayer;
      if (player) {
        this.musicKits = await player.loadCatalog();
        player.onStateChange((state) => this.syncMusicBarUI(state));
      } else {
        const raw = await loadCs2goMusicKitCatalog();
        this.musicKits = Array.isArray(raw)
          ? raw
          : Array.isArray((raw as unknown as { kits?: Cs2goMusicKitEntry[] })?.kits)
            ? (raw as unknown as { kits: Cs2goMusicKitEntry[] }).kits
            : [];
      }
      this.syncMusicBarUI(player?.getState());
      if (this.activeTab === 'musickits') {
        this.renderMusicKitsStudio();
      }
    } catch {
      // Non-fatal in unit test environments
    }
  }

  private getKitArtUrl(kit: Cs2goMusicKitEntry | undefined, fallbackId = 'valve_cs2_01'): string {
    const rawImg = (kit as unknown as { image?: string } | undefined)?.image;
    if (rawImg) return resolveCs2goUrl(rawImg);
    const id = kit?.id || fallbackId;
    return resolveCs2goUrl(`/audio/music-kits/art/${id}.png`);
  }

  private syncMusicBarUI(state?: MusicPlayerState): void {
    const equippedId = settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
    const activeId = state?.isPlaying && state.kitId ? state.kitId : equippedId;
    const kit =
      this.musicKits.find((k) => k.id === activeId) ??
      this.musicKits.find((k) => k.id === equippedId);

    const artEl = document.getElementById('lobby-music-bar-art') as HTMLImageElement | null;
    const titleEl = document.getElementById('lobby-music-bar-title');
    const subEl = document.getElementById('lobby-music-bar-sub');
    const playBtn = document.getElementById('lobby-music-play-btn');
    const drawerPlayBtn = document.getElementById('musickits-drawer-play-btn');

    if (artEl) {
      artEl.src = this.getKitArtUrl(kit, activeId);
    }
    if (titleEl) {
      titleEl.textContent = kit?.name ?? activeId;
    }
    const cueKey = state?.cue ?? this.selectedMusicCue;
    const cueLabel = CUE_DISPLAY_NAMES[cueKey] ?? String(cueKey).toUpperCase();
    const isPlaying = Boolean(state?.isPlaying);
    if (subEl) {
      subEl.textContent = isPlaying
        ? `♪ PLAYING [${cueLabel}]: ${(kit?.name ?? activeId).toUpperCase()}`
        : `CUE: ${cueLabel} · ${this.musicKits.length || 110} KITS READY`;
    }
    if (playBtn) {
      playBtn.textContent = isPlaying ? '■ STOP' : '▶ PLAY';
      playBtn.classList.toggle('is-playing', isPlaying);
    }
    if (drawerPlayBtn) {
      drawerPlayBtn.textContent = isPlaying ? '■ STOP' : '▶ PLAY';
      drawerPlayBtn.classList.toggle('is-playing', isPlaying);
    }

    const summary = document.getElementById('musickits-active-summary');
    if (summary) {
      const eqKit = this.musicKits.find((k) => k.id === equippedId);
      const eqName = (eqKit?.name ?? equippedId).toUpperCase();
      summary.textContent = isPlaying
        ? `♪ PLAYING [${cueLabel}]: ${(kit?.name ?? activeId).toUpperCase()} · EQUIPPED: ${eqName}`
        : `${this.musicKits.length || 110} OFFICIAL KITS · EQUIPPED: ${eqName}`;
    }
  }

  public getActiveTab(): LobbyTab {
    return this.activeTab;
  }

  public setActiveTab(tab: LobbyTab, silent = false): void {
    this.activeTab = tab;
    const blocker = document.getElementById('blocker');
    if (blocker) {
      blocker.dataset.activeTab = tab;
    }

    const navTabs = document.querySelectorAll('#lobby-nav-tabs .lobby-nav-tab');
    navTabs.forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-tab') === tab);
    });

    const topSettingsBtn = document.getElementById('top-settings-btn');
    if (topSettingsBtn) {
      topSettingsBtn.classList.toggle('active', tab === 'settings');
    }

    const playStack = document.getElementById('lobby-play-stack');
    if (playStack) {
      playStack.classList.toggle('is-hidden', tab !== 'play');
      if (tab !== 'play') {
        playStack.classList.remove('is-open');
      }
    }

    const drawerMap: Record<Exclude<LobbyTab, 'play'>, string> = {
      loadout: 'lobby-drawer-loadout',
      operators: 'lobby-drawer-operators',
      musickits: 'lobby-drawer-musickits',
      settings: 'lobby-drawer-settings',
    };

    for (const [key, id] of Object.entries(drawerMap)) {
      const el = document.getElementById(id);
      if (el) {
        el.classList.toggle('is-open', tab === key);
      }
    }

    if (tab === 'operators') {
      this.activeOperatorFaction = settingsStore.settings.faction;
      this.syncOperatorFactionTabs();
      this.renderOperatorsGrid();
    } else if (tab === 'loadout') {
      this.renderLoadoutGrid();
    } else if (tab === 'musickits') {
      this.renderMusicKitsStudio();
    }

    if (!silent) {
      this.callbacks.onUiClick?.();
      this.callbacks.onTabChange?.(tab);
      if (tab === 'settings') {
        this.callbacks.onOpenSettings?.();
      }
    }
  }

  private renderMusicKitsStudio(): void {
    const grid = document.getElementById('lobby-musickits-grid');
    if (!grid) return;

    if (this.musicKits.length === 0 && typeof window !== 'undefined' && typeof fetch === 'function') {
      grid.innerHTML = '<div style="color:#94a3b8;font-size:12px;padding:12px;">Loading 110 CS2 Music Kits...</div>';
      void this.initArmoryCatalogs().then(() => {
        if (this.musicKits.length > 0) this.renderMusicKitsStudio();
      });
      return;
    }

    const equippedId = settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
    const state = this.callbacks.musicPlayer?.getState();
    const q = this.musicSearchQuery.trim().toLowerCase();
    const filtered = q
      ? this.musicKits.filter(
          (k) => k.name.toLowerCase().includes(q) || k.id.toLowerCase().includes(q)
        )
      : this.musicKits;

    this.syncMusicBarUI(state);
    grid.innerHTML = '';

    for (const kit of filtered) {
      const isEquipped = kit.id === equippedId;
      const isPlayingThis = Boolean(state?.isPlaying && state.kitId === kit.id);

      const card = document.createElement('div');
      card.className = `music-kit-card${isEquipped ? ' equipped' : ''}${isPlayingThis ? ' playing' : ''}`;
      card.dataset.kitId = kit.id;

      const head = document.createElement('div');
      head.className = 'music-kit-head';

      const img = document.createElement('img');
      img.className = 'music-kit-thumb';
      img.loading = 'lazy';
      img.src = this.getKitArtUrl(kit, kit.id);
      img.alt = kit.name;

      const info = document.createElement('div');
      info.className = 'music-kit-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'music-kit-name';
      nameEl.textContent = kit.name;
      const idEl = document.createElement('div');
      idEl.className = 'music-kit-id';
      idEl.textContent = isPlayingThis
        ? `♪ PLAYING ${CUE_DISPLAY_NAMES[this.selectedMusicCue] ?? 'TRACK'}`
        : isEquipped
          ? '★ EQUIPPED ANTHEM'
          : kit.id;
      info.append(nameEl, idEl);
      head.append(img, info);

      const btns = document.createElement('div');
      btns.className = 'music-kit-btns';

      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = `loadout-equip-btn${isPlayingThis ? ' is-equipped' : ''}`;
      previewBtn.textContent = isPlayingThis ? '■ STOP' : '▶ PREVIEW';
      previewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const player = this.callbacks.musicPlayer;
        if (player) {
          const cur = player.getState();
          if (cur.isPlaying && cur.kitId === kit.id) {
            player.play(null);
          } else {
            void player.previewKit(kit.id, this.selectedMusicCue);
          }
        }
        this.renderMusicKitsStudio();
      });

      const equipBtn = document.createElement('button');
      equipBtn.type = 'button';
      equipBtn.className = `loadout-equip-btn${isEquipped ? ' is-equipped' : ''}`;
      equipBtn.textContent = isEquipped ? 'EQUIPPED' : 'EQUIP KIT';
      equipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        settingsStore.update('preferredMusicKit', kit.id);
        this.callbacks.onMusicKitEquipped?.(kit.id);
        const player = this.callbacks.musicPlayer;
        if (player) {
          player.setMusicKit(kit.id);
          void player.previewKit(kit.id, this.selectedMusicCue);
        }
        this.renderMusicKitsStudio();
      });

      btns.append(previewBtn, equipBtn);
      card.append(head, btns);
      grid.appendChild(card);
    }
  }

  private syncCallsignUI(callsign: string): void {
    const clean = callsign.trim() || 'GHOST_04';
    const headerCallsign = document.getElementById('lobby-header-callsign');
    if (headerCallsign) headerCallsign.textContent = clean.toUpperCase();
    const mpInput = document.getElementById('player-callsign-input') as HTMLInputElement | null;
    if (mpInput && mpInput.value !== clean) mpInput.value = clean;
    const settingsInput = document.getElementById('settings-callsign-input') as HTMLInputElement | null;
    if (settingsInput && settingsInput.value !== clean) settingsInput.value = clean;
  }

  private syncFactionButtons(faction: PlayerFaction): void {
    const factionBtns = document.querySelectorAll('#faction-selector .lobby-btn');
    factionBtns.forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-faction') === faction);
    });
  }

  private syncOperatorFactionTabs(): void {
    const tabs = document.querySelectorAll('#operators-faction-tabs .lobby-cat-btn');
    tabs.forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-op-faction') === this.activeOperatorFaction);
    });
  }

  private renderLoadoutGrid(): void {
    const grid = document.getElementById('lobby-loadout-grid');
    if (!grid) return;

    const summary = document.getElementById('loadout-active-summary');
    grid.innerHTML = '';

    if (this.activeLoadoutCategory === 'musickits') {
      this.setActiveTab('musickits');
      return;
    }

    if (this.activeLoadoutCategory === 'gloves') {
      const equippedGlove = settingsStore.settings.preferredGloveId || '5029_0';
      if (this.glovesCatalog.length === 0 && typeof window !== 'undefined' && typeof fetch === 'function') {
        grid.innerHTML = '<div style="color:#94a3b8;font-size:12px;padding:12px;">Loading 96 CS2 Gloves...</div>';
        void loadCs2goGloveCatalog().then((list) => {
          this.glovesCatalog = Array.isArray(list) ? list : [];
          if (this.activeLoadoutCategory === 'gloves') this.renderLoadoutGrid();
        });
        return;
      }
      const eqObj = this.glovesCatalog.find((g) => g.id === equippedGlove);
      if (summary) {
        summary.textContent = `96 CS2 GLOVES · EQUIPPED: ${(eqObj?.name ?? equippedGlove).toUpperCase()}`;
      }
      for (const glove of this.glovesCatalog) {
        const isEquipped = glove.id === equippedGlove;
        const card = document.createElement('div');
        card.className = `loadout-card${isEquipped ? ' equipped selected' : ''}`;
        card.dataset.gloveId = glove.id;

        const top = document.createElement('div');
        top.className = 'loadout-card-top';
        const nameEl = document.createElement('span');
        nameEl.className = 'loadout-card-name';
        nameEl.textContent = glove.name;
        top.appendChild(nameEl);

        const img = document.createElement('img');
        img.className = 'glove-card-thumb';
        img.loading = 'lazy';
        img.src = resolveCs2goUrl(glove.icon || `/ui/gloves/${glove.id}.webp`);
        img.alt = glove.name;

        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = `loadout-equip-btn${isEquipped ? ' is-equipped' : ''}`;
        equipBtn.textContent = isEquipped ? 'EQUIPPED' : 'EQUIP GLOVES';
        equipBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          settingsStore.update('preferredGloveId', glove.id);
          this.callbacks.onGloveEquipped?.(glove.id);
          this.callbacks.onUiClick?.();
          this.renderLoadoutGrid();
        });

        card.append(top, img, equipBtn);
        grid.appendChild(card);
      }
      return;
    }

    if (this.activeLoadoutCategory === 'skins') {
      if (!this.skinsCatalog && typeof window !== 'undefined' && typeof fetch === 'function') {
        grid.innerHTML = '<div style="color:#94a3b8;font-size:12px;padding:12px;">Loading 2,005 CS2 Weapon Finishes...</div>';
        void loadCs2goSkinCatalog().then((cat) => {
          this.skinsCatalog = cat;
          if (this.activeLoadoutCategory === 'skins') this.renderLoadoutGrid();
        });
        return;
      }
      const weaponsMap = this.skinsCatalog?.weapons ?? {};
      const weaponIds = Object.keys(CS2GO_FIREARM_SLUGS);
      const slug = CS2GO_FIREARM_SLUGS[this.selectedSkinWeaponId] ?? 'ak47';
      const entry = weaponsMap[slug];
      const skinsList = entry?.skins ?? [];
      const equippedSkinId = settingsStore.settings.equippedSkins?.[this.selectedSkinWeaponId]?.id ?? '';

      if (summary) {
        summary.textContent = `2,005 CS2 SKINS · ${slug.toUpperCase()} (${skinsList.length} FINISHES)`;
      }

      const filterBar = document.createElement('div');
      filterBar.style.gridColumn = '1 / -1';
      filterBar.style.display = 'flex';
      filterBar.style.flexWrap = 'wrap';
      filterBar.style.gap = '4px';
      filterBar.style.marginBottom = '6px';

      for (const wId of weaponIds.slice(0, 14)) {
        const wSlug = CS2GO_FIREARM_SLUGS[wId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `music-cue-pill${this.selectedSkinWeaponId === wId ? ' active' : ''}`;
        btn.textContent = (wSlug ?? wId).toUpperCase();
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedSkinWeaponId = wId;
          this.callbacks.onPreviewWeapon?.(wId);
          this.renderLoadoutGrid();
        });
        filterBar.appendChild(btn);
      }
      grid.appendChild(filterBar);

      for (const skin of skinsList) {
        const isEquipped = equippedSkinId === skin.id;
        const card = document.createElement('div');
        card.className = `loadout-card${isEquipped ? ' equipped selected' : ''}`;
        card.dataset.skinId = skin.id;

        const top = document.createElement('div');
        top.className = 'loadout-card-top';
        const nameEl = document.createElement('span');
        nameEl.className = 'loadout-card-name';
        nameEl.textContent = skin.name;
        const rarEl = document.createElement('span');
        rarEl.className = 'loadout-card-price';
        rarEl.textContent = (skin.rarity ?? 'FINISH').toUpperCase();
        top.append(nameEl, rarEl);

        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = `loadout-equip-btn${isEquipped ? ' is-equipped' : ''}`;
        equipBtn.textContent = isEquipped ? 'EQUIPPED' : 'EQUIP SKIN';
        equipBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const nextSkins = {
            ...(settingsStore.settings.equippedSkins ?? {}),
            [this.selectedSkinWeaponId]: { id: skin.id, wear: 0.03, seed: 1 },
          };
          settingsStore.update('equippedSkins', nextSkins);
          this.callbacks.onSkinEquipped?.(this.selectedSkinWeaponId, skin.id);
          this.callbacks.onPreviewWeapon?.(this.selectedSkinWeaponId);
          this.callbacks.onUiClick?.();
          this.renderLoadoutGrid();
        });

        card.append(top, equipBtn);
        grid.appendChild(card);
      }
      return;
    }

    if (this.activeLoadoutCategory === 'knives') {
      const equippedKnife = settingsStore.settings.preferredKnifeId || 'karambit';
      if (summary) {
        const spec = KUTUZA_KNIFE_CATALOG.find((k) => k.id === equippedKnife);
        summary.textContent = `22 CS2 KNIVES · EQUIPPED: ${(spec?.label ?? equippedKnife).toUpperCase()}`;
      }

      for (const knife of KUTUZA_KNIFE_CATALOG) {
        const isEquipped = equippedKnife === knife.id;
        const isSelected = this.selectedLoadoutItemId === knife.id;
        const card = document.createElement('div');
        card.className = `loadout-card${isSelected ? ' selected' : ''}${isEquipped ? ' equipped' : ''}`;
        card.dataset.knifeId = knife.id;

        const top = document.createElement('div');
        top.className = 'loadout-card-top';
        const nameEl = document.createElement('span');
        nameEl.className = 'loadout-card-name';
        nameEl.textContent = knife.label;
        const tagEl = document.createElement('span');
        tagEl.className = 'loadout-card-price';
        tagEl.style.color = isEquipped ? '#E03E3E' : '#9AA3B0';
        tagEl.textContent = knife.audioFamily.toUpperCase();
        top.append(nameEl, tagEl);

        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = `loadout-equip-btn${isEquipped ? ' is-equipped' : ''}`;
        equipBtn.textContent = isEquipped ? 'EQUIPPED' : 'EQUIP KNIFE';
        equipBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedLoadoutItemId = knife.id;
          settingsStore.update('preferredKnifeId', knife.id);
          this.callbacks.onKnifeEquipped?.(knife.id);
          this.callbacks.onPreviewWeapon?.(knife.id);
          this.callbacks.onUiClick?.();
          this.renderLoadoutGrid();
        });

        card.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedLoadoutItemId = knife.id;
          this.callbacks.onPreviewWeapon?.(knife.id);
          this.callbacks.onUiClick?.();
          this.renderLoadoutGrid();
        });

        card.append(top, equipBtn);
        grid.appendChild(card);
      }
      return;
    }

    const ids = LOADOUT_CATEGORY_WEAPON_IDS[this.activeLoadoutCategory];
    const items: WeaponDef[] = ids.map((id) => WEAPONS[id]).filter((w): w is WeaponDef => Boolean(w));
    if (summary) {
      summary.textContent = `${items.length} ITEMS IN ${this.activeLoadoutCategory.toUpperCase()} · CLICK TO PREVIEW IN 3D`;
    }

    for (const wp of items) {
      const isSelected = this.selectedLoadoutItemId === wp.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `loadout-card${isSelected ? ' selected' : ''}`;
      card.dataset.weaponId = wp.id;

      const dmgPct = Math.min(100, Math.round((wp.damage / 115) * 100));
      const rpmPct = Math.min(100, Math.round((wp.fireRateRpm / 1000) * 100));
      const mobPct = Math.min(100, Math.round((wp.movementSpeed / 6.35) * 100));

      const top = document.createElement('div');
      top.className = 'loadout-card-top';
      const nameEl = document.createElement('span');
      nameEl.className = 'loadout-card-name';
      nameEl.textContent = wp.name;
      const priceEl = document.createElement('span');
      priceEl.className = 'loadout-card-price';
      priceEl.textContent = wp.price > 0 ? `$${wp.price.toLocaleString()}` : 'FREE';
      top.append(nameEl, priceEl);
      card.appendChild(top);

      const statRows: [string, number, string][] = [
        ['DMG', dmgPct, `${wp.damage}`],
        ['RPM', rpmPct, `${wp.fireRateRpm}`],
        ['MOB', mobPct, `${Math.round(wp.movementSpeed * 39)}`],
      ];

      for (const [label, pct, raw] of statRows) {
        const row = document.createElement('div');
        row.className = 'loadout-stat-row';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        const track = document.createElement('div');
        track.className = 'loadout-stat-track';
        const fill = document.createElement('div');
        fill.className = 'loadout-stat-fill';
        fill.style.width = `${Math.max(6, pct)}%`;
        track.appendChild(fill);
        const val = document.createElement('span');
        val.style.textAlign = 'right';
        val.textContent = raw;
        row.append(lbl, track, val);
        card.appendChild(row);
      }

      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedLoadoutItemId = wp.id;
        this.callbacks.onPreviewWeapon?.(wp.id);
        this.callbacks.onUiClick?.();
        this.renderLoadoutGrid();
      });

      grid.appendChild(card);
    }
  }

  private renderOperatorsGrid(): void {
    const grid = document.getElementById('lobby-operators-grid');
    if (!grid) return;

    const faction = this.activeOperatorFaction;
    const pool = KUTUZA_OPERATOR_POOLS[faction];
    const activeId =
      faction === 'Vanguard'
        ? settingsStore.settings.preferredAgentVanguard
        : settingsStore.settings.preferredAgentSyndicate;

    const summary = document.getElementById('operators-active-summary');
    if (summary) {
      summary.textContent = `${faction.toUpperCase()} (${pool.length}) · ACTIVE: ${formatKutuzaOperatorLabel(activeId).toUpperCase()}`;
    }

    grid.innerHTML = '';
    for (const opId of pool) {
      const isSelected = opId === activeId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `operator-card${faction === 'Syndicate' ? ' syndicate' : ''}${isSelected ? ' active' : ''}`;
      card.dataset.operatorId = opId;
      card.dataset.operatorFaction = faction;

      const nameEl = document.createElement('span');
      nameEl.className = 'operator-card-name';
      nameEl.textContent = formatKutuzaOperatorLabel(opId);

      const idEl = document.createElement('span');
      idEl.className = 'operator-card-id';
      idEl.textContent = opId;

      card.append(nameEl, idEl);
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        settingsStore.update('preferredOperatorId', opId);
        if (faction === 'Vanguard') {
          settingsStore.update('preferredAgentVanguard', opId);
        } else {
          settingsStore.update('preferredAgentSyndicate', opId);
        }
        if (settingsStore.settings.faction !== faction) {
          settingsStore.update('faction', faction);
          this.syncFactionButtons(faction);
          this.callbacks.onFactionChanged?.(faction);
        }
        this.callbacks.onOperatorChanged?.(faction, opId);
        this.callbacks.onUiClick?.();
        this.renderOperatorsGrid();
      });

      grid.appendChild(card);
    }
  }

  private bindEvents(): void {
    // Left Vertical Main Menu Navigation Buttons (PLAY, INVENTORY, LOADOUT, SETTINGS, QUIT)
    const navTabs = document.querySelectorAll('#lobby-nav-tabs .lobby-nav-tab');
    navTabs.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const rawTab = btn.getAttribute('data-tab');
        if (rawTab === 'quit' || btn.id === 'lobby-quit-btn') {
          this.callbacks.onUiClick?.();
          this.callbacks.onQuit?.();
          return;
        }
        const tab = rawTab as LobbyTab | null;
        if (!tab) return;
        if (tab === 'play') {
          this.callbacks.onPlay?.();
          const playStack = document.getElementById('lobby-play-stack');
          const wasPlay = this.activeTab === 'play';
          this.setActiveTab('play');
          if (playStack) {
            if (wasPlay) {
              playStack.classList.toggle('is-open');
            } else {
              playStack.classList.add('is-open');
            }
          }
          return;
        }
        this.setActiveTab(tab);
      });
    });

    const closePlayStackBtn = document.getElementById('close-play-stack-btn');
    if (closePlayStackBtn) {
      closePlayStackBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        document.getElementById('lobby-play-stack')?.classList.remove('is-open');
      });
    }

    // PATCH 1.04 Card: READ MORE modal trigger
    const patchReadMoreBtn = document.getElementById('patch-read-more-btn');
    const closePatchNotesBtn = document.getElementById('close-patch-notes-btn');
    const patchNotesModal = document.getElementById('patch-notes-modal');
    if (patchReadMoreBtn && patchNotesModal) {
      patchReadMoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        patchNotesModal.style.display = 'flex';
      });
    }
    if (closePatchNotesBtn && patchNotesModal) {
      closePatchNotesBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        patchNotesModal.style.display = 'none';
      });
    }
    if (patchNotesModal) {
      patchNotesModal.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target === patchNotesModal) {
          patchNotesModal.style.display = 'none';
        }
      });
    }

    // Drawer [ESC] PLAY Return Buttons
    document.querySelectorAll('[data-return-play="true"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setActiveTab('play');
      });
    });

    // Top-Right Sub-bar Gear Icon -> Settings Tab
    const topSettingsBtn = document.getElementById('top-settings-btn');
    if (topSettingsBtn) {
      topSettingsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setActiveTab(this.activeTab === 'settings' ? 'play' : 'settings');
      });
    }

    // Top-Right Sub-bar [F2] SANDBOX
    const topSandboxBtn = document.getElementById('top-sandbox-btn');
    if (topSandboxBtn) {
      topSandboxBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        this.callbacks.onCustomizer();
      });
    }

    // Loadout Category Tabs
    const loadoutTabs = document.querySelectorAll('#loadout-category-tabs .lobby-cat-btn');
    loadoutTabs.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cat = btn.getAttribute('data-loadout-cat') as LoadoutCategory | null;
        if (!cat) return;
        this.activeLoadoutCategory = cat;
        loadoutTabs.forEach((b) => b.classList.toggle('active', b === btn));
        this.callbacks.onUiClick?.();
        this.renderLoadoutGrid();
      });
    });

    // Operators Faction Filter Tabs
    const opFactionTabs = document.querySelectorAll('#operators-faction-tabs .lobby-cat-btn');
    opFactionTabs.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const faction = btn.getAttribute('data-op-faction') as PlayerFaction | null;
        if (!faction) return;
        this.activeOperatorFaction = faction;
        this.syncOperatorFactionTabs();
        this.callbacks.onUiClick?.();
        this.renderOperatorsGrid();
      });
    });

    // 360-Degree Live Operator Turntable Drag
    const stage = document.getElementById('lobby-turntable-stage');
    if (stage) {
      let dragging = false;
      let lastX = 0;

      stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        lastX = e.clientX;
        stage.classList.add('dragging');
        if (typeof stage.setPointerCapture === 'function') {
          try {
            stage.setPointerCapture(e.pointerId);
          } catch {
            // Synthetic test events may lack active pointerId
          }
        }
      });

      const onPointerMove = (e: PointerEvent) => {
        if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) {
          const normX = (e.clientX / window.innerWidth) * 2 - 1;
          const normY = (e.clientY / window.innerHeight) * 2 - 1;
          this.callbacks.onPointerParallax?.(normX, normY);
        }
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        if (dx !== 0) {
          this.callbacks.onRotateOperator?.(dx);
        }
      };

      const endDrag = (e: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        stage.classList.remove('dragging');
        if (typeof stage.releasePointerCapture === 'function') {
          try {
            stage.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore when capture wasn't held
          }
        }
      };

      stage.addEventListener('pointermove', onPointerMove);
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);
    }

    // ESC closes Patch Notes / Controls Modal or returns from any sub-tab to PLAY
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const blocker = document.getElementById('blocker');
      if (!blocker || blocker.style.display === 'none') return;
      const patchModal = document.getElementById('patch-notes-modal');
      if (patchModal && patchModal.style.display !== 'none') {
        patchModal.style.display = 'none';
        e.preventDefault();
        return;
      }
      const controlsModal = document.getElementById('controls-modal');
      if (controlsModal && controlsModal.style.display !== 'none') {
        controlsModal.style.display = 'none';
        e.preventDefault();
        return;
      }
      const playStack = document.getElementById('lobby-play-stack');
      if (playStack && playStack.classList.contains('is-open')) {
        playStack.classList.remove('is-open');
        e.preventDefault();
        return;
      }
      if (this.activeTab !== 'play') {
        this.setActiveTab('play');
        e.preventDefault();
      }
    });

    // Auto-detect ws:// vs wss:// and LAN host IP for multiplayer connection
    const urlInput = document.getElementById('server-url-input') as HTMLInputElement | null;
    if (urlInput) {
      const wsProto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      if (window.location.hostname.endsWith('.run.app')) {
        urlInput.value = `${wsProto}://${window.location.host}/ws`;
      } else if (
        window.location.hostname &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ) {
        urlInput.value = `${wsProto}://${window.location.hostname}:2567`;
      } else {
        urlInput.value = `${wsProto}://localhost:2567`;
      }
      urlInput.addEventListener('click', (e) => e.stopPropagation());
    }

    // Callsign inputs (synchronized across header badge, multiplayer row, and settings drawer)
    const initialCallsign = settingsStore.settings.callsign || 'SOVEREIGN-1';
    this.syncCallsignUI(initialCallsign);
    const bindCallsignInput = (el: HTMLInputElement | null) => {
      if (!el) return;
      el.addEventListener('click', (e) => e.stopPropagation());
      el.addEventListener('input', (e) => {
        e.stopPropagation();
        const cleaned = el.value.trim().slice(0, 24);
        if (cleaned.length > 0) {
          settingsStore.update('callsign', cleaned);
          this.syncCallsignUI(cleaned);
        }
      });
    };
    bindCallsignInput(document.getElementById('player-callsign-input') as HTMLInputElement | null);
    bindCallsignInput(document.getElementById('settings-callsign-input') as HTMLInputElement | null);

    // 0. Map Selector (hydrate active button from settingsStore)
    const mapBtns = document.querySelectorAll('#map-selector .lobby-btn');
    mapBtns.forEach((btn) => {
      const btnMap = btn.getAttribute('data-map') as ActiveMapId | null;
      btn.classList.toggle('active', btnMap === settingsStore.settings.mapId);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        mapBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const nextMap = btn.getAttribute('data-map') as ActiveMapId | null;
        if (nextMap) {
          settingsStore.update('mapId', nextMap);
          this.callbacks.onUiClick?.();
          this.callbacks.onMapChanged?.(nextMap);
        }
      });
    });

    // 1. Faction Selector (hydrate active button from settingsStore)
    const factionBtns = document.querySelectorAll('#faction-selector .lobby-btn');
    this.syncFactionButtons(settingsStore.settings.faction);
    factionBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const faction = btn.getAttribute('data-faction') as PlayerFaction | null;
        if (faction) {
          this.syncFactionButtons(faction);
          settingsStore.update('faction', faction);
          const activeOp =
            faction === 'Vanguard'
              ? settingsStore.settings.preferredAgentVanguard
              : settingsStore.settings.preferredAgentSyndicate;
          settingsStore.update('preferredOperatorId', activeOp);
          this.callbacks.onUiClick?.();
          this.callbacks.onFactionChanged?.(faction);
        }
      });
    });

    // 2. Difficulty Tier Selector
    const diffBtns = document.querySelectorAll('#diff-selector .lobby-btn');
    diffBtns.forEach((btn) => {
      const btnDiff = btn.getAttribute('data-diff') as BotDifficulty | null;
      btn.classList.toggle('active', btnDiff === settingsStore.settings.botDifficulty);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        diffBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const diff = btn.getAttribute('data-diff') as BotDifficulty | null;
        if (diff) {
          settingsStore.update('botDifficulty', diff);
          this.callbacks.onUiClick?.();
          this.callbacks.onDifficultyChanged(diff);
        }
      });
    });

    // 3. Game Mode Selector
    const modeBtns = document.querySelectorAll('#mode-selector .lobby-btn');
    const mpPanel = document.getElementById('multiplayer-config-panel');
    if (mpPanel) {
      mpPanel.style.display = settingsStore.settings.gameMode === 'multiplayer' ? 'block' : 'none';
    }
    modeBtns.forEach((btn) => {
      const btnMode = btn.getAttribute('data-mode') as GameMode | null;
      btn.classList.toggle('active', btnMode === settingsStore.settings.gameMode);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        modeBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.getAttribute('data-mode') as GameMode | null;
        if (mode) {
          settingsStore.update('gameMode', mode);
          if (mpPanel) {
            mpPanel.style.display = mode === 'multiplayer' ? 'block' : 'none';
          }
          this.callbacks.onUiClick?.();
          this.callbacks.onModeChanged?.(mode);
        }
      });
    });

    // 3b. Graphics Quality Selector
    const qualityBtns = document.querySelectorAll('#quality-selector .lobby-btn');
    qualityBtns.forEach((btn) => {
      const btnQuality = btn.getAttribute('data-quality') as GraphicsQuality | null;
      btn.classList.toggle('active', btnQuality === settingsStore.settings.graphicsQuality);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        qualityBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const q = btn.getAttribute('data-quality') as GraphicsQuality | null;
        if (q) {
          settingsStore.update('graphicsQuality', q);
          this.callbacks.onUiClick?.();
          this.callbacks.onQualityChanged?.(q);
        }
      });
    });

    // 3c. Frame Pacing Selector
    const fpsBtns = document.querySelectorAll('#fps-selector .lobby-btn');
    fpsBtns.forEach((btn) => {
      const btnFps = btn.getAttribute('data-fps') as FpsLimit | null;
      btn.classList.toggle('active', btnFps === settingsStore.settings.fpsLimit);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        fpsBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const limit = btn.getAttribute('data-fps') as FpsLimit | null;
        if (limit) {
          settingsStore.update('fpsLimit', limit);
          this.callbacks.onUiClick?.();
          this.callbacks.onFpsLimitChanged?.(limit);
        }
      });
    });

    // 3d. Viewmodel Hand Toggle
    const rightHandBtn = document.getElementById('btn-righthand');
    if (rightHandBtn) {
      const syncHandBtn = (rightHanded: boolean) => {
        rightHandBtn.textContent = rightHanded ? 'VIEWMODEL: RIGHT HAND' : 'VIEWMODEL: LEFT HAND';
        rightHandBtn.classList.toggle('active', rightHanded);
        rightHandBtn.setAttribute('data-hand', rightHanded ? 'right' : 'left');
      };
      syncHandBtn(settingsStore.settings.rightHanded);
      rightHandBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !settingsStore.settings.rightHanded;
        settingsStore.update('rightHanded', next);
        syncHandBtn(next);
        this.callbacks.onUiClick?.();
        this.callbacks.onRightHandChanged?.(next);
      });
    }

    const officeModeBtn = document.getElementById('btn-office-mode');
    if (officeModeBtn) {
      const syncOfficeBtn = (mode: 'bomb' | 'hostage') => {
        officeModeBtn.textContent =
          mode === 'hostage' ? 'CS_OFFICE: HOSTAGE RESCUE' : 'CS_OFFICE: BOMB DEFUSAL';
        officeModeBtn.classList.toggle('active', mode === 'hostage');
        officeModeBtn.setAttribute('data-office', mode);
      };
      syncOfficeBtn(settingsStore.settings.csOfficeObjective);
      officeModeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = settingsStore.settings.csOfficeObjective === 'hostage' ? 'bomb' : 'hostage';
        settingsStore.update('csOfficeObjective', next);
        syncOfficeBtn(next);
        this.callbacks.onOfficeObjectiveChanged?.(next);
      });
    }

    // 4. Master Volume Slider
    const volSlider = document.getElementById('vol-slider') as HTMLInputElement | null;
    const volVal = document.getElementById('vol-val');
    if (volSlider && volVal) {
      volSlider.value = Math.round(settingsStore.settings.masterVolume * 100).toString();
      volVal.textContent = `${volSlider.value}%`;
      volSlider.addEventListener('click', (e) => e.stopPropagation());
      volSlider.addEventListener('input', (e) => {
        e.stopPropagation();
        const val = parseInt(volSlider.value, 10);
        volVal.textContent = `${val}%`;
        const ratio = val / 100;
        settingsStore.update('masterVolume', ratio);
        this.callbacks.onVolumeChanged(ratio);
        this.callbacks.musicPlayer?.setVolume(ratio, settingsStore.settings.musicVolume);
      });
    }

    // 4b. Effects Volume Slider
    const sfxSlider = document.getElementById('sfx-vol-slider') as HTMLInputElement | null;
    const sfxVal = document.getElementById('sfx-vol-val');
    if (sfxSlider && sfxVal) {
      sfxSlider.value = Math.round((settingsStore.settings.sfxVolume ?? 1.0) * 100).toString();
      sfxVal.textContent = `${sfxSlider.value}%`;
      sfxSlider.addEventListener('click', (e) => e.stopPropagation());
      sfxSlider.addEventListener('input', (e) => {
        e.stopPropagation();
        const val = parseInt(sfxSlider.value, 10);
        sfxVal.textContent = `${val}%`;
        const ratio = val / 100;
        settingsStore.update('sfxVolume', ratio);
        this.callbacks.onSfxVolumeChanged?.(ratio);
      });
    }

    // 4c. Music Kit Volume Sliders (synced between Settings drawer and Music Kits Studio drawer)
    const musicSlider = document.getElementById('music-vol-slider') as HTMLInputElement | null;
    const musicVal = document.getElementById('music-vol-val');
    const studioMusicSlider = document.getElementById('studio-music-vol-slider') as HTMLInputElement | null;
    const studioMusicVal = document.getElementById('studio-music-vol-val');
    const syncMusicVolumeUI = (pct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      if (musicSlider) musicSlider.value = String(clamped);
      if (musicVal) musicVal.textContent = `${clamped}%`;
      if (studioMusicSlider) studioMusicSlider.value = String(clamped);
      if (studioMusicVal) studioMusicVal.textContent = `${clamped}%`;
    };
    syncMusicVolumeUI(Math.round((settingsStore.settings.musicVolume ?? 0.65) * 100));
    const onMusicSliderInput = (slider: HTMLInputElement) => {
      slider.addEventListener('click', (e) => e.stopPropagation());
      slider.addEventListener('input', (e) => {
        e.stopPropagation();
        const val = parseInt(slider.value, 10);
        syncMusicVolumeUI(val);
        const ratio = val / 100;
        settingsStore.update('musicVolume', ratio);
        this.callbacks.onMusicVolumeChanged?.(ratio);
        this.callbacks.musicPlayer?.setVolume(settingsStore.settings.masterVolume, ratio);
      });
    };
    if (musicSlider) onMusicSliderInput(musicSlider);
    if (studioMusicSlider) onMusicSliderInput(studioMusicSlider);

    // 4d. Persistent Lobby Music Mini-Player Bar & 110 Music Kits Studio Controls
    const musicPlayBtn = document.getElementById('lobby-music-play-btn');
    const drawerPlayBtn = document.getElementById('musickits-drawer-play-btn');
    const toggleStudioPlayback = (e: Event) => {
      e.stopPropagation();
      const player = this.callbacks.musicPlayer;
      if (player) {
        const cur = player.getState();
        if (cur.isPlaying) {
          player.play(null);
        } else {
          const kitId = settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
          void player.previewKit(kitId, this.selectedMusicCue);
        }
      }
      this.syncMusicBarUI(this.callbacks.musicPlayer?.getState());
      if (this.activeTab === 'musickits') {
        this.renderMusicKitsStudio();
      }
    };
    if (musicPlayBtn) musicPlayBtn.addEventListener('click', toggleStudioPlayback);
    if (drawerPlayBtn) drawerPlayBtn.addEventListener('click', toggleStudioPlayback);

    const musicCueBtn = document.getElementById('lobby-music-cue-btn');
    if (musicCueBtn) {
      musicCueBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = STUDIO_CUE_CYCLE.indexOf(this.selectedMusicCue);
        this.selectedMusicCue = STUDIO_CUE_CYCLE[(idx + 1) % STUDIO_CUE_CYCLE.length];
        document.querySelectorAll('#musickits-cue-strip .music-cue-pill').forEach((pill) => {
          pill.classList.toggle('active', pill.getAttribute('data-music-cue') === this.selectedMusicCue);
        });
        const player = this.callbacks.musicPlayer;
        if (player) {
          const kitId = player.getState().kitId || settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
          void player.previewKit(kitId, this.selectedMusicCue);
        }
        this.syncMusicBarUI(this.callbacks.musicPlayer?.getState());
      });
    }

    const musicBrowseBtn = document.getElementById('lobby-music-browse-btn');
    if (musicBrowseBtn) {
      musicBrowseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setActiveTab('musickits');
      });
    }

    const searchInput = document.getElementById('musickits-search-input') as HTMLInputElement | null;
    if (searchInput) {
      searchInput.addEventListener('click', (e) => e.stopPropagation());
      searchInput.addEventListener('input', (e) => {
        e.stopPropagation();
        this.musicSearchQuery = searchInput.value;
        this.renderMusicKitsStudio();
      });
    }

    document.querySelectorAll('#musickits-cue-strip .music-cue-pill').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const cue = pill.getAttribute('data-music-cue') as MusicCueName | null;
        if (!cue) return;
        this.selectedMusicCue = cue;
        document.querySelectorAll('#musickits-cue-strip .music-cue-pill').forEach((p) => {
          p.classList.toggle('active', p === pill);
        });
        const player = this.callbacks.musicPlayer;
        if (player) {
          const kitId = player.getState().kitId || settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
          void player.previewKit(kitId, cue);
        }
        this.renderMusicKitsStudio();
      });
    });

    // 5. Mouse Sensitivity Slider
    const sensSlider = document.getElementById('sens-slider') as HTMLInputElement | null;
    const sensVal = document.getElementById('sens-val');
    if (sensSlider && sensVal) {
      sensSlider.value = settingsStore.settings.mouseSensitivity.toString();
      sensVal.textContent = settingsStore.settings.mouseSensitivity.toFixed(1);
      sensSlider.addEventListener('click', (e) => e.stopPropagation());
      sensSlider.addEventListener('input', (e) => {
        e.stopPropagation();
        const val = parseFloat(sensSlider.value);
        sensVal.textContent = val.toFixed(1);
        settingsStore.update('mouseSensitivity', val);
        this.callbacks.onSensitivityChanged(val);
      });
    }

    // 6. Scoped Sensitivity Multiplier Slider
    const scopedSlider = document.getElementById('scoped-sens-slider') as HTMLInputElement | null;
    const scopedVal = document.getElementById('scoped-sens-val');
    if (scopedSlider && scopedVal) {
      scopedSlider.value = settingsStore.settings.scopedSensitivityMultiplier.toString();
      scopedVal.textContent = `${settingsStore.settings.scopedSensitivityMultiplier.toFixed(2)}x`;
      scopedSlider.addEventListener('click', (e) => e.stopPropagation());
      scopedSlider.addEventListener('input', (e) => {
        e.stopPropagation();
        const val = parseFloat(scopedSlider.value);
        scopedVal.textContent = `${val.toFixed(2)}x`;
        settingsStore.update('scopedSensitivityMultiplier', val);
      });
    }

    // 7. FOV Slider
    const fovSlider = document.getElementById('fov-slider') as HTMLInputElement | null;
    const fovVal = document.getElementById('fov-val');
    if (fovSlider && fovVal) {
      fovSlider.value = settingsStore.settings.fov.toString();
      fovVal.textContent = `${settingsStore.settings.fov}°`;
      fovSlider.addEventListener('click', (e) => e.stopPropagation());
      fovSlider.addEventListener('input', (e) => {
        e.stopPropagation();
        const val = parseInt(fovSlider.value, 10);
        fovVal.textContent = `${val}°`;
        settingsStore.update('fov', val);
        this.callbacks.onFovChanged(val);
      });
    }

    // 8. Customizer Button
    const custBtn = document.getElementById('open-customizer-btn');
    if (custBtn) {
      custBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        this.callbacks.onCustomizer();
      });
    }

    // 9. Deploy Button
    const spawnBtn = document.getElementById('spawn-btn');
    if (spawnBtn) {
      spawnBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        this.callbacks.onDeploy();
      });
    }

    // 10. [?] CONTROLS Keybindings Modal (triggered by both topbar '?' and sub-bar '[?] CONTROLS')
    const openControlsBtn = document.getElementById('open-controls-btn');
    const topbarControlsBtn = document.getElementById('topbar-controls-btn');
    const closeControlsBtn = document.getElementById('close-controls-btn');
    const controlsModal = document.getElementById('controls-modal');
    const openControls = (e: Event) => {
      e.stopPropagation();
      this.callbacks.onUiClick?.();
      if (controlsModal) controlsModal.style.display = 'flex';
    };
    if (openControlsBtn) openControlsBtn.addEventListener('click', openControls);
    if (topbarControlsBtn) topbarControlsBtn.addEventListener('click', openControls);
    if (closeControlsBtn && controlsModal) {
      closeControlsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onUiClick?.();
        controlsModal.style.display = 'none';
      });
    }
    if (controlsModal) {
      controlsModal.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target === controlsModal) {
          controlsModal.style.display = 'none';
        }
      });
    }

    // 11. First-Load Asset Streaming Progress Bar
    const progLabel = document.getElementById('asset-progress-label');
    const progPct = document.getElementById('asset-progress-pct');
    const progFill = document.getElementById('asset-progress-fill');
    if (progLabel && progPct && progFill) {
      const hairline = progFill.parentElement;
      AssetManager.getInstance().onProgress((pct, label) => {
        progLabel.textContent = pct >= 100 ? 'PRE-MATCH READY' : label.toUpperCase();
        progPct.textContent = `${pct}%`;
        progFill.style.width = `${pct}%`;
        if (hairline) {
          hairline.style.opacity = pct >= 100 ? '0' : '1';
        }
      });
    }

    // 12. Panorama Topbar Particles & Public Server Browser
    setupHeaderParticles(document.getElementById('blocker'));
    this.bindPublicLobbyBrowser();
  }

  private bindPublicLobbyBrowser(): void {
    const refreshBtn = document.getElementById('lobby-refresh-btn') as HTMLButtonElement | null;
    const listEl = document.getElementById('public-lobby-list');
    const statusEl = document.getElementById('public-lobby-status');
    const serverInput = document.getElementById('server-url-input') as HTMLInputElement | null;
    const pinInput = document.getElementById('lobby-pin-input') as HTMLInputElement | null;

    if (serverInput && typeof serverInput.addEventListener === 'function') {
      serverInput.addEventListener('change', () => {
        const res = normalizeServerUrl(serverInput.value);
        if ('url' in res) {
          serverInput.value = res.url;
          settingsStore.update('multiplayerHost', res.url);
          if (statusEl) statusEl.textContent = `Server verified: ${res.url}`;
        } else if (statusEl) {
          statusEl.textContent = res.error;
        }
      });
    }

    if (!refreshBtn || !listEl || !statusEl) return;

    const refresh = async () => {
      const rawHost = serverInput?.value || settingsStore.settings.multiplayerHost || 'ws://localhost:2567';
      statusEl.textContent = 'Querying public lobbies...';
      refreshBtn.disabled = true;
      try {
        const lobbies = await fetchPublicLobbies(rawHost);
        listEl.replaceChildren();
        statusEl.textContent =
          lobbies.length > 0
            ? `${lobbies.length} live public ${lobbies.length === 1 ? 'lobby' : 'lobbies'}`
            : 'No public lobbies active. Deploy to create one.';
        for (const lobby of lobbies) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'lobby-btn public-lobby-row';
          btn.disabled = lobby.players >= lobby.capacity;
          btn.innerHTML =
            `<span><strong>${lobby.name}</strong> <small>${mapDisplayLabel(lobby.map)} · ${lobby.mode.toUpperCase()}</small></span>` +
            `<span>${lobby.players}/${lobby.capacity}</span>`;
          btn.addEventListener('click', () => {
            if (pinInput) pinInput.value = lobby.room;
            this.callbacks.onDeploy();
          });
          listEl.appendChild(btn);
        }
      } catch (err) {
        statusEl.textContent = err instanceof Error ? err.message : 'Unable to reach /lobbies.';
      } finally {
        refreshBtn.disabled = false;
      }
    };

    if (typeof refreshBtn.addEventListener === 'function') {
      refreshBtn.addEventListener('click', () => {
        void refresh();
      });
    }
  }
}
