import * as THREE from 'three';
import { WEAPONS, KinematicPlayerController, MapBlockCollider } from '@garam/shared';
import { settingsStore } from '../core/SettingsStore.js';
import { InventoryManager } from './InventoryManager.js';
import { DroppedWeaponManager } from './DroppedWeaponManager.js';
import { UtilityManager, UtilityType, ThrowMode } from '../utility/UtilityManager.js';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';
import { HUDManager, computeRelativeAttackerAngleRad } from '../ui/HUDManager.js';
import { CombatReportManager } from '../ui/CombatReportManager.js';
import { SpectatorManager } from '../match/SpectatorManager.js';
import { EconomyManager } from '../match/EconomyManager.js';
import { BotEntity } from '../maps/DeCitadelMap.js';

export interface PlayerManagerCallbacks {
  onSyncActiveWeapon: () => void;
  onUtilityThrow?: (
    type: UtilityType,
    mode: ThrowMode,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    velocity: THREE.Vector3
  ) => void;
}

export class PlayerManager {
  public playerHealth = 100;
  public kills = 0;
  public deaths = 0;

  private player: KinematicPlayerController;
  private inventory: InventoryManager;
  private economy: EconomyManager;
  private droppedWeapons: DroppedWeaponManager;
  private utilityManager: UtilityManager;
  private audio: ProceduralAudio;
  private hud: HUDManager;
  private combatReport: CombatReportManager;
  private spectator: SpectatorManager;
  private callbacks: PlayerManagerCallbacks;

  private _forward = new THREE.Vector3();
  private _spawnPos = new THREE.Vector3();
  private _playerVel = new THREE.Vector3();
  private _dropDir = new THREE.Vector3(0, 0, 1);

  constructor(
    player: KinematicPlayerController,
    inventory: InventoryManager,
    economy: EconomyManager,
    droppedWeapons: DroppedWeaponManager,
    utilityManager: UtilityManager,
    audio: ProceduralAudio,
    hud: HUDManager,
    combatReport: CombatReportManager,
    spectator: SpectatorManager,
    callbacks: PlayerManagerCallbacks
  ) {
    this.player = player;
    this.inventory = inventory;
    this.economy = economy;
    this.droppedWeapons = droppedWeapons;
    this.utilityManager = utilityManager;
    this.audio = audio;
    this.hud = hud;
    this.combatReport = combatReport;
    this.spectator = spectator;
    this.callbacks = callbacks;
  }

  public reset(spawnPos: { x: number; y: number; z: number }, initialYaw = 0): void {
    this.player.hardReset(spawnPos.x, spawnPos.y, spawnPos.z, initialYaw, 0);
    this.playerHealth = 100;
    this.economy.armor = 100;
  }

  /**
   * Apply damage to the local player.
   * When armorAlreadyApplied is true (e.g., from executeTacticalRaycast), dmg is already
   * post-armor awardedDamage and armorDamage is subtracted directly — preventing double-armor halving.
   */
  public damagePlayer(
    dmg: number,
    attackerPos: THREE.Vector3 | null,
    cameraPos: THREE.Vector3,
    inputYaw: number,
    bots: BotEntity[],
    armorAlreadyApplied = false,
    armorDamage = 0,
    attackerInfo?: {
      name: string;
      team: 'Vanguard' | 'Syndicate';
      weaponId: string;
      isHeadshot?: boolean;
    }
  ): void {
    if (this.playerHealth <= 0) return;

    this.player.applyTagging(0.58);
    this.economy.invalidateEquipmentReceiptsOnDamage();

    if (attackerPos) {
      const angle = computeRelativeAttackerAngleRad(cameraPos, inputYaw, attackerPos);
      this.hud.triggerDamageIndicator(angle);
    }

    if (armorAlreadyApplied) {
      this.economy.armor = Math.max(0, this.economy.armor - Math.round(armorDamage));
      this.playerHealth = Math.max(0, this.playerHealth - Math.round(dmg));
    } else if (this.economy.armor > 0) {
      const absorbed = Math.round(dmg * 0.35);
      this.economy.armor = Math.max(0, this.economy.armor - absorbed);
      this.playerHealth = Math.max(0, this.playerHealth - Math.max(1, Math.round(dmg - absorbed)));
    } else {
      this.playerHealth = Math.max(0, this.playerHealth - Math.round(dmg));
    }

    if (this.playerHealth <= 0) {
      this.deaths++;
      this.audio.playPlayerDeath(attackerInfo?.weaponId === 'zeus-x27');
      const callsign = settingsStore.settings.callsign || 'Operator';
      const playerTeam = settingsStore.settings.faction;
      const opposingTeam: 'Vanguard' | 'Syndicate' = playerTeam === 'Vanguard' ? 'Syndicate' : 'Vanguard';
      if (attackerInfo) {
        this.hud.addKillEntry({
          killer: attackerInfo.name,
          killerTeam: attackerInfo.team,
          victim: callsign,
          victimTeam: playerTeam,
          weaponId: attackerInfo.weaponId,
          isHeadshot: attackerInfo.isHeadshot,
          isLocalInvolved: true,
        });
      } else {
        this.hud.addKillEntry({
          killer: 'Utility',
          killerTeam: opposingTeam,
          victim: callsign,
          victimTeam: playerTeam,
          weaponId: 'he-grenade',
          isLocalInvolved: true,
        });
      }
      this.combatReport.show();

      const livingAllies = bots.filter((b) => b.team === playerTeam && !b.isDead);
      if (livingAllies.length > 0) {
        this.spectator.startDeathCam(attackerPos);
      }
      // Note: RoundManager checks living team count (including player) to end the round cleanly
    } else {
      this.audio.playPlayerPain(dmg >= 28);
    }
  }

