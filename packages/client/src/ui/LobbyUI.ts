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

export type LobbyTab = 'play' | 'loadout' | 'operators' | 'settings';
export type LoadoutCategory = 'rifles' | 'smgs' | 'heavy' | 'pistols' | 'knives' | 'utility';

export const LOADOUT_CATEGORY_WEAPON_IDS: Record<Exclude<LoadoutCategory, 'knives'>, readonly string[]> = {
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
  onOperatorChanged?: (faction: PlayerFaction, operatorId: string) => void;
  onRotateOperator?: (deltaPixelsX: number) => void;
  onUiClick?: () => void;
}

export class LobbyUI {
  private callbacks: LobbyUICallbacks;
  private activeTab: LobbyTab = 'play';
  private activeLoadoutCategory: LoadoutCategory = 'rifles';
  private selectedLoadoutItemId: string = 'm4a4';
  private activeOperatorFaction: PlayerFaction = settingsStore.settings.faction;

  constructor(callbacks: LobbyUICallbacks) {
    this.callbacks = callbacks;
    this.bindEvents();
    this.renderLoadoutGrid();
    this.renderOperatorsGrid();
    this.setActiveTab('play', true);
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
    }

    const drawerMap: Record<Exclude<LobbyTab, 'play'>, string> = {
      loadout: 'lobby-drawer-loadout',
      operators: 'lobby-drawer-operators',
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
    }

    if (!silent) {
      this.callbacks.onUiClick?.();
    }
  }

  private syncCallsignUI(callsign: string): void {
    const clean = callsign.trim() || 'SOVEREIGN-1';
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
    // Top Navigation Tabs
    const navTabs = document.querySelectorAll('#lobby-nav-tabs .lobby-nav-tab');
    navTabs.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tab = btn.getAttribute('data-tab') as LobbyTab | null;
        if (tab) this.setActiveTab(tab);
      });
    });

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

    // ESC closes Controls Modal or returns from any sub-tab to PLAY
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const blocker = document.getElementById('blocker');
      if (!blocker || blocker.style.display === 'none') return;
      const controlsModal = document.getElementById('controls-modal');
      if (controlsModal && controlsModal.style.display !== 'none') {
        controlsModal.style.display = 'none';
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
      if (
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
      });
    }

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
