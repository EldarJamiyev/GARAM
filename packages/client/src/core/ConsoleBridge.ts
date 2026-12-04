import * as THREE from 'three';
import {
  ConVarRegistry,
  WEAPONS,
  decodeCrosshairShareCode,
  type ConVarValue,
  type MapBlockCollider,
} from '@garam/shared';
import { settingsStore } from './SettingsStore.js';
import { DevConsoleUI } from '../ui/DevConsoleUI.js';
import { PracticeSuite } from '../match/PracticeSuite.js';
import type { GameContext } from './GameEventWire.js';

const KEY_CODE_ALIASES: Readonly<Record<string, string>> = {
  v: 'KeyV',
  n: 'KeyN',
  c: 'KeyC',
  x: 'KeyX',
  z: 'KeyZ',
  p: 'KeyP',
  j: 'KeyJ',
  k: 'KeyK',
  l: 'KeyL',
  f5: 'F5',
  f6: 'F6',
  f7: 'F7',
  f8: 'F8',
};

function normalizeBindKeyToCode(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (KEY_CODE_ALIASES[lower]) return KEY_CODE_ALIASES[lower];
  if (/^[a-z]$/.test(lower)) return `Key${lower.toUpperCase()}`;
  if (/^[0-9]$/.test(lower)) return `Digit${lower}`;
  return raw;
}

function raycastAimSpot(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  blocks: readonly MapBlockCollider[],
  fallbackY: number,
  maxDist = 18
): THREE.Vector3 {
  let closestT = maxDist;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.material === 'GLASS') continue;
    let tmin = 0;
    let tmax = closestT;
    const minArr = [b.minX, b.minY, b.minZ];
    const maxArr = [b.maxX, b.maxY, b.maxZ];
    const oArr = [origin.x, origin.y, origin.z];
    const dArr = [dir.x, dir.y, dir.z];
    let hit = true;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(dArr[axis]) < 1e-6) {
        if (oArr[axis] < minArr[axis] || oArr[axis] > maxArr[axis]) {
          hit = false;
          break;
        }
      } else {
        let t1 = (minArr[axis] - oArr[axis]) / dArr[axis];
        let t2 = (maxArr[axis] - oArr[axis]) / dArr[axis];
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          hit = false;
          break;
        }
      }
    }
    if (hit && tmin > 0.25 && tmin < closestT) {
      closestT = tmin;
    }
  }
  const dist = Math.min(closestT, maxDist);
  const res = origin.clone().addScaledVector(dir, Math.max(1.8, dist - 0.55));
  res.y = Math.max(fallbackY, res.y - 0.8);
  return res;
}