  public handleDropActiveWeapon(worldCamera: THREE.Camera): void {
    const slot = this.inventory.activeSlot;
    if (slot !== 1 && slot !== 2) return;

    const state = this.inventory.slots[slot];
    if (!state) return;

    worldCamera.getWorldDirection(this._forward);
    this._spawnPos.copy(worldCamera.position).addScaledVector(this._forward, 0.8);
    this.droppedWeapons.dropWeapon(
      state.weaponId,
      state.currentAmmo,
      state.reserveAmmo,
      this._spawnPos,
      this._forward
    );

    this.inventory.slots[slot] = null;
    this.inventory.equipSlot(3);
    this.callbacks.onSyncActiveWeapon();
    this.audio.playReload();
    this.hud.addRadioMessage(`Dropped ${WEAPONS[state.weaponId]?.name || 'Weapon'}`);
  }

  public equipDroppedWeapon(dropped: { weaponId: string; currentAmmo: number; reserveAmmo: number }): boolean {
    const def = WEAPONS[dropped.weaponId];
    if (!def) return false;

    const slot = def.slot;
    this.inventory.slots[slot] = {
      weaponId: def.id,
      currentAmmo: dropped.currentAmmo,
      reserveAmmo: dropped.reserveAmmo,
    };
    this.inventory.equipSlot(slot, true);
    this.callbacks.onSyncActiveWeapon();
    this.audio.playWeaponPickup();
    this.hud.addRadioMessage(`Looted ${def.name}`);
    return true;
  }

  public throwUtilityGrenade(mode: ThrowMode, worldCamera: THREE.Camera): void {
    const active = this.inventory.getActiveWeapon();
    const type = active.id as UtilityType;

    if (type === 'healthshot') {
      this.playerHealth = Math.min(100, this.playerHealth + 50);
      this.audio.playHealthshot();
      this.hud.addRadioMessage('Medi-Shot Injected: +50 HP Restored');
      if (!this.economy.practiceInfiniteUtility) {
        this.economy.consumeUtility('healthshot');
      }
      this.inventory.slots[4] = null;
      this.inventory.equipSlot(1) || this.inventory.equipSlot(2) || this.inventory.equipSlot(3);
      this.callbacks.onSyncActiveWeapon();
      return;
    }

    worldCamera.getWorldDirection(this._forward);
    this._spawnPos.copy(worldCamera.position).addScaledVector(this._forward, 0.4);
    this._playerVel.set(this.player.state.vx, this.player.state.vy, this.player.state.vz);

    this.utilityManager.throwGrenade(type, this._spawnPos, this._forward, this._playerVel, mode);
    this.callbacks.onUtilityThrow?.(type, mode, this._spawnPos, this._forward, this._playerVel);
    if (!this.economy.practiceInfiniteUtility) {
      this.economy.consumeUtility(type);
    }
    this.inventory.slots[4] = null;
    this.inventory.equipSlot(1) || this.inventory.equipSlot(2) || this.inventory.equipSlot(3);
    this.callbacks.onSyncActiveWeapon();
  }

  public handleQuickUtility(type: 'smoke' | 'flash' | 'he' | 'molotov'): void {
    const utilityMap: Record<'smoke' | 'flash' | 'he' | 'molotov', UtilityType> = {
      smoke: 'smoke-grenade',
      flash: 'flashbang',
      he: 'he-grenade',
      molotov: 'molotov',
    };
    let utilId = utilityMap[type];
    if (
      type === 'molotov' &&
      !this.economy.hasUtility('molotov') &&
      this.economy.hasUtility('incendiary')
    ) {
      utilId = 'incendiary';
    }
    if (!this.economy.practiceInfiniteUtility && !this.economy.hasUtility(utilId)) {
      this.hud.showCenterBanner('NO UTILITY OWNED', `Buy ${utilId.toUpperCase()} in Buy Menu [B]`, 1400);
      return;
    }
    this.inventory.slots[4] = { weaponId: utilId, currentAmmo: 1, reserveAmmo: 0 };
    this.inventory.equipSlot(4, true);
    this.callbacks.onSyncActiveWeapon();
  }

