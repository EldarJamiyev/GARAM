import {
  WEAPONS,
  WeaponDef,
  encodeCrosshairShareCode,
  decodeCrosshairShareCode,
  encodeCs2InspectLink,
  decodeCs2InspectLink,
  WEAPON_ID_TO_DEFINDEX,
} from '@garam/shared';
import {
  settingsStore,
  CrosshairConfig,
  DEFAULT_KEY_BINDINGS,
  type GraphicsQuality,
} from '../core/SettingsStore.js';
import { inspectRendererDiagnostics } from '../render/RendererDiagnostics.js';
import {
  SkinBaker,
  sanitizeNameTag,
  wearConditionLabel,
  type SkinSelection,
  type StickerSlotPlacement,
} from '../render/SkinBaker.js';
import {
  KUTUZA_KNIFE_CATALOG,
  KUTUZA_OPERATOR_POOLS,
  formatKutuzaOperatorLabel,
} from '../render/KutuzaAssetCatalog.js';
import {
  CS2GO_GLOVE_FAMILIES,
  loadCs2goGloveCatalog,
  loadCs2goMusicKitCatalog,
} from '../render/CS2GoAssetCatalog.js';

export interface CustomizerCallbacks {
  onCrosshairChanged: (config: CrosshairConfig) => void;
  onViewmodelChanged?: (opts: {
    viewmodelFov: number;
    viewmodelOffsetX: number;
    viewmodelOffsetY: number;
    viewmodelOffsetZ: number;
    viewmodelPreset: 'Desktop' | 'Couch' | 'Classic';
  }) => void;
  onGraphicsChanged?: (quality: GraphicsQuality, occlusionCulling: boolean) => void;
  onAudioHudChanged?: (opts: {
    masterVolume: number;
    effectsVolume: number;
    musicVolume: number;
    hudHue: number;
    radarRotate: boolean;
    radarZoom: number;
    autoBunnyhop: boolean;
  }) => void;
  onKeyBindingsChanged?: (bindings: Record<string, string>) => void;
  onSkinChanged?: (weaponId: string, selection: SkinSelection | null) => void;
  onCharmChanged?: (charmId: string | null) => void;
  getActiveWeaponId?: () => string;
  getRendererContext?: () => WebGLRenderingContext | WebGL2RenderingContext | null;
  onGrantCash: () => void;
  onToggleInfiniteAmmo: (enabled: boolean) => void;
  onToggleShowImpacts: (enabled: boolean) => void;
  onToggleFreezeBots: (frozen: boolean) => void;
  onToggleHitboxes?: (show: boolean) => void;
  onToggleFollowRecoil?: (enabled: boolean) => void;
  onKnifeChanged?: (knifeId: string) => void;
  onGloveChanged?: (gloveId: string) => void;
  onMusicKitChanged?: (kitId: string) => void;
  onPreviewMusicKit?: (kitId: string) => void;
  onAgentChanged?: (faction: 'Vanguard' | 'Syndicate', agentId: string) => void;
  onStatTrakChanged?: (enabled: boolean) => void;
  onRespawnBots: () => void;
  onExit: () => void;
}

export class CustomizerUI {
  private modal: HTMLElement;
  private callbacks: CustomizerCallbacks;
  public isOpen = false;

  // Sandbox state
  public infiniteAmmo = false;
  public showImpacts = false;
  public freezeBots = false;
  public showHitboxes = false;

  // Cached original weapon specs for reset
  private originalWeapons: Record<string, WeaponDef> = {};

  constructor(callbacks: CustomizerCallbacks) {
    this.callbacks = callbacks;

    // Cache pristine weapon stats
    for (const key of Object.keys(WEAPONS)) {
      this.originalWeapons[key] = { ...WEAPONS[key], sprayPattern: [...WEAPONS[key].sprayPattern] };
    }

    this.modal = this.createModalDOM();
    document.body.appendChild(this.modal);
    this.bindEvents();
    this.renderCrosshairPreview();
  }

  private createModalDOM(): HTMLElement {
    const el = document.createElement('div');
    el.id = 'customizer-modal';
    el.style.position = 'fixed';
    el.style.top = '50%';
    el.style.left = '50%';
    el.style.transform = 'translate(-50%, -50%)';
    el.style.width = '780px';
    el.style.maxHeight = '88vh';
    el.style.background = 'rgba(10, 14, 20, 0.96)';
    el.style.border = '1px solid rgba(59, 158, 255, 0.3)';
    el.style.borderRadius = '8px';
    el.style.boxShadow = '0 0 60px rgba(0, 0, 0, 0.9), inset 0 0 20px rgba(0, 0, 0, 0.7)';
    el.style.color = '#fff';
    el.style.fontFamily = 'sans-serif';
    el.style.zIndex = '250';
    el.style.display = 'none';
    el.style.flexDirection = 'column';
    el.style.overflow = 'hidden';

    el.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 14px 24px; border-bottom: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.3);">
        <div style="font-size: 16px; font-weight: 800; letter-spacing: 2px; color: #3b9eff;">GARAM ESPORTS SANDBOX & CUSTOMIZER [F2]</div>
        <div style="display: flex; align-items: center; gap: 14px;">
          <span id="cust-status-toast" style="font-size: 11px; font-weight: 700; color: #00ff88; letter-spacing: 1px; opacity: 0; transition: opacity 0.2s ease;"></span>
          <button id="cust-close-btn" aria-label="Close Customizer" style="background: none; border: none; color: #8892a0; font-size: 18px; cursor: pointer;">✕</button>
        </div>
      </div>

      <div style="display: flex; gap: 6px; padding: 12px 24px 0; border-bottom: 1px solid rgba(255,255,255,0.08); flex-wrap: nowrap;">
        <button class="cust-tab-btn active" role="tab" aria-selected="true" data-tab="tab-crosshair" style="white-space: nowrap;">CROSSHAIR</button>
        <button class="cust-tab-btn" role="tab" aria-selected="false" data-tab="tab-viewmodel" style="white-space: nowrap;">VIEWMODEL [F2]</button>
        <button class="cust-tab-btn" role="tab" aria-selected="false" data-tab="tab-controls" style="white-space: nowrap;">CONTROLS</button>
        <button class="cust-tab-btn" role="tab" aria-selected="false" data-tab="tab-video" style="white-space: nowrap;">VIDEO</button>
        <button class="cust-tab-btn" role="tab" aria-selected="false" data-tab="tab-audio" style="white-space: nowrap;">AUDIO &amp; HUD</button>
        <button class="cust-tab-btn" role="tab" aria-selected="false" data-tab="tab-armory" style="white-space: nowrap;">CS2 ARMORY</button>
        <button class="cust-tab-btn" role="tab" aria-selected="false" data-tab="tab-sandbox" style="white-space: nowrap;">SANDBOX &amp; LAB</button>
      </div>

      <div style="padding: 20px 24px; overflow-y: auto; flex: 1;">
        <!-- TAB 1: CROSSHAIR -->
        <div id="tab-crosshair" class="cust-tab-content">
          <div style="display: flex; gap: 24px;">
            <div style="flex: 1; display: flex; flex-direction: column; align-items: center;">
              <canvas id="cust-ch-canvas" width="220" height="220" style="background: #11141a; border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; box-shadow: inset 0 0 20px #000;"></canvas>
              <div style="margin-top: 14px; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center;">
                <button class="cust-btn" id="cust-ch-export">COPY JSON</button>
                <button class="cust-btn" id="cust-ch-copy-code">COPY SHARE CODE</button>
                <button class="cust-btn" id="cust-ch-reset">RESET</button>
              </div>
              <div style="margin-top: 10px; display: flex; gap: 6px; width: 100%; max-width: 280px;">
                <input type="text" id="cust-ch-share-input" placeholder="CSGO-XXXXX-XXXXX-..." style="flex:1; background:#0d1016; border:1px solid rgba(56,189,248,0.35); color:#f8fafc; padding:5px 8px; border-radius:4px; font-size:11px; font-family:monospace;">
                <button type="button" class="cust-btn" id="cust-ch-import-code">IMPORT</button>
              </div>
            </div>

            <div style="flex: 1.4; display: flex; flex-direction: column; gap: 8px; font-size: 12px;">
              <div class="cust-row"><span>LENGTH</span><input type="range" id="ch-len" min="2" max="20" step="1"><span id="ch-len-v">8</span></div>
              <div class="cust-row"><span>THICKNESS</span><input type="range" id="ch-thick" min="1" max="6" step="1"><span id="ch-thick-v">2</span></div>
              <div class="cust-row"><span>GAP</span><input type="range" id="ch-gap" min="0" max="16" step="1"><span id="ch-gap-v">4</span></div>
              <div class="cust-row"><span>COLOR</span><input type="color" id="ch-color" value="#00ff66" style="cursor: pointer; width: 44px; height: 26px; border: none; background: none;"></div>
              <div class="cust-row"><span>CENTER DOT</span><input type="checkbox" id="ch-dot"></div>
              <div class="cust-row"><span>OUTLINE</span><input type="checkbox" id="ch-outline" checked></div>
              <div class="cust-row"><span>DYNAMIC SPREAD</span><input type="checkbox" id="ch-dyn" checked></div>
              <div class="cust-row"><span>FOLLOW RECOIL [CS2]</span><input type="checkbox" id="ch-follow"></div>
            </div>
          </div>
        </div>

