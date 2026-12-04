import {
  PlayerInput,
  computeSubtickFraction,
  type SubtickActionType,
  type SubtickEvent,
} from '@garam/shared';
import { settingsStore } from './SettingsStore.js';

export type GameUIState =
  | 'PLAYING'
  | 'BUY_MENU'
  | 'SCOREBOARD'
  | 'SETTINGS'
  | 'PAUSED'
  | 'TEAM_CHAT'
  | 'GAME_OVER';

export interface InputCallbacks {
  onFireDown: () => void;
  onFireUp: () => void;
  onAltFire: () => void;
  onReload: () => void;
  onQuickSwitch: () => void;
  onCycleWeapon?: (dir: 1 | -1) => void;
  onSlotSelect: (slot: 1 | 2 | 3 | 4 | 5) => void;
  onToggleBuyMenu: () => void;
  onBuyItem?: (itemKey: number) => void;
  onBuyMenuEscape?: () => boolean;
  onInteractDown: () => void; // E key for plant / defuse
  onInteractUp: () => void;
  onPracticeToggle: () => void; // P key for $16K dev test
  onRethrowLastGrenade?: () => void; // Shift+P for sv_rethrow_last_grenade
  onInspectWeapon?: () => void; // F key for inspect
  onDropWeapon?: () => void; // G key for drop weapon
  onUtilityQuickSelect?: (type: 'smoke' | 'flash' | 'he' | 'molotov') => void;
  onToggleCustomizer?: () => void; // F2 key for live customizer lab
  onAutoBuy?: () => void; // F1 key
  onRebuy?: () => void; // F4 key
  onToggleRadioMenu?: () => void; // K key or Shift+H
  onSwitchHands?: () => void; // H key (CS2 switchhands)
  onTacticalPing?: () => void; // Middle Mouse / AltLeft
  onToggleRadarOverview?: () => void; // M key (radar overview)
  onCycleRadarZoom?: () => void; // Radar zoom step
  onRadioCommand?: (num: number) => void; // Digit 0-9 when radio menu is open
  onSprayLogo?: () => void; // T key
  onToggleNightVision?: () => void; // N key
  onBuyAmmo?: (kind: 'primary' | 'secondary') => void; // Comma / Period
  onCycleSpectatorMode?: () => void; // Space while spectating
  onOpenTeamChat?: () => void; // U key
  onCancelTeamChat?: () => void; // Escape while typing team chat
  onToggleConsole?: () => void; // ~ / Backquote key
  onConsoleBindTrigger?: (keyCode: string) => boolean;
  onToggleSpectatorXray?: () => void; // X while spectating
  onToggleGrenadeFollow?: () => void; // Alt while spectating
  onToggleBroadcastHud?: () => void; // O while spectating
  isVoteOpen?: () => boolean;
  onVoteCast?: (vote: 'yes' | 'no') => void;
  isRadioMenuOpen?: () => boolean;
  isSpectating?: () => boolean;
}

// Source engine standard m_yaw: 0.022 degrees per mouse count
const SOURCE_M_YAW_RAD = 0.022 * (Math.PI / 180);