  public respawnAllBots(bots: BotEntity[]): void {
    const isDust2 = settingsStore.settings.mapId === 'de_dust2';
    for (const bot of bots) {
      bot.isDead = false;
      bot.health = bot.maxHealth;
      bot.armor = 100;
      bot.vx = 0;
      bot.vz = 0;
      bot.lastShotTime = 0;
      bot.mesh.visible = true;
      if (bot.patrolWaypoints.length > 0) {
        bot.waypointIndex = 0;
        bot.patrolTarget = bot.patrolWaypoints[0];
        bot.mesh.position.set(bot.patrolTarget.x, bot.patrolTarget.y, bot.patrolTarget.z);
        if (bot.patrolWaypoints.length > 1) {
          const wp1 = bot.patrolWaypoints[1];
          const dx = wp1.x - bot.patrolTarget.x;
          const dz = wp1.z - bot.patrolTarget.z;
          bot.mesh.rotation.y =
            dx * dx + dz * dz > 0.01
              ? Math.atan2(dx, dz)
              : isDust2
                ? bot.team === 'Vanguard'
                  ? Math.PI
                  : Math.PI * 0.5
                : bot.team === 'Vanguard'
                  ? 0
                  : Math.PI;
        } else {
          bot.mesh.rotation.y = isDust2
            ? bot.team === 'Vanguard'
              ? Math.PI
              : Math.PI * 0.5
            : bot.team === 'Vanguard'
              ? 0
              : Math.PI;
        }
      }
    }
  }

  public handlePlayerKill(
    killerName: string,
    victimBot: BotEntity,
    headshot: boolean,
    _weaponName: string,
    reward: number,
    bots: BotEntity[]
  ): void {
    this.kills++;
    this.economy.addCash(reward);
    victimBot.isDead = true;
    victimBot.deaths++;
    const dropWeaponId =
      victimBot.weaponId && WEAPONS[victimBot.weaponId]
        ? victimBot.weaponId
        : victimBot.team === 'Vanguard'
          ? 'vanguard-m4'
          : 'garam-47';
    const dropDef = WEAPONS[dropWeaponId] || WEAPONS['garam-47'];
    this.droppedWeapons.dropWeapon(
      dropDef.id,
      dropDef.magCapacity,
      dropDef.reserveAmmo,
      victimBot.mesh.position,
      this._dropDir
    );
    const activeWeaponId = this.inventory.getActiveWeapon().id;
    this.hud.addKillEntry({
      killer: killerName,
      killerTeam: settingsStore.settings.faction,
      victim: victimBot.name,
      victimTeam: victimBot.team,
      weaponId: activeWeaponId,
      isHeadshot: headshot,
      isLocalInvolved: true,
    });
    this.hud.recordRoundKill(headshot);
    this.audio.playKillChime(this.hud.roundKillCount, headshot);
    this.hud.updateScoreboard(this.kills, this.deaths, this.economy.cash, bots);
  }

  public handleBotDamagedByBot(
    shooter: BotEntity,
    victim: BotEntity,
    dmg: number,
    isHeadshot: boolean,
    penetrated: number,
    blocks: MapBlockCollider[],
    cameraPos: THREE.Vector3,
    bots: BotEntity[],
    armorDamage = 0
  ): void {
    const shooterWeaponId =
      shooter.weaponId && WEAPONS[shooter.weaponId]
        ? shooter.weaponId
        : shooter.team === 'Vanguard'
          ? 'vanguard-m4'
          : 'garam-47';
    const shooterWeaponDef = WEAPONS[shooterWeaponId] || WEAPONS['garam-47'];
    this.audio.playGunshot(shooterWeaponDef.id, shooter.mesh.position, cameraPos, blocks);
    // dmg from BotAISystem is already post-armor awardedDamage from executeTacticalRaycast
    victim.armor = Math.max(0, victim.armor - Math.round(armorDamage));
    victim.health = Math.max(0, victim.health - Math.round(dmg));

    if (victim.health <= 0 && !victim.isDead) {
      victim.isDead = true;
      shooter.kills++;
      victim.deaths++;
      const dropWeaponId =
        victim.weaponId && WEAPONS[victim.weaponId]
          ? victim.weaponId
          : victim.team === 'Vanguard'
            ? 'vanguard-m4'
            : 'garam-47';
      const dropDef = WEAPONS[dropWeaponId] || WEAPONS['garam-47'];
      this.droppedWeapons.dropWeapon(
        dropDef.id,
        dropDef.magCapacity,
        dropDef.reserveAmmo,
        victim.mesh.position,
        this._dropDir
      );
      this.hud.addKillEntry({
        killer: shooter.name,
        killerTeam: shooter.team,
        victim: victim.name,
        victimTeam: victim.team,
        weaponId: shooterWeaponDef.id,
        isHeadshot,
        isWallbang: penetrated > 0,
        isLocalInvolved: false,
      });
      this.hud.updateScoreboard(this.kills, this.deaths, this.economy.cash, bots);
    }
  }
}