        <!-- TAB 2: VIEWMODEL [F2] -->
        <div id="tab-viewmodel" class="cust-tab-content" role="tabpanel" style="display: none;">
          <div style="display: flex; flex-direction: column; gap: 10px; font-size: 12px;">
            <div class="cust-row">
              <span>VIEWMODEL PRESET</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="cust-btn vm-preset-btn" data-preset="Desktop">DESKTOP</button>
                <button type="button" class="cust-btn vm-preset-btn" data-preset="Couch">COUCH</button>
                <button type="button" class="cust-btn vm-preset-btn" data-preset="Classic">CLASSIC</button>
              </div>
            </div>
            <div class="cust-row"><span>VIEWMODEL FOV</span><input type="range" id="vm-fov" min="54" max="68" step="1"><span id="vm-fov-v">60°</span></div>
            <div class="cust-row"><span>OFFSET X</span><input type="range" id="vm-x" min="-2" max="2.5" step="0.1"><span id="vm-x-v">0.0</span></div>
            <div class="cust-row"><span>OFFSET Y</span><input type="range" id="vm-y" min="-2" max="2" step="0.1"><span id="vm-y-v">0.0</span></div>
            <div class="cust-row"><span>OFFSET Z</span><input type="range" id="vm-z" min="-2" max="2" step="0.1"><span id="vm-z-v">0.0</span></div>
          </div>
        </div>

        <!-- TAB 3: CONTROLS & KEYBINDINGS -->
        <div id="tab-controls" class="cust-tab-content" role="tabpanel" style="display: none;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <span id="ctrl-rebind-status" style="font-size: 11px; color: #94a3b8;">Click any action to rebind. Press Escape to cancel.</span>
            <button type="button" class="cust-btn" id="ctrl-reset-binds">RESET DEFAULTS</button>
          </div>
          <div id="ctrl-bindings-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px;">
            ${Object.entries(DEFAULT_KEY_BINDINGS)
              .map(
                ([action, code]) =>
                  `<div class="cust-row"><span>${action.toUpperCase()}</span><button type="button" class="cust-btn ctrl-bind-btn" data-bind-action="${action}">${code}</button></div>`
              )
              .join('')}
          </div>
        </div>

        <!-- TAB 4: VIDEO & PVS CULLING -->
        <div id="tab-video" class="cust-tab-content" role="tabpanel" style="display: none;">
          <div style="display: flex; flex-direction: column; gap: 10px; font-size: 12px;">
            <div class="cust-row">
              <span>RENDER QUALITY</span>
              <select id="vid-quality" style="background: #11141a; border: 1px solid rgba(255,255,255,0.2); color: #fff; padding: 5px 10px; border-radius: 4px;">
                <option value="AUTO">AUTO</option>
                <option value="POTATO">POTATO</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
            </div>
            <div class="cust-row">
              <span>PVS OCCLUSION CULLING</span>
              <input type="checkbox" id="vid-pvs-toggle" checked style="width: 18px; height: 18px; cursor: pointer;">
            </div>
            <div class="cust-row">
              <span>ACTIVE GPU / ADAPTER</span>
              <span id="vid-gpu-diag" style="color: #68a8e8; font-weight: 600;">Inspecting...</span>
            </div>
          </div>
        </div>

        <!-- TAB 5: AUDIO, RADAR & HUD HUE -->
        <div id="tab-audio" class="cust-tab-content" role="tabpanel" style="display: none;">
          <div style="display: flex; flex-direction: column; gap: 10px; font-size: 12px;">
            <div class="cust-row"><span>MASTER VOLUME</span><input type="range" id="aud-master" min="0" max="1" step="0.02"><span id="aud-master-v">85%</span></div>
            <div class="cust-row"><span>EFFECTS VOLUME</span><input type="range" id="aud-sfx" min="0" max="1" step="0.02"><span id="aud-sfx-v">100%</span></div>
            <div class="cust-row"><span>MUSIC KIT VOLUME</span><input type="range" id="aud-music" min="0" max="1" step="0.02"><span id="aud-music-v">25%</span></div>
            <div class="cust-row">
              <span>MUSIC KIT (115 CS2 KITS)</span>
              <div style="display:flex;gap:6px;align-items:center;">
                <select id="aud-musickit-select" style="background: #11141a; border: 1px solid rgba(59,158,255,0.4); color: #fff; padding: 4px 8px; border-radius: 4px; font-size: 12px; min-width: 210px;">
                  <option value="valve_cs2_01">Valve, Counter-Strike 2 (Default)</option>
                </select>
                <button type="button" class="cust-btn" id="aud-musickit-preview">PREVIEW</button>
              </div>
            </div>
            <div class="cust-row"><span>HUD ACCENT HUE</span><input type="range" id="aud-hud-hue" min="0" max="360" step="1"><span id="aud-hud-hue-v">198°</span></div>
            <div class="cust-row"><span>RADAR ZOOM</span><input type="range" id="aud-radar-zoom" min="0.4" max="1.2" step="0.05"><span id="aud-radar-zoom-v">0.70</span></div>
            <div class="cust-row"><span>RADAR ROTATES WITH VIEW</span><input type="checkbox" id="aud-radar-rot" checked style="width:18px;height:18px;cursor:pointer;"></div>
            <div class="cust-row"><span>AUTO BUNNYHOP (SANDBOX/CASUAL)</span><input type="checkbox" id="aud-autobhop" style="width:18px;height:18px;cursor:pointer;"></div>
          </div>
        </div>

        <!-- WEAPON LAB (embedded inside Sandbox & Lab below for backward compatibility) -->
        <div id="tab-weapons" class="cust-tab-content" style="display: none;">
          <div style="margin-bottom: 14px; display: flex; gap: 8px;">
            <select id="cust-wp-select" style="background: #11141a; border: 1px solid rgba(255,255,255,0.2); color: #fff; padding: 6px 12px; border-radius: 4px; font-size: 13px; flex: 1;">
              ${Object.values(WEAPONS)
                .filter((w) => w.category !== 'grenade' && w.category !== 'shield')
                .map((w) => `<option value="${w.id}">${w.name} (${w.category.toUpperCase()})</option>`)
                .join('')}
            </select>
            <button class="cust-btn" id="cust-wp-reset">RESET DEFAULTS</button>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px;">
            <div class="cust-row"><span>DAMAGE</span><input type="number" id="wp-dmg" min="1" max="500" style="width: 70px;"></div>
            <div class="cust-row"><span>RATE OF FIRE (RPM)</span><input type="number" id="wp-rpm" min="20" max="2000" style="width: 70px;"></div>
            <div class="cust-row"><span>MAGAZINE SIZE</span><input type="number" id="wp-mag" min="1" max="200" style="width: 70px;"></div>
            <div class="cust-row"><span>RELOAD TIME (S)</span><input type="number" id="wp-reload" min="0.2" max="10" step="0.1" style="width: 70px;"></div>
            <div class="cust-row"><span>MOVE SPEED (M/S)</span><input type="number" id="wp-speed" min="1.5" max="10" step="0.1" style="width: 70px;"></div>
            <div class="cust-row"><span>ARMOR PENETRATION</span><input type="number" id="wp-pen" min="0" max="1" step="0.01" style="width: 70px;"></div>
          </div>
        </div>

        <!-- TAB 3: CS2 ARMORY (ALL 22 KNIVES, 85 OPERATORS, STATTRAK MODULE) -->
        <div id="tab-armory" class="cust-tab-content" style="display: none;">
          <div style="display: flex; flex-direction: column; gap: 14px; font-size: 12px;">
            <div class="cust-row">
              <div>
                <div style="font-weight: 700; color: #f8fafc;">EQUIPPED KNIFE MODEL (${KUTUZA_KNIFE_CATALOG.length} CS2 KNIVES)</div>
                <div style="font-size: 11px; color: #8892a0;">Hot-swaps first-person knife geometry & authentic CS2 deploy/inspect audio</div>
              </div>
              <select id="armory-knife-select" style="background: #11141a; border: 1px solid rgba(59,158,255,0.4); color: #fff; padding: 6px 10px; border-radius: 4px; font-size: 12px; min-width: 240px;">
                ${KUTUZA_KNIFE_CATALOG.map((k) => `<option value="${k.id}">${k.label}</option>`).join('')}
              </select>
            </div>

            <div class="cust-row">
              <div>
                <div style="font-weight: 700; color: #68a8e8;">VANGUARD (CT) AGENT (${KUTUZA_OPERATOR_POOLS.Vanguard.length} OPERATORS)</div>
                <div style="font-size: 11px; color: #8892a0;">Used in Buy Menu 3D showcase and Vanguard deployment</div>
              </div>
              <select id="armory-ct-agent" style="background: #11141a; border: 1px solid rgba(104,168,232,0.4); color: #fff; padding: 6px 10px; border-radius: 4px; font-size: 12px; min-width: 240px;">
                ${KUTUZA_OPERATOR_POOLS.Vanguard.map((id) => `<option value="${id}">${formatKutuzaOperatorLabel(id)}</option>`).join('')}
              </select>
            </div>