export class InputManager {
  public input: PlayerInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    crouch: false,
    walk: false,
    yaw: 0,
    pitch: 0,
  };

  public mouseDeltaX = 0;
  public mouseDeltaY = 0;
  public isLocked = false;
  public uiState: GameUIState = 'PAUSED';
  public isInteracting = false; // E key hold

  // Source-calibrated mouse sensitivity
  public mouseSensitivity = SOURCE_M_YAW_RAD * 2.2;

  // Jump buffer (100ms window) + CS2 Jump-Throw timestamp tracking
  private jumpBufferRemaining = 0;
  private spaceKeyHeld = false;
  public lastJumpTimeMs = 0;
  public mouseLeftHeld = false;
  public mouseRightHeld = false;

  // Sub-tick event queue relative to last 128Hz tick boundary
  public lastTickTimestampMs = typeof performance !== 'undefined' ? performance.now() : 0;
  private subtickQueue: SubtickEvent[] = [];

  // Lock acquisition frame guard (filters first 2 frame spike deltas)
  private lockAcquiredFrames = 0;

  private canvas: HTMLCanvasElement;
  private blocker: HTMLElement;
  private callbacks: InputCallbacks;

  constructor(canvas: HTMLCanvasElement, blocker: HTMLElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.blocker = blocker;
    this.callbacks = callbacks;

    this.bindEvents();
  }

  public matchesBinding(code: string, action: string, fallback: string): boolean {
    const bound = settingsStore.settings.keyBindings?.[action] || fallback;
    return code === bound;
  }

  public resetMovementInputs(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.crouch = false;
    this.input.walk = false;
    this.spaceKeyHeld = false;
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.jumpBufferRemaining = 0;
    this.subtickQueue.length = 0;
  }

  public recordSubtickEvent(action: SubtickActionType, pressed: boolean): void {
    if (this.subtickQueue.length >= 16) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : this.lastTickTimestampMs;
    const fraction = computeSubtickFraction(nowMs, this.lastTickTimestampMs, (1 / 128) * 1000);
    this.subtickQueue.push({
      action,
      pressed,
      fraction,
      yaw: this.input.yaw,
      pitch: this.input.pitch,
    });
  }

  public consumeSubtickEvents(nowMs?: number): SubtickEvent[] {
    this.lastTickTimestampMs = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : 0);
    if (this.subtickQueue.length === 0) return [];
    const drained = this.subtickQueue.slice();
    this.subtickQueue.length = 0;
    return drained;
  }

  public isDualMouseHeld(): boolean {
    return this.mouseLeftHeld && this.mouseRightHeld;
  }

  public isJumpThrowWindowActive(windowMs = 115): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    return this.lastJumpTimeMs > 0 && nowMs - this.lastJumpTimeMs <= windowMs;
  }

  public update(dt: number, isGrounded: boolean): void {
    if (settingsStore.settings.autoBunnyhop && this.spaceKeyHeld && isGrounded) {
      this.input.jump = true;
      return;
    }
    if (this.jumpBufferRemaining > 0) {
      this.jumpBufferRemaining -= dt;
      if (isGrounded) {
        this.input.jump = true;
        this.jumpBufferRemaining = 0;
      }
    } else if (!this.spaceKeyHeld) {
      this.input.jump = false;
    }
  }

  private bindEvents(): void {
    // PointerLock is requested explicitly via #spawn-btn (Deploy / Resume) so
    // clicking or dragging on the Main Menu 3D turntable or tabs never hijacks pointer lock.

    // PointerLock state synchronization
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.canvas;
      const overlay = document.getElementById('ui-overlay');

      if (this.isLocked) {
        this.uiState = 'PLAYING';
        this.lockAcquiredFrames = 2; // Filter first 2 frames after lock acquisition
        this.blocker.style.display = 'none';
        if (overlay) overlay.style.display = 'block';
        document.body.dataset.state = 'playing';
      } else {
        this.resetMovementInputs();
        if (this.uiState === 'TEAM_CHAT') {
          if (overlay) overlay.style.display = 'block';
          return;
        }
        if (overlay) overlay.style.display = 'none';
        if (this.uiState === 'PLAYING') {
          this.uiState = 'PAUSED';
          this.blocker.style.display = 'flex';
          document.body.dataset.state = 'paused';
        }
      }
    });

    // Window blur safety: release all keys
    window.addEventListener('blur', () => {
      this.resetMovementInputs();
    });

    // Raw mouse movement with delta spike filtering
    window.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;

      // Filter transient pointer lock re-centering jump
      if (this.lockAcquiredFrames > 0) {
        this.lockAcquiredFrames--;
        return;
      }

      // Filter extreme browser mouse teleport spikes (> 350px per event)
      if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) {
        return;
      }

      this.mouseDeltaX = e.movementX;
      this.mouseDeltaY = e.movementY;

      this.input.yaw -= e.movementX * this.mouseSensitivity;
      this.input.pitch -= e.movementY * this.mouseSensitivity;

      // Pitch clamping (-88 deg to +88 deg)
      const maxPitch = (Math.PI / 2) - 0.02;
      this.input.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.input.pitch));
    });

    const isEditableElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    window.addEventListener('keydown', (e) => {
      const targetEl = e.target instanceof HTMLElement ? e.target : null;
      if (e.code === 'Backquote' && (!isEditableElement(e.target) || targetEl?.id === 'dev-console-input')) {
        if (e.repeat) return;
        e.preventDefault();
        this.callbacks.onToggleConsole?.();
        return;
      }

      // Never intercept typing inside callsign, server URL, or customizer form fields
      if (isEditableElement(e.target) && e.code !== 'Escape') {
        return;
      }

      if (this.uiState === 'PLAYING' && !e.repeat && this.callbacks.onConsoleBindTrigger?.(e.code)) {
        return;
      }

      if (this.uiState === 'GAME_OVER') {
        return;
      }

      // Panorama F1/F2 Vote Priority when an active vote prompt is on screen
      if (this.callbacks.isVoteOpen?.()) {
        if (e.code === 'F1') {
          if (e.repeat) return;
          e.preventDefault();
          this.callbacks.onVoteCast?.('yes');
          return;
        }
        if (e.code === 'F2') {
          if (e.repeat) return;
          e.preventDefault();
          this.callbacks.onVoteCast?.('no');
          return;
        }
      }

      // F1 Auto-Buy & F4 Re-Buy
      if (e.code === 'F1') {
        if (e.repeat) return;
        e.preventDefault();
        this.callbacks.onAutoBuy?.();
        return;
      }
      if (e.code === 'F4') {
        if (e.repeat) return;
        e.preventDefault();
        this.callbacks.onRebuy?.();
        return;
      }

      // F2 Sandbox Customizer
      if (e.code === 'F2') {
        if (e.repeat) return;
        e.preventDefault();
        this.callbacks.onToggleCustomizer?.();
        return;
      }

      // Practice Dev Toggle (P) or Rethrow Last Grenade (Shift+P)
      if (e.code === 'KeyP') {
        if (e.repeat) return;
        if (e.shiftKey) {
          this.callbacks.onRethrowLastGrenade?.();
        } else {
          this.callbacks.onPracticeToggle();
        }
        return;
      }

      // Switch Hands (H Key — CS2 switchhands) or Shift+H / K Key for Radio Comms Menu
      if (this.matchesBinding(e.code, 'switchHands', 'KeyH') && !e.shiftKey) {
        if (e.repeat) return;
        this.callbacks.onSwitchHands?.();
        return;
      }
      if (e.code === 'KeyK' || (e.code === 'KeyH' && e.shiftKey)) {
        if (e.repeat) return;
        this.callbacks.onToggleRadioMenu?.();
        return;
      }
      if (e.code === 'AltLeft' && this.uiState === 'PLAYING') {
        if (e.repeat) return;
        e.preventDefault();
        if (this.callbacks.isSpectating?.()) {
          this.callbacks.onToggleGrenadeFollow?.();
        } else {
          this.callbacks.onTacticalPing?.();
        }
        return;
      }

      if (e.code === 'KeyX' && this.uiState === 'PLAYING' && this.callbacks.isSpectating?.()) {
        if (e.repeat) return;
        this.callbacks.onToggleSpectatorXray?.();
        return;
      }

      if (e.code === 'KeyO' && this.uiState === 'PLAYING' && this.callbacks.isSpectating?.()) {
        if (e.repeat) return;
        this.callbacks.onToggleBroadcastHud?.();
        return;
      }

      // Radar Overview Toggle (M Key or bound radarOverview)
      if (this.matchesBinding(e.code, 'radarOverview', 'KeyM') && this.uiState === 'PLAYING') {
        if (e.repeat) return;
        this.callbacks.onToggleRadarOverview?.();
        return;
      }

      // If Radio Menu is open, Digit 0-9 issue tactical radio commands
      if (this.callbacks.isRadioMenuOpen?.()) {
        if ((e.code.startsWith('Digit') || e.code.startsWith('Numpad')) && !e.repeat) {
          const num = parseInt(e.code.replace('Digit', '').replace('Numpad', ''), 10);
          if (!Number.isNaN(num) && num >= 0 && num <= 9) {
            this.callbacks.onRadioCommand?.(num);
            return;
          }
        }
      }

      // Buy Menu (B Key or bound buy) — prevent modal stacking behind Lobby/Pause blocker
      if (this.matchesBinding(e.code, 'buy', 'KeyB')) {
        if (e.repeat) return;
        const blockerEl = typeof document !== 'undefined' ? document.getElementById('blocker') : null;
        const blockerVisible =
          blockerEl !== null &&
          typeof getComputedStyle === 'function' &&
          getComputedStyle(blockerEl).display !== 'none';
        if (blockerVisible && this.uiState !== 'BUY_MENU') return;
        this.callbacks.onToggleBuyMenu();
        return;
      }

      // If Buy Menu is open (both state AND visible DOM), Digit/Numpad 1-9 drive category/item buy
      const buyMenuEl = document.getElementById('buy-menu');
      const isBuyMenuOpen =
        this.uiState === 'BUY_MENU' ||
        (buyMenuEl !== null && getComputedStyle(buyMenuEl).display !== 'none');
      if (isBuyMenuOpen) {
        if ((e.code.startsWith('Digit') || e.code.startsWith('Numpad')) && !e.repeat) {
          const num = parseInt(e.code.replace('Digit', '').replace('Numpad', ''), 10);
          if (!Number.isNaN(num) && num >= 1 && num <= 9 && this.callbacks.onBuyItem) {
            this.callbacks.onBuyItem(num);
            return;
          }
        }
      }

      // Team Chat (U Key)
      if (e.code === 'KeyU') {
        if (e.repeat || this.uiState !== 'PLAYING') return;
        e.preventDefault();
        this.callbacks.onOpenTeamChat?.();
        return;
      }

      // Escape key handles closing modals cleanly
      if (e.code === 'Escape') {
        if (e.repeat) return;
        if (this.uiState === 'TEAM_CHAT') {
          e.preventDefault();
          this.callbacks.onCancelTeamChat?.();
          return;
        }
        if (this.callbacks.isRadioMenuOpen?.()) {
          this.callbacks.onToggleRadioMenu?.();
          return;
        }
        const custEl = document.getElementById('customizer-modal');
        if (custEl && getComputedStyle(custEl).display !== 'none') {
          this.callbacks.onToggleCustomizer?.();
          return;
        }
        if (isBuyMenuOpen) {
          if (this.callbacks.onBuyMenuEscape?.()) {
            return;
          }
          this.callbacks.onToggleBuyMenu();
          return;
        }
      }

      // Scoreboard (TAB or bound scoreboard)
      if (this.matchesBinding(e.code, 'scoreboard', 'Tab')) {
        e.preventDefault();
        const sb = document.getElementById('scoreboard-modal');
        if (sb) sb.style.display = 'block';
        return;
      }

      if (this.matchesBinding(e.code, 'interact', 'KeyE')) {
        if (!e.repeat) {
          this.isInteracting = true;
          this.callbacks.onInteractDown();
        }
        return;
      }

      // Space key: cycle spectator mode if spectating, otherwise 100ms Jump Buffer + Sub-Tick Event
      if (this.matchesBinding(e.code, 'jump', 'Space')) {
        if (!e.repeat) {
          if (this.callbacks.isSpectating?.()) {
            this.callbacks.onCycleSpectatorMode?.();
            return;
          }
          this.spaceKeyHeld = true;
          this.input.jump = true;
          this.jumpBufferRemaining = 0.10; // 100ms buffer
          this.lastJumpTimeMs = typeof performance !== 'undefined' ? performance.now() : 0;
          this.recordSubtickEvent('jump', true);
        }
        return;
      }

      const code = e.code;
      const key = e.key ? e.key.toLowerCase() : '';

      // Directional Movement: Rebindable W/A/S/D + Arrows + International & Cyrillic Layout mapping
      if (this.matchesBinding(code, 'forward', 'KeyW') || key === 'w' || key === 'ц' || code === 'ArrowUp') {
        if (!this.input.forward) this.recordSubtickEvent('forward', true);
        this.input.forward = true;
        return;
      }
      if (this.matchesBinding(code, 'backward', 'KeyS') || key === 's' || key === 'ы' || code === 'ArrowDown') {
        if (!this.input.backward) this.recordSubtickEvent('backward', true);
        this.input.backward = true;
        return;
      }
      if (this.matchesBinding(code, 'left', 'KeyA') || key === 'a' || key === 'ф' || code === 'ArrowLeft') {
        if (!this.input.left) this.recordSubtickEvent('left', true);
        this.input.left = true;
        return;
      }
      if (this.matchesBinding(code, 'right', 'KeyD') || key === 'd' || key === 'в' || code === 'ArrowRight') {
        if (!this.input.right) this.recordSubtickEvent('right', true);
        this.input.right = true;
        return;
      }

      if (this.matchesBinding(e.code, 'crouch', 'ControlLeft') || e.code === 'ControlRight') {
        if (!this.input.crouch) this.recordSubtickEvent('crouch', true);
        this.input.crouch = true;
        return;
      }
      if (this.matchesBinding(e.code, 'walk', 'ShiftLeft') || e.code === 'ShiftRight') {
        if (!this.input.walk) this.recordSubtickEvent('walk', true);
        this.input.walk = true;
        return;
      }

      // Suppress auto-repeat on discrete weapon/utility actions
      if (e.repeat) return;

      if (this.matchesBinding(e.code, 'reload', 'KeyR')) {
        this.callbacks.onReload();
        return;
      }
      if (this.matchesBinding(e.code, 'quickSwitch', 'KeyQ')) {
        this.callbacks.onQuickSwitch();
        return;
      }
      if (this.matchesBinding(e.code, 'inspect', 'KeyF')) {
        this.callbacks.onInspectWeapon?.();
        return;
      }
      if (this.matchesBinding(e.code, 'drop', 'KeyG')) {
        this.callbacks.onDropWeapon?.();
        return;
      }

      switch (e.code) {
        case 'KeyT': this.callbacks.onSprayLogo?.(); break;
        case 'KeyN': this.callbacks.onToggleNightVision?.(); break;
        case 'Comma': this.callbacks.onBuyAmmo?.('primary'); break;
        case 'Period': this.callbacks.onBuyAmmo?.('secondary'); break;
        case 'KeyZ': this.callbacks.onUtilityQuickSelect?.('smoke'); break;
        case 'KeyX': this.callbacks.onUtilityQuickSelect?.('flash'); break;
        case 'KeyC': this.callbacks.onUtilityQuickSelect?.('he'); break;
        case 'KeyV': this.callbacks.onUtilityQuickSelect?.('molotov'); break;
        case 'Digit1':
        case 'Numpad1': this.callbacks.onSlotSelect(1); break;
        case 'Digit2':
        case 'Numpad2': this.callbacks.onSlotSelect(2); break;
        case 'Digit3':
        case 'Numpad3': this.callbacks.onSlotSelect(3); break;
        case 'Digit4':
        case 'Numpad4': this.callbacks.onSlotSelect(4); break;
        case 'Digit5':
        case 'Numpad5': this.callbacks.onSlotSelect(5); break;
        default:
          if (e.key === '1') this.callbacks.onSlotSelect(1);
          else if (e.key === '2') this.callbacks.onSlotSelect(2);
          else if (e.key === '3') this.callbacks.onSlotSelect(3);
          else if (e.key === '4') this.callbacks.onSlotSelect(4);
          else if (e.key === '5') this.callbacks.onSlotSelect(5);
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      if (this.matchesBinding(e.code, 'scoreboard', 'Tab')) {
        const sb = document.getElementById('scoreboard-modal');
        if (sb) sb.style.display = 'none';
        return;
      }

      if (this.matchesBinding(e.code, 'interact', 'KeyE')) {
        this.isInteracting = false;
        this.callbacks.onInteractUp();
        return;
      }

      if (this.matchesBinding(e.code, 'jump', 'Space')) {
        this.spaceKeyHeld = false;
        this.recordSubtickEvent('jump', false);
        if (this.jumpBufferRemaining <= 0) {
          this.input.jump = false;
        }
        return;
      }

      const code = e.code;
      const key = e.key ? e.key.toLowerCase() : '';

      // Directional Movement Release
      if (this.matchesBinding(code, 'forward', 'KeyW') || key === 'w' || key === 'ц' || code === 'ArrowUp') {
        if (this.input.forward) this.recordSubtickEvent('forward', false);
        this.input.forward = false;
        return;
      }
      if (this.matchesBinding(code, 'backward', 'KeyS') || key === 's' || key === 'ы' || code === 'ArrowDown') {
        if (this.input.backward) this.recordSubtickEvent('backward', false);
        this.input.backward = false;
        return;
      }
      if (this.matchesBinding(code, 'left', 'KeyA') || key === 'a' || key === 'ф' || code === 'ArrowLeft') {
        if (this.input.left) this.recordSubtickEvent('left', false);
        this.input.left = false;
        return;
      }
      if (this.matchesBinding(code, 'right', 'KeyD') || key === 'd' || key === 'в' || code === 'ArrowRight') {
        if (this.input.right) this.recordSubtickEvent('right', false);
        this.input.right = false;
        return;
      }

      if (this.matchesBinding(e.code, 'crouch', 'ControlLeft') || e.code === 'ControlRight') {
        if (this.input.crouch) this.recordSubtickEvent('crouch', false);
        this.input.crouch = false;
        return;
      }
      if (this.matchesBinding(e.code, 'walk', 'ShiftLeft') || e.code === 'ShiftRight') {
        if (this.input.walk) this.recordSubtickEvent('walk', false);
        this.input.walk = false;
        return;
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this.isLocked) {
        if (e.button === 0) {
          this.mouseLeftHeld = true;
          this.recordSubtickEvent('fire', true);
          this.callbacks.onFireDown();
        } else if (e.button === 2) {
          this.mouseRightHeld = true;
          this.recordSubtickEvent('alt_fire', true);
          this.callbacks.onAltFire();
        } else if (e.button === 1) {
          e.preventDefault();
          this.callbacks.onTacticalPing?.();
        }
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseLeftHeld = false;
        this.recordSubtickEvent('fire', false);
        this.callbacks.onFireUp();
      } else if (e.button === 2) {
        this.mouseRightHeld = false;
        this.recordSubtickEvent('alt_fire', false);
      }
    });

    window.addEventListener('wheel', (e) => {
      if (!this.isLocked || this.uiState !== 'PLAYING') return;
      if (e.deltaY > 0) {
        if (this.callbacks.onCycleWeapon) this.callbacks.onCycleWeapon(1);
      } else if (e.deltaY < 0) {
        if (this.callbacks.onCycleWeapon) this.callbacks.onCycleWeapon(-1);
      }
    }, { passive: true });

    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /**
   * Requests pointer lock with unadjusted movement (raw input) with robust fallback
   * and catches unhandled promise rejections cleanly.
   */
  public requestPointerLock(): void {
    if (this.isLocked) return;

    const canvasWithOpts = this.canvas as HTMLCanvasElement & {
      requestPointerLock: (options?: { unadjustedMovement?: boolean }) => Promise<void> | void;
    };

    try {
      const promise = canvasWithOpts.requestPointerLock({ unadjustedMovement: true });
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          try {
            const fallback = this.canvas.requestPointerLock();
            if (fallback && typeof fallback.catch === 'function') {
              fallback.catch(() => {});
            }
          } catch {
            // Pointer lock unavailable (e.g. headless browser)
          }
        });
      }
    } catch {
      try {
        const fallback = this.canvas.requestPointerLock();
        if (fallback && typeof fallback.catch === 'function') {
          fallback.catch(() => {});
        }
      } catch {
        // Pointer lock unavailable
      }
    }
  }

  public exitPointerLock(): void {
    if (this.isLocked) {
      document.exitPointerLock();
    }
  }

  /**
   * Sets mouse sensitivity scaled to Source standard m_yaw
   * @param multiplier user sensitivity slider value (e.g. 2.2)
   */
  public setSensitivity(multiplier: number): void {
    this.mouseSensitivity = SOURCE_M_YAW_RAD * multiplier;
  }
}