export class ConsoleBridge {
  public readonly registry: ConVarRegistry;
  public readonly ui: DevConsoleUI;
  private ctx: GameContext;
  private autoexecExecuted = false;
  private suppressSettingsSync = false;

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    this.registry = new ConVarRegistry();
    this.hydrateFromSettings();
    this.registry.onConVarChange((name, val) => this.handleConVarChanged(name, val));
    this.ui = new DevConsoleUI(this.registry, {
      onCommandAction: (cmd, args) => this.handleAction(cmd, args),
      onClose: () => {
        if (this.ctx.inputManager && this.ctx.inputManager.uiState === 'SETTINGS') {
          this.ctx.inputManager.uiState = this.ctx.hasMatchStarted.value ? 'PLAYING' : 'PAUSED';
          document.body.dataset.state = this.ctx.hasMatchStarted.value ? 'playing' : 'paused';
        }
      },
    });
  }

  public hydrateFromSettings(): void {
    this.suppressSettingsSync = true;
    try {
      const s = settingsStore.settings;
      this.registry.set('sensitivity', s.mouseSensitivity, true);
      this.registry.set('zoom_sensitivity_ratio', s.scopedSensitivityMultiplier, true);
      this.registry.set('viewmodel_fov', s.viewmodelFov, true);
      this.registry.set('viewmodel_offset_x', s.viewmodelOffsetX, true);
      this.registry.set('viewmodel_offset_y', s.viewmodelOffsetY, true);
      this.registry.set('viewmodel_offset_z', s.viewmodelOffsetZ, true);
      this.registry.set('cl_righthand', s.rightHanded ? 1 : 0, true);
      this.registry.set('cl_crosshairsize', s.crosshair.length, true);
      this.registry.set('cl_crosshairthickness', s.crosshair.thickness, true);
      this.registry.set('cl_crosshairgap', s.crosshair.gap, true);
      this.registry.set('cl_crosshairdot', s.crosshair.centerDot ? 1 : 0, true);
      this.registry.set('cl_crosshair_recoil', s.followRecoil ? 1 : 0, true);
      this.registry.set('cl_hud_radar_scale', s.radarZoom, true);
      this.registry.setBinds(s.consoleBinds || {});
    } finally {
      this.suppressSettingsSync = false;
    }
  }

  public runAutoexecIfSaved(): void {
    if (this.autoexecExecuted) return;
    this.autoexecExecuted = true;
    const script = settingsStore.settings.autoexecScript?.trim();
    if (!script) return;
    const res = this.registry.executeScript(script, (cmd, args) => this.handleAction(cmd, args));
    for (const line of res) {
      this.ui.print(line.text, line.level);
    }
    this.ui.print('Executed saved autoexec.cfg on startup.', 'info');
  }

  public toggleConsole(force?: boolean): void {
    const next = force !== undefined ? force : !this.ui.isOpen;
    if (next && this.ctx.inputManager) {
      this.ctx.inputManager.uiState = 'SETTINGS';
      this.ctx.inputManager.exitPointerLock();
    }
    this.ui.toggle(next);
  }

  public handleBoundKey(keyCode: string): boolean {
    const binds = this.registry.getBinds();
    for (const [bindKey, cmdText] of Object.entries(binds)) {
      if (normalizeBindKeyToCode(bindKey) === keyCode || bindKey.toLowerCase() === keyCode.toLowerCase()) {
        this.ui.submit(cmdText);
        return true;
      }
    }
    return false;
  }

  private handleConVarChanged(name: string, val: ConVarValue): void {
    if (this.suppressSettingsSync) return;
    const num = Number(val);
    switch (name) {
      case 'sensitivity':
        settingsStore.update('mouseSensitivity', num);
        this.ctx.inputManager?.setSensitivity(num);
        break;
      case 'zoom_sensitivity_ratio':
        settingsStore.update('scopedSensitivityMultiplier', num);
        break;
      case 'viewmodel_fov':
        settingsStore.update('viewmodelFov', num);
        this.ctx.viewmodelCamera.fov = num;
        this.ctx.viewmodelCamera.updateProjectionMatrix();
        break;
      case 'viewmodel_offset_x':
        settingsStore.update('viewmodelOffsetX', num);
        break;
      case 'viewmodel_offset_y':
        settingsStore.update('viewmodelOffsetY', num);
        break;
      case 'viewmodel_offset_z':
        settingsStore.update('viewmodelOffsetZ', num);
        break;
      case 'cl_righthand': {
        const right = num >= 1;
        settingsStore.update('rightHanded', right);
        this.ctx.viewmodel.setLeftHanded(!right);
        break;
      }
      case 'cl_crosshairsize':
      case 'cl_crosshairthickness':
      case 'cl_crosshairgap':
      case 'cl_crosshairdot': {
        const nextCh = {
          ...settingsStore.settings.crosshair,
          ...(name === 'cl_crosshairsize' ? { length: num } : {}),
          ...(name === 'cl_crosshairthickness' ? { thickness: num } : {}),
          ...(name === 'cl_crosshairgap' ? { gap: num } : {}),
          ...(name === 'cl_crosshairdot' ? { centerDot: num >= 1 } : {}),
        };
        settingsStore.update('crosshair', nextCh);
        if (typeof document !== 'undefined') {
          document.querySelectorAll('.crosshair-bar, .crosshair-dot').forEach((el) => {
            (el as HTMLElement).style.background = nextCh.color;
          });
        }
        break;
      }
      case 'cl_crosshair_recoil':
        settingsStore.update('followRecoil', num >= 1);
        break;
      case 'cl_hud_radar_scale':
        settingsStore.update('radarZoom', num);
        break;
      case 'sv_infinite_ammo':
        this.ctx.economy.practiceInfiniteUtility = num >= 1;
        break;
      case 'sv_showimpacts':
        if (!this.ctx.practiceSuite) this.ctx.practiceSuite = new PracticeSuite(this.ctx.worldScene);
        this.ctx.practiceSuite.showImpacts = num >= 1;
        break;
      case 'bot_stop':
        if (this.ctx.customizer) {
          this.ctx.customizer.freezeBots = num >= 1;
        }
        break;
    }
  }

  public handleAction(command: string, args: string[]): string | void {
    switch (command) {
      case 'noclip': {
        if (!this.ctx.noclipActive) this.ctx.noclipActive = { value: false };
        this.ctx.noclipActive.value = !this.ctx.noclipActive.value;
        const on = this.ctx.noclipActive.value;
        if (!on) {
          this.ctx.player.state.vx = 0;
          this.ctx.player.state.vy = 0;
          this.ctx.player.state.vz = 0;
        }
        this.ctx.hud.addRadioMessage(`noclip ${on ? 'ON' : 'OFF'}`);
        return `noclip ${on ? 'ON (collision disabled)' : 'OFF'}`;
      }
      case 'bot_place': {
        const fwd = new THREE.Vector3(0, 0, -1);
        this.ctx.worldCamera.getWorldDirection(fwd);
        const spot = raycastAimSpot(
          this.ctx.worldCamera.position,
          fwd,
          this.ctx.blocks,
          this.ctx.player.state.y
        );
        const targetBot =
          this.ctx.bots.find((b) => b.team !== settingsStore.settings.faction && b.isDead) ??
          this.ctx.bots.find((b) => b.team !== settingsStore.settings.faction) ??
          this.ctx.bots[0];
        if (!targetBot) return 'No bots available in match to place.';
        targetBot.isDead = false;
        targetBot.health = targetBot.maxHealth || 100;
        targetBot.vx = 0;
        targetBot.vz = 0;
        targetBot.mesh.visible = true;
        targetBot.mesh.position.set(spot.x, spot.y, spot.z);
        const dx = this.ctx.worldCamera.position.x - spot.x;
        const dz = this.ctx.worldCamera.position.z - spot.z;
        targetBot.mesh.rotation.y = Math.atan2(dx, dz);
        targetBot.patrolTarget = { x: spot.x, y: spot.y, z: spot.z };
        this.ctx.hud.addRadioMessage(`bot_place: Placed ${targetBot.name} at crosshair`);
        return `Placed bot "${targetBot.name}" at (${spot.x.toFixed(2)}, ${spot.y.toFixed(2)}, ${spot.z.toFixed(2)}).`;
      }
      case 'sv_rethrow_last_grenade': {
        const rec = this.ctx.practiceSuite?.lastThrownGrenade;
        if (!rec) return 'No previous grenade throw recorded.';
        this.ctx.utilityManager.throwGrenade(
          rec.type,
          new THREE.Vector3(rec.origin.x, rec.origin.y, rec.origin.z),
          new THREE.Vector3(rec.direction.x, rec.direction.y, rec.direction.z),
          new THREE.Vector3(rec.playerVelocity.x, rec.playerVelocity.y, rec.playerVelocity.z),
          rec.mode
        );
        return `Rethrew ${rec.type} (${rec.mode}).`;
      }
      case 'mp_restartgame': {
        this.ctx.roundManager?.startMatch();
        this.ctx.hud.resetRoundKills();
        this.ctx.hud.addRadioMessage('mp_restartgame: Restarting match');
        return 'Match restarted.';
      }
      case 'bot_kick': {
        for (const b of this.ctx.bots) {
          b.isDead = true;
          b.health = 0;
          b.mesh.visible = false;
        }
        return `Kicked ${this.ctx.bots.length} bots for current round.`;
      }
      case 'give': {
        const id = (args[0] ?? '').toLowerCase().replace(/^weapon_/, '');
        if (!WEAPONS[id]) return `Unknown weapon id "${args[0] ?? ''}".`;
        this.ctx.inventory.buyWeapon(id);
        this.ctx.syncActiveWeapon();
        return `Granted ${WEAPONS[id].name} (${id}).`;
      }
      case 'impulse': {
        this.ctx.economy.devPracticeMoney();
        this.ctx.buyMenuUI?.refreshCurrentState();
        return 'Impulse 101: $16,000 Cash + Infinite Practice Utility enabled.';
      }
      case 'exec': {
        const script = settingsStore.settings.autoexecScript?.trim();
        if (!script) return 'autoexec.cfg is empty.';
        const out = this.registry.executeScript(script, (c, a) => this.handleAction(c, a));
        return out.map((o) => o.text).join('\n') || 'Executed autoexec.cfg.';
      }
      case 'cl_apply_crosshair_code': {
        const decoded = decodeCrosshairShareCode(args[0] ?? '');
        if (!decoded) return 'Invalid CS2 share code.';
        settingsStore.update('crosshair', decoded);
        if (typeof document !== 'undefined') {
          document.querySelectorAll('.crosshair-bar, .crosshair-dot').forEach((el) => {
            (el as HTMLElement).style.background = decoded.color;
          });
        }
        return `Applied CS2 Crosshair Share Code (${args[0]}).`;
      }
      case 'bind_changed': {
        settingsStore.update('consoleBinds', this.registry.getBinds());
        return '';
      }
      case 'callvote': {
        const rawIssue = (args[0] ?? 'timeout').toLowerCase();
        const valid = ['timeout', 'changelevel', 'kick', 'scramble', 'surrender'];
        const issue = (valid.includes(rawIssue) ? rawIssue : 'timeout') as
          | 'timeout'
          | 'changelevel'
          | 'kick'
          | 'scramble'
          | 'surrender';
        const target = args[1];
        if (this.ctx.networkClient?.isConnected) {
          this.ctx.networkClient.sendCallVote(issue, target);
          return `Requested online vote (${issue}${target ? ` ${target}` : ''}).`;
        }
        const ok = this.ctx.votePanel?.startOfflineVote({
          callerName: settingsStore.settings.callsign || 'Operator',
          team: settingsStore.settings.faction,
          issue,
          target,
        });
        return ok ? `Started offline vote: ${issue}` : 'Vote already active or unavailable.';
      }
      case 'broadcast_hud': {
        this.ctx.broadcastHud?.toggle();
        return `Broadcast Observer HUD: ${this.ctx.broadcastHud?.isVisible ? 'ON' : 'OFF'}`;
      }
      case 'gsi_endpoint': {
        const url = args[0]?.trim() || null;
        this.ctx.gsiPublisher?.setEndpoint(url);
        return url ? `GSI POST endpoint set to ${url}` : 'Cleared external GSI POST endpoint.';
      }
      case 'bot_mimic_record': {
        if (!this.ctx.botMimic) return 'BotMimic unavailable.';
        const mode = (args[0] ?? '').toLowerCase();
        if (mode === 'stop' || (mode === '' && this.ctx.botMimic.isRecording)) {
          const count = this.ctx.botMimic.stopRecording();
          return `bot_mimic: Stopped recording (${count} frames @ 128Hz).`;
        }
        this.ctx.botMimic.startRecording();
        return 'bot_mimic: Recording local 128Hz player movement...';
      }
      case 'bot_mimic_play': {
        if (!this.ctx.botMimic) return 'BotMimic unavailable.';
        const mode = (args[0] ?? '').toLowerCase();
        if (mode === 'stop' || (mode === '' && this.ctx.botMimic.isPlaying)) {
          this.ctx.botMimic.stopPlayback();
          return 'bot_mimic: Playback stopped.';
        }
        const ok = this.ctx.botMimic.startPlayback();
        return ok ? 'bot_mimic: Looping recorded movement on bot.' : 'bot_mimic: Record frames first.';
      }
      case 'cstv_replay': {
        if (!this.ctx.cstvPlayer) return 'CSTV replay UI unavailable.';
        if (this.ctx.inputManager) {
          this.ctx.inputManager.uiState = 'SETTINGS';
          this.ctx.inputManager.exitPointerLock();
        }
        this.ctx.cstvPlayer.open();
        return 'Opened CSTV .cs2dem Replay & Heatmap Scrubber.';
      }
      case 'nade_annotations': {
        const show = args[0] !== '0';
        this.ctx.nadeAnnotations?.setMap(settingsStore.settings.mapId, show);
        return `Pro 3D Nade Annotations: ${show ? 'SHOWN' : 'HIDDEN'}`;
      }
    }
  }
}