            <div class="cust-row">
              <div>
                <div style="font-weight: 700; color: #e8b85a;">SYNDICATE (T) AGENT (${KUTUZA_OPERATOR_POOLS.Syndicate.length} OPERATORS)</div>
                <div style="font-size: 11px; color: #8892a0;">Used in Buy Menu 3D showcase and Syndicate deployment</div>
              </div>
              <select id="armory-t-agent" style="background: #11141a; border: 1px solid rgba(232,184,90,0.4); color: #fff; padding: 6px 10px; border-radius: 4px; font-size: 12px; min-width: 240px;">
                ${KUTUZA_OPERATOR_POOLS.Syndicate.map((id) => `<option value="${id}">${formatKutuzaOperatorLabel(id)}</option>`).join('')}
              </select>
            </div>

            <div class="cust-row">
              <div>
                <div style="font-weight: 700; color: #ff8c38;">STATTRAK™ KILL COUNTER MODULE</div>
                <div style="font-size: 11px; color: #8892a0;">Mounts the 3D StatTrak™ LED counter onto first-person firearms</div>
              </div>
              <input type="checkbox" id="armory-stattrak-toggle" style="width: 18px; height: 18px; cursor: pointer;">
            </div>

            <div class="cust-row">
              <div>
                <div style="font-weight: 700; color: #38bdf8;">CS2 GLOVES & AGENT SLEEVES (10 FAMILIES · 587 SKINS)</div>
                <div style="font-size: 11px; color: #8892a0;">Replaces first-person gloves with native CS2 Source 2 glove meshes</div>
              </div>
              <select id="armory-glove-select" style="background: #11141a; border: 1px solid rgba(56,189,248,0.4); color: #fff; padding: 6px 10px; border-radius: 4px; font-size: 12px; min-width: 240px;">
                <option value="">Agent Default Sleeves & Gloves</option>
                ${CS2GO_GLOVE_FAMILIES.map((g) => `<option value="${g.defaultPaintId}">${g.name}</option>`).join('')}
              </select>
            </div>

            <div class="cust-row" style="flex-direction: column; align-items: stretch; gap: 8px; margin-top: 4px; border-color: rgba(228,174,57,0.35);">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-weight: 700; color: #e4ae39;">WEAPON FINISH STUDIO (2,005 SKINS · WEAR · SEED)</span>
                <span id="armory-skin-backend" style="font-size: 10px; color: #38bdf8;">WEBGL2 PROCEDURAL</span>
              </div>
              <input type="search" id="armory-skin-search" placeholder="Search all 2,005 CS2 skins (Dragon Lore, Fade, Asiimov...)" style="background: #0d1016; border: 1px solid rgba(255,255,255,0.2); color: #fff; padding: 5px 10px; border-radius: 4px; font-size: 12px;">
              <div style="display:flex;gap:8px;align-items:center;">
                <select id="armory-skin-select" style="flex:1; background: #11141a; border: 1px solid rgba(228,174,57,0.4); color: #fff; padding: 6px 10px; border-radius: 4px; font-size: 12px;">
                  <option value="">Factory Standard (Stock PBR)</option>
                </select>
                <button type="button" class="cust-btn" id="armory-skin-apply">APPLY FINISH</button>
                <button type="button" class="cust-btn" id="armory-skin-reset">RESET</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:center;">
                <label style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span>WEAR <small id="armory-skin-cond" style="color:#00ff88;">Factory New (0.01)</small></span>
                  <input type="range" id="armory-skin-wear" min="0" max="1" step="0.005" value="0.01">
                </label>
                <label style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span>PATTERN SEED</span>
                  <div style="display:flex;gap:4px;">
                    <input type="number" id="armory-skin-seed" min="0" max="1000" value="1" style="width:64px;">
                    <button type="button" class="cust-btn" id="armory-skin-rng">🎲</button>
                  </div>
                </label>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:center;margin-top:4px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);">
                <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;">
                  <span style="color:#94a3b8;font-weight:700;">NAME TAG (MAX 20 CHARS)</span>
                  <input type="text" id="armory-nametag-input" maxlength="20" placeholder='e.g. "Sovereign // Ace"' style="background:#0d1016;border:1px solid rgba(255,255,255,0.2);color:#fff;padding:5px 8px;border-radius:4px;font-size:12px;">
                </label>
                <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;">
                  <span style="color:#38bdf8;font-weight:700;">WEAPON CHARM (PENDULUM)</span>
                  <select id="armory-charm-select" style="background:#11141a;border:1px solid rgba(56,189,248,0.4);color:#fff;padding:5px 8px;border-radius:4px;font-size:12px;">
                    <option value="">None Detached</option>
                    <option value="tactical_charm_gold">Austin Gold CNC Dogtag</option>
                    <option value="tactical_charm_titanium">Garam Titanium Keychain</option>
                    <option value="tactical_charm_obsidian">Sovereign Obsidian Charm</option>
                    <option value="tactical_charm_carbon">Vanguard Carbon Tag</option>
                  </select>
                </label>
              </div>

              <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:11px;font-weight:700;color:#fbbf24;">5-SLOT STICKER CRAFTER (SLOT / POS / ROT / SCRAPE)</span>
                  <span id="armory-sticker-count" style="font-size:10px;color:#94a3b8;">0 / 5 PLACED</span>
                </div>
                <div style="display:grid;grid-template-columns:80px 1fr auto auto;gap:6px;align-items:center;">
                  <select id="armory-sticker-slot" style="background:#11141a;border:1px solid rgba(255,255,255,0.2);color:#fff;padding:4px 6px;border-radius:4px;font-size:11px;">
                    <option value="0">Slot 1</option>
                    <option value="1">Slot 2</option>
                    <option value="2">Slot 3</option>
                    <option value="3">Slot 4</option>
                    <option value="4">Slot 5</option>
                  </select>
                  <select id="armory-sticker-id" style="background:#11141a;border:1px solid rgba(255,255,255,0.2);color:#fff;padding:4px 6px;border-radius:4px;font-size:11px;">
                    <option value="sticker_crown_foil">Crown (Foil)</option>
                    <option value="sticker_titan_holo">Titan (Holo)</option>
                    <option value="sticker_ibuypower_holo">iBUYPOWER (Holo)</option>
                    <option value="sticker_navi_holo">NAVI Copenhagen (Holo)</option>
                    <option value="sticker_vitality_gold">Team Vitality (Gold)</option>
                    <option value="sticker_faze_glitter">FaZe Clan (Glitter)</option>
                    <option value="sticker_headshot_guarantee">Headshot Guarantee</option>
                  </select>
                  <button type="button" class="cust-btn" id="armory-sticker-place">STAMP SLOT</button>
                  <button type="button" class="cust-btn" id="armory-sticker-clear">CLEAR ALL</button>
                </div>
                <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;font-size:10px;color:#94a3b8;">
                  <label>U <input type="range" id="armory-sticker-u" min="-0.4" max="0.4" step="0.02" value="0"></label>
                  <label>V <input type="range" id="armory-sticker-v" min="-0.4" max="0.4" step="0.02" value="0"></label>
                  <label>ROT° <input type="range" id="armory-sticker-rot" min="0" max="360" step="5" value="0"></label>
                  <label>SCRAPE <input type="range" id="armory-sticker-scrape" min="0" max="1" step="0.05" value="0"></label>
                </div>
              </div>

              <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);">
                <span style="font-size:11px;font-weight:700;color:#38bdf8;">CS2 INSPECT LINK / !GEN CRAFTER</span>
                <div style="display:flex;gap:6px;align-items:center;">
                  <input type="text" id="armory-inspect-input" placeholder="steam://rungame/730/... or !gen 7 490 661 0.035" style="flex:1;background:#0d1016;border:1px solid rgba(56,189,248,0.35);color:#f8fafc;padding:5px 8px;border-radius:4px;font-size:11px;font-family:monospace;">
                  <button type="button" class="cust-btn" id="armory-inspect-import">IMPORT</button>
                  <button type="button" class="cust-btn" id="armory-inspect-copy">COPY LINK</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 4: SANDBOX PRACTICE -->
        <div id="tab-sandbox" class="cust-tab-content" style="display: none;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px;">
            <button class="cust-toggle-card" id="sb-cash">
              <div style="font-weight: 700; color: #00ff88;">+ $16,000 CASH</div>
              <div style="font-size: 11px; color: #8892a0;">Max competitive requisitions</div>
            </button>
            <button class="cust-toggle-card" id="sb-ammo">
              <div style="font-weight: 700; color: #3b9eff;">INFINITE AMMO: OFF</div>
              <div style="font-size: 11px; color: #8892a0;">Never deplete magazine</div>
            </button>
            <button class="cust-toggle-card" id="sb-impacts">
              <div style="font-weight: 700; color: #ffaa00;">SHOW IMPACTS: OFF</div>
              <div style="font-size: 11px; color: #8892a0;">sv_showimpacts 3D raycast markers</div>
            </button>
            <button class="cust-toggle-card" id="sb-freeze">
              <div style="font-weight: 700; color: #ff334b;">FREEZE BOTS: OFF</div>
              <div style="font-size: 11px; color: #8892a0;">Halt all AI movement & fire</div>
            </button>
            <button class="cust-toggle-card" id="sb-wireframes">
              <div style="font-weight: 700; color: #ffaa00;">SHOW HITBOXES: OFF</div>
              <div style="font-size: 11px; color: #8892a0;">5-Zone skeletal bounds</div>
            </button>
            <button class="cust-toggle-card" id="sb-respawn">
              <div style="font-weight: 700; color: #fff;">RESPAWN ALL BOTS</div>
              <div style="font-size: 11px; color: #8892a0;">Reset 5v5 rosters to spawn coordinates</div>
            </button>
          </div>
        </div>
      </div>
    `;

    // Inject styles
    const style = document.createElement('style');
    style.innerHTML = `
      .cust-tab-btn {
        padding: 8px 16px;
        background: none;
        border: none;
        border-bottom: 2px solid transparent;
        color: #8892a0;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 1px;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .cust-tab-btn.active {
        color: #3b9eff;
        border-bottom-color: #3b9eff;
      }
      .cust-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        background: rgba(255,255,255,0.03);
        padding: 6px 12px;
        border-radius: 4px;
        border: 1px solid rgba(255,255,255,0.06);
      }
      .cust-btn {
        padding: 6px 14px;
        background: rgba(59, 158, 255, 0.2);
        border: 1px solid #3b9eff;
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        border-radius: 4px;
        cursor: pointer;
      }
      .cust-btn:hover { background: #3b9eff; }
      .cust-toggle-card {
        background: rgba(255,255,255,0.04);
        border: 1px solid rgba(255,255,255,0.1);
        padding: 14px;
        border-radius: 6px;
        cursor: pointer;
        text-align: left;
        transition: all 0.15s ease;
      }
      .cust-toggle-card:hover {
        background: rgba(255,255,255,0.08);
      }
    `;
    document.head.appendChild(style);

    return el;
  }

  private bindExtendedSettingsTabs(): void {
    // 1. Viewmodel Tab
    const vmFov = this.modal.querySelector('#vm-fov') as HTMLInputElement | null;
    const vmX = this.modal.querySelector('#vm-x') as HTMLInputElement | null;
    const vmY = this.modal.querySelector('#vm-y') as HTMLInputElement | null;
    const vmZ = this.modal.querySelector('#vm-z') as HTMLInputElement | null;
    const syncVmOutputs = () => {
      const s = settingsStore.settings;
      if (vmFov) vmFov.value = String(s.viewmodelFov);
      if (vmX) vmX.value = String(s.viewmodelOffsetX);
      if (vmY) vmY.value = String(s.viewmodelOffsetY);
      if (vmZ) vmZ.value = String(s.viewmodelOffsetZ);
      const setOut = (id: string, txt: string) => {
        const node = this.modal.querySelector(id);
        if (node) node.textContent = txt;
      };
      setOut('#vm-fov-v', `${Math.round(s.viewmodelFov)}°`);
      setOut('#vm-x-v', s.viewmodelOffsetX.toFixed(1));
      setOut('#vm-y-v', s.viewmodelOffsetY.toFixed(1));
      setOut('#vm-z-v', s.viewmodelOffsetZ.toFixed(1));
    };
    const emitVm = () => {
      const s = settingsStore.settings;
      this.callbacks.onViewmodelChanged?.({
        viewmodelFov: s.viewmodelFov,
        viewmodelOffsetX: s.viewmodelOffsetX,
        viewmodelOffsetY: s.viewmodelOffsetY,
        viewmodelOffsetZ: s.viewmodelOffsetZ,
        viewmodelPreset: s.viewmodelPreset,
      });
    };
    syncVmOutputs();
    vmFov?.addEventListener('input', () => {
      settingsStore.update('viewmodelFov', parseFloat(vmFov.value) || 60);
      syncVmOutputs();
      emitVm();
    });
    vmX?.addEventListener('input', () => {
      settingsStore.update('viewmodelOffsetX', parseFloat(vmX.value) || 0);
      syncVmOutputs();
      emitVm();
    });
    vmY?.addEventListener('input', () => {
      settingsStore.update('viewmodelOffsetY', parseFloat(vmY.value) || 0);
      syncVmOutputs();
      emitVm();
    });
    vmZ?.addEventListener('input', () => {
      settingsStore.update('viewmodelOffsetZ', parseFloat(vmZ.value) || 0);
      syncVmOutputs();
      emitVm();
    });
    const VM_PRESETS: Record<'Desktop' | 'Couch' | 'Classic', [number, number, number, number]> = {
      Desktop: [60, 0, 0, 0],
      Couch: [54, 0, -0.5, 1.0],
      Classic: [68, 2.5, 0, -1.5],
    };
    this.modal.querySelectorAll<HTMLButtonElement>('.vm-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as 'Desktop' | 'Couch' | 'Classic';
        const tuple = VM_PRESETS[preset];
        if (!tuple) return;
        settingsStore.update('viewmodelPreset', preset);
        settingsStore.update('viewmodelFov', tuple[0]);
        settingsStore.update('viewmodelOffsetX', tuple[1]);
        settingsStore.update('viewmodelOffsetY', tuple[2]);
        settingsStore.update('viewmodelOffsetZ', tuple[3]);
        syncVmOutputs();
        emitVm();
        this.showStatusToast(`VIEWMODEL PRESET: ${preset.toUpperCase()}`);
      });
    });

    // 2. Controls Keybindings Tab
    let listeningBtn: HTMLButtonElement | null = null;
    const statusEl = this.modal.querySelector('#ctrl-rebind-status') as HTMLElement | null;
    const renderBindings = () => {
      const map = settingsStore.settings.keyBindings || DEFAULT_KEY_BINDINGS;
      this.modal.querySelectorAll<HTMLButtonElement>('.ctrl-bind-btn').forEach((btn) => {
        const act = btn.dataset.bindAction || '';
        btn.textContent = btn === listeningBtn ? 'PRESS KEY...' : map[act] || DEFAULT_KEY_BINDINGS[act] || '—';
      });
    };
    renderBindings();
    this.modal.querySelectorAll<HTMLButtonElement>('.ctrl-bind-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        listeningBtn = btn;
        if (statusEl) statusEl.textContent = `Listening for ${btn.dataset.bindAction?.toUpperCase()}... Escape cancels.`;
        renderBindings();
      });
    });
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'keydown',
        (ev) => {
          if (!listeningBtn) return;
          if (!this.isOpen) {
            listeningBtn = null;
            renderBindings();
            return;
          }
          ev.preventDefault();
          ev.stopPropagation();
          if (ev.code === 'Escape') {
            listeningBtn = null;
            if (statusEl) statusEl.textContent = 'Binding unchanged.';
            renderBindings();
            return;
          }
          if (ev.metaKey || ev.code === 'F5' || ev.code === 'F12') {
            if (statusEl) statusEl.textContent = 'Reserved browser key — choose another.';
            return;
          }
          const action = listeningBtn.dataset.bindAction!;
          const next = { ...(settingsStore.settings.keyBindings || DEFAULT_KEY_BINDINGS) };
          const dup = Object.entries(next).find(([k, v]) => k !== action && v === ev.code);
          if (dup) {
            if (statusEl) statusEl.textContent = `${ev.code} already bound to ${dup[0].toUpperCase()}.`;
            return;
          }
          next[action] = ev.code;
          settingsStore.update('keyBindings', next);
          this.callbacks.onKeyBindingsChanged?.(next);
          listeningBtn = null;
          if (statusEl) statusEl.textContent = `Bound ${action.toUpperCase()} -> ${ev.code}`;
          renderBindings();
        },
        true
      );
    }
    this.modal.querySelector('#ctrl-reset-binds')?.addEventListener('click', () => {
      const next = { ...DEFAULT_KEY_BINDINGS };
      settingsStore.update('keyBindings', next);
      this.callbacks.onKeyBindingsChanged?.(next);
      listeningBtn = null;
      renderBindings();
      this.showStatusToast('DEFAULT KEYBINDINGS RESTORED');
    });

    // 3. Video & PVS Diagnostics Tab
    const vidQual = this.modal.querySelector('#vid-quality') as HTMLSelectElement | null;
    const vidPvs = this.modal.querySelector('#vid-pvs-toggle') as HTMLInputElement | null;
    const gpuEl = this.modal.querySelector('#vid-gpu-diag') as HTMLElement | null;
    if (vidQual) {
      vidQual.value = settingsStore.settings.graphicsQuality;
      vidQual.addEventListener('change', () => {
        const q = vidQual.value as GraphicsQuality;
        settingsStore.update('graphicsQuality', q);
        this.callbacks.onGraphicsChanged?.(q, settingsStore.settings.occlusionCulling);
      });
    }
    if (vidPvs) {
      vidPvs.checked = settingsStore.settings.occlusionCulling;
      vidPvs.addEventListener('change', () => {
        settingsStore.update('occlusionCulling', vidPvs.checked);
        this.callbacks.onGraphicsChanged?.(settingsStore.settings.graphicsQuality, vidPvs.checked);
      });
    }
    if (gpuEl) {
      const diag = inspectRendererDiagnostics(this.callbacks.getRendererContext?.() ?? null);
      gpuEl.textContent = diag.software ? `${diag.name} (SOFTWARE)` : diag.name;
      gpuEl.style.color = diag.software ? '#ffaa00' : '#00ff88';
    }

    // 4. Audio, Radar & HUD Hue Tab
    const audMaster = this.modal.querySelector('#aud-master') as HTMLInputElement | null;
    const audSfx = this.modal.querySelector('#aud-sfx') as HTMLInputElement | null;
    const audMusic = this.modal.querySelector('#aud-music') as HTMLInputElement | null;
    const audHue = this.modal.querySelector('#aud-hud-hue') as HTMLInputElement | null;
    const audZoom = this.modal.querySelector('#aud-radar-zoom') as HTMLInputElement | null;
    const audRot = this.modal.querySelector('#aud-radar-rot') as HTMLInputElement | null;
    const audBhop = this.modal.querySelector('#aud-autobhop') as HTMLInputElement | null;

    const syncAudioUi = () => {
      const s = settingsStore.settings;
      if (audMaster) audMaster.value = String(s.masterVolume);
      if (audSfx) audSfx.value = String(s.sfxVolume);
      if (audMusic) audMusic.value = String(s.musicVolume);
      if (audHue) audHue.value = String(s.hudHue);
      if (audZoom) audZoom.value = String(s.radarZoom);
      if (audRot) audRot.checked = s.radarRotate;
      if (audBhop) audBhop.checked = s.autoBunnyhop;
      const setOut = (id: string, txt: string) => {
        const node = this.modal.querySelector(id);
        if (node) node.textContent = txt;
      };
      setOut('#aud-master-v', `${Math.round(s.masterVolume * 100)}%`);
      setOut('#aud-sfx-v', `${Math.round(s.sfxVolume * 100)}%`);
      setOut('#aud-music-v', `${Math.round(s.musicVolume * 100)}%`);
      setOut('#aud-hud-hue-v', `${Math.round(s.hudHue)}°`);
      setOut('#aud-radar-zoom-v', s.radarZoom.toFixed(2));
    };
    const emitAudio = () => {
      const s = settingsStore.settings;
      this.callbacks.onAudioHudChanged?.({
        masterVolume: s.masterVolume,
        effectsVolume: s.sfxVolume,
        musicVolume: s.musicVolume,
        hudHue: s.hudHue,
        radarRotate: s.radarRotate,
        radarZoom: s.radarZoom,
        autoBunnyhop: s.autoBunnyhop,
      });
    };
    syncAudioUi();
    audMaster?.addEventListener('input', () => {
      settingsStore.update('masterVolume', parseFloat(audMaster.value));
      syncAudioUi();
      emitAudio();
    });
    audSfx?.addEventListener('input', () => {
      settingsStore.update('sfxVolume', parseFloat(audSfx.value));
      syncAudioUi();
      emitAudio();
    });
    audMusic?.addEventListener('input', () => {
      settingsStore.update('musicVolume', parseFloat(audMusic.value));
      syncAudioUi();
      emitAudio();
    });
    audHue?.addEventListener('input', () => {
      settingsStore.update('hudHue', parseFloat(audHue.value));
      syncAudioUi();
      emitAudio();
    });
    audZoom?.addEventListener('input', () => {
      settingsStore.update('radarZoom', parseFloat(audZoom.value));
      syncAudioUi();
      emitAudio();
    });
    audRot?.addEventListener('change', () => {
      settingsStore.update('radarRotate', audRot.checked);
      emitAudio();
    });
    audBhop?.addEventListener('change', () => {
      settingsStore.update('autoBunnyhop', audBhop.checked);
      emitAudio();
    });

    // 5. P4 Armory Finish / Wear / Pattern Seed / Gloves / 115 Music Kits Controls
    const musicSel = this.modal.querySelector('#aud-musickit-select') as HTMLSelectElement | null;
    if (musicSel) {
      musicSel.value = settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
      void loadCs2goMusicKitCatalog().then((raw) => {
        const kits = Array.isArray(raw)
          ? raw
          : Array.isArray((raw as unknown as { kits?: typeof raw })?.kits)
            ? (raw as unknown as { kits: typeof raw }).kits
            : [];
        for (const kit of kits) {
          if (musicSel.querySelector(`option[value="${kit.id}"]`)) continue;
          const opt = document.createElement('option');
          opt.value = kit.id;
          opt.textContent = kit.name || kit.id;
          musicSel.appendChild(opt);
        }
        musicSel.value = settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
      });
      musicSel.addEventListener('change', () => {
        settingsStore.update('preferredMusicKit', musicSel.value);
        this.callbacks.onMusicKitChanged?.(musicSel.value);
        this.showStatusToast(`MUSIC KIT: ${musicSel.selectedOptions[0]?.textContent || musicSel.value}`);
      });
    }
    this.modal.querySelector('#aud-musickit-preview')?.addEventListener('click', () => {
      const kitId = musicSel?.value || settingsStore.settings.preferredMusicKit || 'valve_cs2_01';
      this.callbacks.onPreviewMusicKit?.(kitId);
    });

    const gloveSel = this.modal.querySelector('#armory-glove-select') as HTMLSelectElement | null;
    if (gloveSel) {
      gloveSel.value = settingsStore.settings.preferredGloveId || '';
      void loadCs2goGloveCatalog().then((gloves) => {
        for (const g of gloves.slice(0, 200)) {
          if (gloveSel.querySelector(`option[value="${g.id}"]`)) continue;
          const opt = document.createElement('option');
          opt.value = g.id;
          opt.textContent = g.name;
          gloveSel.appendChild(opt);
        }
        gloveSel.value = settingsStore.settings.preferredGloveId || '';
      });
      gloveSel.addEventListener('change', () => {
        settingsStore.update('preferredGloveId', gloveSel.value);
        this.callbacks.onGloveChanged?.(gloveSel.value);
        this.showStatusToast(`GLOVES: ${gloveSel.selectedOptions[0]?.textContent || 'Default'}`);
      });
    }

    const skinSearch = this.modal.querySelector('#armory-skin-search') as HTMLInputElement | null;
    const skinSel = this.modal.querySelector('#armory-skin-select') as HTMLSelectElement | null;
    const skinWear = this.modal.querySelector('#armory-skin-wear') as HTMLInputElement | null;
    const skinSeed = this.modal.querySelector('#armory-skin-seed') as HTMLInputElement | null;
    const skinCond = this.modal.querySelector('#armory-skin-cond') as HTMLElement | null;
    const skinBackend = this.modal.querySelector('#armory-skin-backend') as HTMLElement | null;
    if (skinBackend) {
      skinBackend.textContent = SkinBaker.getInstance().supportsWebGpu()
        ? 'WEBGPU WGSL / WEBGL2 READY'
        : 'WEBGL2 PROCEDURAL BAKER';
    }
    const updateWearBadge = () => {
      const w = parseFloat(skinWear?.value || '0.01') || 0.01;
      if (skinCond) skinCond.textContent = `${wearConditionLabel(w)} (${w.toFixed(2)})`;
    };
    updateWearBadge();
    skinWear?.addEventListener('input', updateWearBadge);
    this.modal.querySelector('#armory-skin-rng')?.addEventListener('click', () => {
      if (skinSeed) skinSeed.value = String(Math.floor(Math.random() * 1001));
    });
    if (skinSel) {
      const populateSkins = (filterText: string) => {
        const q = filterText.trim().toLowerCase();
        const catalog = SkinBaker.getInstance().getLoadedCatalog();
        const matches = (q
          ? catalog.filter((e) => e.name.toLowerCase().includes(q) || e.rarity.toLowerCase().includes(q))
          : catalog
        ).slice(0, 150);
        const cur = skinSel.value;
        skinSel.innerHTML = '<option value="">Factory Standard (Stock PBR)</option>';
        for (const entry of matches) {
          const opt = document.createElement('option');
          opt.value = entry.id;
          opt.textContent = `${entry.name} (${entry.rarity})`;
          skinSel.appendChild(opt);
        }
        if (cur) skinSel.value = cur;
      };
      void SkinBaker.getInstance()
        .loadCatalog()
        .then(() => populateSkins(''));
      skinSearch?.addEventListener('input', () => populateSkins(skinSearch.value));
    }
    const buildSkinSelection = (
      activeId: string,
      overrideStickers?: StickerSlotPlacement[]
    ): {
      id: string;
      wear: number;
      seed: number;
      stickers?: StickerSlotPlacement[];
      nameTag?: string;
    } | null => {
      const id = skinSel?.value || '';
      const wear = parseFloat(skinWear?.value || '0.01') || 0.01;
      const seed = parseInt(skinSeed?.value || '1', 10) || 1;
      const nameInput = this.modal.querySelector('#armory-nametag-input') as HTMLInputElement | null;
      const nameTag = sanitizeNameTag(nameInput?.value || '');
      const existing = settingsStore.settings.equippedSkins[activeId];
      const stickers = overrideStickers ?? existing?.stickers;
      if (!id && !nameTag && (!stickers || stickers.length === 0)) return null;
      return {
        id: id || 'stock_tactical',
        wear,
        seed,
        ...(nameTag ? { nameTag } : {}),
        ...(stickers && stickers.length > 0 ? { stickers: stickers.map((s) => ({ ...s })) } : {}),
      };
    };

    const updateStickerBadge = (activeId: string) => {
      const countEl = this.modal.querySelector('#armory-sticker-count');
      if (!countEl) return;
      const placed = settingsStore.settings.equippedSkins[activeId]?.stickers?.length ?? 0;
      countEl.textContent = `${placed} / 5 PLACED`;
    };
    updateStickerBadge(this.callbacks.getActiveWeaponId?.() || 'garam-47');

    this.modal.querySelector('#armory-skin-apply')?.addEventListener('click', () => {
      const activeId = this.callbacks.getActiveWeaponId?.() || 'garam-47';
      const selection = buildSkinSelection(activeId);
      if (!selection) {
        this.callbacks.onSkinChanged?.(activeId, null);
        this.showStatusToast(`RESTORED STOCK ${activeId.toUpperCase()}`);
        return;
      }
      const nextMap = { ...settingsStore.settings.equippedSkins, [activeId]: selection };
      settingsStore.update('equippedSkins', nextMap);
      this.callbacks.onSkinChanged?.(activeId, selection);
      updateStickerBadge(activeId);
      this.showStatusToast(`EQUIPPED ${skinSel?.selectedOptions[0]?.textContent || selection.id}`);
    });

    this.modal.querySelector('#armory-skin-reset')?.addEventListener('click', () => {
      const activeId = this.callbacks.getActiveWeaponId?.() || 'garam-47';
      const nextMap = { ...settingsStore.settings.equippedSkins };
      delete nextMap[activeId];
      settingsStore.update('equippedSkins', nextMap);
      if (skinSel) skinSel.value = '';
      const nameInput = this.modal.querySelector('#armory-nametag-input') as HTMLInputElement | null;
      if (nameInput) nameInput.value = '';
      this.callbacks.onSkinChanged?.(activeId, null);
      updateStickerBadge(activeId);
      this.showStatusToast(`CLEARED FINISH ON ${activeId.toUpperCase()}`);
    });

    this.modal.querySelector('#armory-sticker-place')?.addEventListener('click', () => {
      const activeId = this.callbacks.getActiveWeaponId?.() || 'garam-47';
      const slotSel = this.modal.querySelector('#armory-sticker-slot') as HTMLSelectElement | null;
      const stickerSel = this.modal.querySelector('#armory-sticker-id') as HTMLSelectElement | null;
      const uEl = this.modal.querySelector('#armory-sticker-u') as HTMLInputElement | null;
      const vEl = this.modal.querySelector('#armory-sticker-v') as HTMLInputElement | null;
      const rotEl = this.modal.querySelector('#armory-sticker-rot') as HTMLInputElement | null;
      const scrapeEl = this.modal.querySelector('#armory-sticker-scrape') as HTMLInputElement | null;
      const slot = Math.max(0, Math.min(4, parseInt(slotSel?.value || '0', 10) || 0)) as 0 | 1 | 2 | 3 | 4;
      const stickerId = stickerSel?.value || 'sticker_crown_foil';
      const prev = settingsStore.settings.equippedSkins[activeId]?.stickers ?? [];
      const nextStickers: StickerSlotPlacement[] = prev.filter((s) => s.slot !== slot);
      nextStickers.push({
        slot,
        stickerId,
        u: parseFloat(uEl?.value || '0') || 0,
        v: parseFloat(vEl?.value || '0') || 0,
        rotationDeg: parseFloat(rotEl?.value || '0') || 0,
        scrape: parseFloat(scrapeEl?.value || '0') || 0,
      });
      nextStickers.sort((a, b) => a.slot - b.slot);
      const selection = buildSkinSelection(activeId, nextStickers)!;
      settingsStore.update('equippedSkins', { ...settingsStore.settings.equippedSkins, [activeId]: selection });
      this.callbacks.onSkinChanged?.(activeId, selection);
      updateStickerBadge(activeId);
      this.showStatusToast(`STAMPED STICKER SLOT ${slot + 1}`);
    });

    this.modal.querySelector('#armory-sticker-clear')?.addEventListener('click', () => {
      const activeId = this.callbacks.getActiveWeaponId?.() || 'garam-47';
      const selection = buildSkinSelection(activeId, []);
      const nextMap = { ...settingsStore.settings.equippedSkins };
      if (selection) {
        delete selection.stickers;
        nextMap[activeId] = selection;
      } else {
        delete nextMap[activeId];
      }
      settingsStore.update('equippedSkins', nextMap);
      this.callbacks.onSkinChanged?.(activeId, selection);
      updateStickerBadge(activeId);
      this.showStatusToast(`CLEARED STICKERS ON ${activeId.toUpperCase()}`);
    });

    this.modal.querySelector('#armory-inspect-import')?.addEventListener('click', () => {
      const inspectInput = this.modal.querySelector('#armory-inspect-input') as HTMLInputElement | null;
      const decoded = decodeCs2InspectLink(inspectInput?.value || '');
      if (!decoded) {
        this.showStatusToast('INVALID CS2 INSPECT LINK OR !GEN', true);
        return;
      }
      const catalog = SkinBaker.getInstance().getLoadedCatalog();
      const matched =
        catalog.find((c) => c.weapon === decoded.defindex && c.paint === decoded.paintindex) ??
        catalog.find((c) => c.paint === decoded.paintindex);
      const skinId = matched?.id ?? `${decoded.defindex}_${decoded.paintindex}`;
      if (skinSel) {
        if (!Array.from(skinSel.options).some((o) => o.value === skinId)) {
          const opt = document.createElement('option');
          opt.value = skinId;
          opt.textContent = matched ? `${matched.name} (${matched.rarity})` : `Inspect Paint #${decoded.paintindex}`;
          skinSel.appendChild(opt);
        }
        skinSel.value = skinId;
      }
      if (skinWear) {
        skinWear.value = decoded.paintwear.toFixed(3);
        updateWearBadge();
      }
      if (skinSeed) skinSeed.value = String(decoded.paintseed);
      const nameInput = this.modal.querySelector('#armory-nametag-input') as HTMLInputElement | null;
      if (nameInput && decoded.customName) nameInput.value = decoded.customName;

      const importedStickers: StickerSlotPlacement[] = decoded.stickers.slice(0, 5).map((s) => ({
        slot: Math.max(0, Math.min(4, s.slot)) as 0 | 1 | 2 | 3 | 4,
        stickerId: `sticker_${s.stickerId}`,
        u: s.offsetX ?? 0,
        v: s.offsetY ?? 0,
        rotationDeg: s.rotation ?? 0,
        scrape: s.wear,
      }));
      const targetWeapon = decoded.weaponId || this.callbacks.getActiveWeaponId?.() || 'garam-47';
      const selection = {
        id: skinId,
        wear: decoded.paintwear,
        seed: decoded.paintseed,
        ...(decoded.customName ? { nameTag: sanitizeNameTag(decoded.customName) } : {}),
        ...(importedStickers.length > 0 ? { stickers: importedStickers } : {}),
      };
      settingsStore.update('equippedSkins', {
        ...settingsStore.settings.equippedSkins,
        [targetWeapon]: selection,
      });
      this.callbacks.onSkinChanged?.(targetWeapon, selection);
      updateStickerBadge(targetWeapon);
      this.showStatusToast(`IMPORTED ${targetWeapon.toUpperCase()} (${decoded.paintwear.toFixed(3)})`);
    });

    this.modal.querySelector('#armory-inspect-copy')?.addEventListener('click', () => {
      const activeId = this.callbacks.getActiveWeaponId?.() || 'garam-47';
      const cur = buildSkinSelection(activeId);
      const parts = (cur?.id || '').split('_');
      const paintIdx = parts.length >= 2 && Number.isFinite(Number(parts[1])) ? Number(parts[1]) : 279;
      const link = encodeCs2InspectLink({
        weaponId: activeId,
        defindex: WEAPON_ID_TO_DEFINDEX[activeId] ?? 7,
        paintindex: paintIdx,
        paintseed: cur?.seed ?? 1,
        paintwear: cur?.wear ?? 0.01,
        statTrak: settingsStore.settings.statTrakEnabled,
        customName: cur?.nameTag,
        stickers: (cur?.stickers ?? []).map((s, idx) => ({
          slot: s.slot ?? idx,
          stickerId: 500 + idx,
          wear: s.scrape ?? 0,
          rotation: s.rotationDeg ?? 0,
          offsetX: s.u ?? 0,
          offsetY: s.v ?? 0,
        })),
      });
      const inspectInput = this.modal.querySelector('#armory-inspect-input') as HTMLInputElement | null;
      if (inspectInput) inspectInput.value = link;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(link).catch(() => {});
      }
      this.showStatusToast('COPIED CS2 INSPECT LINK');
    });
  }

  private showStatusToast(message: string, isError = false): void {
    const toast = this.modal.querySelector('#cust-status-toast') as HTMLElement | null;
    if (!toast) return;
    toast.textContent = message;
    toast.style.color = isError ? '#ff4455' : '#00ff88';
    toast.style.opacity = '1';
    setTimeout(() => {
      toast.style.opacity = '0';
    }, 2200);
  }

  private bindEvents(): void {
    // Close button
    this.modal.querySelector('#cust-close-btn')?.addEventListener('click', () => this.toggle(false));

    // ARIA Tab switching + Left/Right/Home/End keyboard navigation
    const tabBtns = Array.from(this.modal.querySelectorAll<HTMLButtonElement>('.cust-tab-btn'));
    const activateTab = (btn: HTMLButtonElement) => {
      tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
        b.tabIndex = active ? 0 : -1;
      });
      const targetId = btn.getAttribute('data-tab');
      this.modal.querySelectorAll('.cust-tab-content').forEach((c) => {
        const showWeaponsWithSandbox = targetId === 'tab-sandbox' && c.id === 'tab-weapons';
        (c as HTMLElement).style.display = c.id === targetId || showWeaponsWithSandbox ? 'block' : 'none';
      });
    };
    tabBtns.forEach((btn, index) => {
      btn.addEventListener('click', () => activateTab(btn));
      btn.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const nextIdx =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? tabBtns.length - 1
              : (index + (e.key === 'ArrowRight' ? 1 : -1) + tabBtns.length) % tabBtns.length;
        const nextBtn = tabBtns[nextIdx];
        activateTab(nextBtn);
        nextBtn.focus();
      });
    });

    this.bindExtendedSettingsTabs();

    // Crosshair inputs
    const lenInput = this.modal.querySelector('#ch-len') as HTMLInputElement;
    const thickInput = this.modal.querySelector('#ch-thick') as HTMLInputElement;
    const gapInput = this.modal.querySelector('#ch-gap') as HTMLInputElement;
    const colorInput = this.modal.querySelector('#ch-color') as HTMLInputElement;
    const dotInput = this.modal.querySelector('#ch-dot') as HTMLInputElement;
    const outlineInput = this.modal.querySelector('#ch-outline') as HTMLInputElement;
    const dynInput = this.modal.querySelector('#ch-dyn') as HTMLInputElement;

    const syncCrosshairInputs = (cfg: CrosshairConfig) => {
      lenInput.value = cfg.length.toString();
      thickInput.value = cfg.thickness.toString();
      gapInput.value = cfg.gap.toString();
      colorInput.value = cfg.color;
      dotInput.checked = cfg.centerDot;
      outlineInput.checked = cfg.outline;
      dynInput.checked = cfg.dynamicSpread;
      this.modal.querySelector('#ch-len-v')!.textContent = cfg.length.toString();
      this.modal.querySelector('#ch-thick-v')!.textContent = cfg.thickness.toString();
      this.modal.querySelector('#ch-gap-v')!.textContent = cfg.gap.toString();
    };

    syncCrosshairInputs(settingsStore.settings.crosshair);

    const onChUpdate = () => {
      const ch = settingsStore.settings.crosshair;
      ch.length = Math.max(2, Math.min(20, parseInt(lenInput.value, 10) || 8));
      ch.thickness = Math.max(1, Math.min(6, parseInt(thickInput.value, 10) || 2));
      ch.gap = Math.max(0, Math.min(16, parseInt(gapInput.value, 10) || 4));
      ch.color = colorInput.value || '#00ff66';
      ch.centerDot = dotInput.checked;
      ch.outline = outlineInput.checked;
      ch.dynamicSpread = dynInput.checked;

      this.modal.querySelector('#ch-len-v')!.textContent = ch.length.toString();
      this.modal.querySelector('#ch-thick-v')!.textContent = ch.thickness.toString();
      this.modal.querySelector('#ch-gap-v')!.textContent = ch.gap.toString();

      settingsStore.update('crosshair', ch);
      this.callbacks.onCrosshairChanged(ch);
      this.renderCrosshairPreview();
    };

    const followInput = this.modal.querySelector('#ch-follow') as HTMLInputElement | null;
    if (followInput) {
      followInput.checked = !!settingsStore.settings.followRecoil;
      followInput.addEventListener('change', () => {
        settingsStore.update('followRecoil', followInput.checked);
        this.callbacks.onToggleFollowRecoil?.(followInput.checked);
      });
    }

    [lenInput, thickInput, gapInput, colorInput, dotInput, outlineInput, dynInput].forEach((el) => {
      el.addEventListener('input', onChUpdate);
    });

    // Copy CS2 Crosshair Share Code
    this.modal.querySelector('#cust-ch-copy-code')?.addEventListener('click', () => {
      const ch = settingsStore.settings.crosshair;
      const code = encodeCrosshairShareCode({
        length: ch.length,
        thickness: ch.thickness,
        gap: ch.gap,
        centerDot: ch.centerDot,
        outline: ch.outline,
        dynamicSpread: ch.dynamicSpread,
        color: ch.color,
      });
      const input = this.modal.querySelector('#cust-ch-share-input') as HTMLInputElement | null;
      if (input) input.value = code;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(code).catch(() => {});
      }
      this.showStatusToast(`COPIED SHARE CODE: ${code}`);
    });

    // Import CS2 Crosshair Share Code
    this.modal.querySelector('#cust-ch-import-code')?.addEventListener('click', () => {
      const input = this.modal.querySelector('#cust-ch-share-input') as HTMLInputElement | null;
      const decoded = decodeCrosshairShareCode(input?.value || '');
      if (!decoded) {
        this.showStatusToast('INVALID CS2 SHARE CODE', true);
        return;
      }
      const nextCh: CrosshairConfig = {
        length: decoded.length,
        thickness: decoded.thickness,
        gap: decoded.gap,
        color: decoded.color,
        centerDot: decoded.centerDot,
        outline: decoded.outline,
        dynamicSpread: decoded.dynamicSpread,
      };
      settingsStore.update('crosshair', nextCh);
      syncCrosshairInputs(nextCh);
      this.callbacks.onCrosshairChanged(nextCh);
      this.renderCrosshairPreview();
      this.showStatusToast('IMPORTED CS2 CROSSHAIR SHARE CODE');
    });

    // Copy JSON (non-blocking inline toast, no window.alert)
    this.modal.querySelector('#cust-ch-export')?.addEventListener('click', () => {
      const json = JSON.stringify(settingsStore.settings.crosshair, null, 2);
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard
          .writeText(json)
          .then(() => this.showStatusToast('CROSSHAIR JSON COPIED'))
          .catch(() => this.showStatusToast('CLIPBOARD BLOCKED BY BROWSER', true));
      } else {
        this.showStatusToast('CLIPBOARD UNAVAILABLE', true);
      }
    });

    // Reset Crosshair to Competitive Defaults
    this.modal.querySelector('#cust-ch-reset')?.addEventListener('click', () => {
      const defaults: CrosshairConfig = {
        length: 8,
        thickness: 2,
        gap: 4,
        color: '#00ff66',
        centerDot: false,
        outline: true,
        dynamicSpread: true,
      };
      settingsStore.update('crosshair', defaults);
      syncCrosshairInputs(defaults);
      if (followInput) {
        followInput.checked = false;
        settingsStore.update('followRecoil', false);
        this.callbacks.onToggleFollowRecoil?.(false);
      }
      this.callbacks.onCrosshairChanged(defaults);
      this.renderCrosshairPreview();
      this.showStatusToast('CROSSHAIR RESET TO DEFAULTS');
    });

    // Weapon select
    const wpSelect = this.modal.querySelector('#cust-wp-select') as HTMLSelectElement;
    const populateWeaponFields = (wpId: string) => {
      const base = this.originalWeapons[wpId] || WEAPONS[wpId];
      if (!base) return;
      const override = settingsStore.sandboxWeaponOverrides[wpId] || {};
      const def = { ...base, ...override };
      (this.modal.querySelector('#wp-dmg') as HTMLInputElement).value = def.damage.toString();
      (this.modal.querySelector('#wp-rpm') as HTMLInputElement).value = def.fireRateRpm.toString();
      (this.modal.querySelector('#wp-mag') as HTMLInputElement).value = def.magCapacity.toString();
      (this.modal.querySelector('#wp-reload') as HTMLInputElement).value = def.reloadTime.toString();
      (this.modal.querySelector('#wp-speed') as HTMLInputElement).value = def.movementSpeed.toString();
      (this.modal.querySelector('#wp-pen') as HTMLInputElement).value = def.armorPenetration.toString();
    };

    wpSelect.addEventListener('change', () => populateWeaponFields(wpSelect.value));
    populateWeaponFields('garam-47');

    const updateWpField = (
      field: 'damage' | 'fireRateRpm' | 'magCapacity' | 'reloadTime' | 'movementSpeed' | 'armorPenetration',
      rawVal: number,
      min: number,
      max: number,
      inputEl: HTMLInputElement
    ) => {
      const wpId = wpSelect.value;
      if (!Number.isFinite(rawVal)) {
        populateWeaponFields(wpId);
        this.showStatusToast('INVALID NUMERIC OVERRIDE', true);
        return;
      }
      const clamped = Math.max(min, Math.min(max, rawVal));
      inputEl.value = clamped.toString();
      if (!settingsStore.sandboxWeaponOverrides[wpId]) {
        settingsStore.sandboxWeaponOverrides[wpId] = {};
      }
      settingsStore.sandboxWeaponOverrides[wpId]![field] = clamped;
      this.showStatusToast(`UPDATED ${field.toUpperCase()}`);
    };

    this.modal.querySelector('#wp-dmg')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      updateWpField('damage', parseFloat(input.value), 1, 500, input);
    });
    this.modal.querySelector('#wp-rpm')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      updateWpField('fireRateRpm', parseFloat(input.value), 20, 2000, input);
    });
    this.modal.querySelector('#wp-mag')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      updateWpField('magCapacity', parseInt(input.value, 10), 1, 200, input);
    });
    this.modal.querySelector('#wp-reload')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      updateWpField('reloadTime', parseFloat(input.value), 0.2, 10, input);
    });
    this.modal.querySelector('#wp-speed')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      updateWpField('movementSpeed', parseFloat(input.value), 1.5, 10, input);
    });
    this.modal.querySelector('#wp-pen')?.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      updateWpField('armorPenetration', parseFloat(input.value), 0, 1, input);
    });

    // Reset weapon
    this.modal.querySelector('#cust-wp-reset')?.addEventListener('click', () => {
      const wpId = wpSelect.value;
      delete settingsStore.sandboxWeaponOverrides[wpId];
      populateWeaponFields(wpId);
      this.showStatusToast('WEAPON STATS RESET');
    });

    // Sandbox buttons
    this.modal.querySelector('#sb-cash')?.addEventListener('click', () => this.callbacks.onGrantCash());
    this.modal.querySelector('#sb-ammo')?.addEventListener('click', () => {
      this.infiniteAmmo = !this.infiniteAmmo;
      const el = this.modal.querySelector('#sb-ammo div:first-child')!;
      el.textContent = `INFINITE AMMO: ${this.infiniteAmmo ? 'ON' : 'OFF'}`;
      this.callbacks.onToggleInfiniteAmmo(this.infiniteAmmo);
    });
    this.modal.querySelector('#sb-impacts')?.addEventListener('click', () => {
      this.showImpacts = !this.showImpacts;
      const el = this.modal.querySelector('#sb-impacts div:first-child')!;
      el.textContent = `SHOW IMPACTS: ${this.showImpacts ? 'ON' : 'OFF'}`;
      this.callbacks.onToggleShowImpacts(this.showImpacts);
    });
    this.modal.querySelector('#sb-freeze')?.addEventListener('click', () => {
      this.freezeBots = !this.freezeBots;
      const el = this.modal.querySelector('#sb-freeze div:first-child')!;
      el.textContent = `FREEZE BOTS: ${this.freezeBots ? 'ON' : 'OFF'}`;
      this.callbacks.onToggleFreezeBots(this.freezeBots);
    });
    this.modal.querySelector('#sb-wireframes')?.addEventListener('click', () => {
      this.showHitboxes = !this.showHitboxes;
      settingsStore.update('showHitboxes', this.showHitboxes);
      const el = this.modal.querySelector('#sb-wireframes div:first-child')!;
      el.textContent = `SHOW HITBOXES: ${this.showHitboxes ? 'ON' : 'OFF'}`;
      this.callbacks.onToggleHitboxes?.(this.showHitboxes);
    });
    this.modal.querySelector('#sb-respawn')?.addEventListener('click', () => this.callbacks.onRespawnBots());

    // CS2 Armory controls (22 knives, 36 CT agents, 49 T agents, StatTrak toggle)
    const knifeSel = this.modal.querySelector('#armory-knife-select') as HTMLSelectElement | null;
    if (knifeSel) {
      knifeSel.value = settingsStore.settings.preferredKnifeId || 'karambit';
      knifeSel.addEventListener('change', () => {
        settingsStore.update('preferredKnifeId', knifeSel.value);
        this.callbacks.onKnifeChanged?.(knifeSel.value);
        this.showStatusToast(`EQUIPPED KNIFE: ${knifeSel.options[knifeSel.selectedIndex]?.text || knifeSel.value}`);
      });
    }

    const ctAgentSel = this.modal.querySelector('#armory-ct-agent') as HTMLSelectElement | null;
    if (ctAgentSel) {
      ctAgentSel.value = settingsStore.settings.preferredAgentVanguard || 'ct_sas_ctm_sas';
      ctAgentSel.addEventListener('change', () => {
        settingsStore.update('preferredAgentVanguard', ctAgentSel.value);
        this.callbacks.onAgentChanged?.('Vanguard', ctAgentSel.value);
        this.showStatusToast(`VANGUARD AGENT UPDATED`);
      });
    }

    const tAgentSel = this.modal.querySelector('#armory-t-agent') as HTMLSelectElement | null;
    if (tAgentSel) {
      tAgentSel.value = settingsStore.settings.preferredAgentSyndicate || 't_phoenix_tm_phoenix';
      tAgentSel.addEventListener('change', () => {
        settingsStore.update('preferredAgentSyndicate', tAgentSel.value);
        this.callbacks.onAgentChanged?.('Syndicate', tAgentSel.value);
        this.showStatusToast(`SYNDICATE AGENT UPDATED`);
      });
    }

    const statTrakCheck = this.modal.querySelector('#armory-stattrak-toggle') as HTMLInputElement | null;
    if (statTrakCheck) {
      statTrakCheck.checked = settingsStore.settings.statTrakEnabled !== false;
      statTrakCheck.addEventListener('change', () => {
        settingsStore.update('statTrakEnabled', statTrakCheck.checked);
        this.callbacks.onStatTrakChanged?.(statTrakCheck.checked);
        this.showStatusToast(`STATTRAK MODULE: ${statTrakCheck.checked ? 'ENABLED' : 'HIDDEN'}`);
      });
    }

    const charmSel = this.modal.querySelector('#armory-charm-select') as HTMLSelectElement | null;
    if (charmSel) {
      charmSel.value = settingsStore.settings.equippedCharmId || '';
      charmSel.addEventListener('change', () => {
        const nextCharm = charmSel.value || null;
        settingsStore.update('equippedCharmId', nextCharm);
        this.callbacks.onCharmChanged?.(nextCharm);
        this.showStatusToast(
          nextCharm ? `EQUIPPED CHARM: ${charmSel.selectedOptions[0]?.textContent || nextCharm}` : 'DETACHED WEAPON CHARM'
        );
      });
    }
  }

  private renderCrosshairPreview(): void {
    const canvas = this.modal.querySelector('#cust-ch-canvas') as HTMLCanvasElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle background grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 20) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 20) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    const ch = settingsStore.settings.crosshair;
    const len = ch.length;
    const thick = ch.thickness;
    const gap = ch.gap;

    if (ch.outline) {
      ctx.fillStyle = '#000000';
      // Outline around 4 bars
      ctx.fillRect(cx - (thick / 2) - 1, cy - gap - len - 1, thick + 2, len + 2);
      ctx.fillRect(cx - (thick / 2) - 1, cy + gap - 1, thick + 2, len + 2);
      ctx.fillRect(cx - gap - len - 1, cy - (thick / 2) - 1, len + 2, thick + 2);
      ctx.fillRect(cx + gap - 1, cy - (thick / 2) - 1, len + 2, thick + 2);
    }

    ctx.fillStyle = ch.color;
    ctx.fillRect(cx - (thick / 2), cy - gap - len, thick, len);
    ctx.fillRect(cx - (thick / 2), cy + gap, thick, len);
    ctx.fillRect(cx - gap - len, cy - (thick / 2), len, thick);
    ctx.fillRect(cx + gap, cy - (thick / 2), len, thick);

    if (ch.centerDot) {
      if (ch.outline) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(cx - (thick / 2) - 1, cy - (thick / 2) - 1, thick + 2, thick + 2);
      }
      ctx.fillStyle = ch.color;
      ctx.fillRect(cx - (thick / 2), cy - (thick / 2), thick, thick);
    }
  }

  public toggle(force?: boolean): void {
    this.isOpen = force !== undefined ? force : !this.isOpen;
    this.modal.style.display = this.isOpen ? 'flex' : 'none';
    if (!this.isOpen) {
      this.callbacks.onExit();
    }
  }
}
