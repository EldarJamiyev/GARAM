import * as THREE from 'three';
import {
  WEAPONS,
  KINEMATICS,
  KinematicPlayerController,
  MapBlockCollider,
  AABBCollider,
  Vec3,
  hasHeadClearance,
} from '@garam/shared';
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
import { OperatorRig } from '../render/OperatorRig.js';

export interface RespawnBotsOptions {
  playerTeam?: 'Vanguard' | 'Syndicate';
  playerSpawn?: Vec3;
  vanguardSpawn?: Vec3;
  syndicateSpawn?: Vec3;
  colliders?: AABBCollider[];
}

interface BotBlueprint {
  name: string;
  team: 'Vanguard' | 'Syndicate';
  weaponId: string;
  waypoints: Vec3[];
}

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
  private botBlueprints = new WeakMap<BotEntity, BotBlueprint>();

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
    if (slot === 3) return; // Melee knife & Zeus x27 cannot be dropped in CS2

    const state = this.inventory.slots[slot];
    if (!state) return;

    worldCamera.getWorldDirection(this._forward);
    this._spawnPos.copy(worldCamera.position).addScaledVector(this._forward, 0.8);

    if (slot === 4) {
      const utilType = state.weaponId as UtilityType;
      if (!this.economy.practiceInfiniteUtility && !this.economy.hasUtility(utilType)) {
        return;
      }
      this.droppedWeapons.dropWeapon(utilType, 1, 0, this._spawnPos, this._forward);
      if (!this.economy.practiceInfiniteUtility) {
        this.economy.consumeUtility(utilType);
      }
      const cycled = this.inventory.cycleOwnedUtility(
        this.economy.ownedUtilities,
        this.economy.practiceInfiniteUtility
      );
      if (!cycled) {
        this.inventory.slots[4] = null;
        this.inventory.equipSlot(1) || this.inventory.equipSlot(2) || this.inventory.equipSlot(3, true);
      }
      this.callbacks.onSyncActiveWeapon();
      this.audio.playWeaponPickup();
      this.hud.addRadioMessage(`Dropped ${WEAPONS[utilType]?.name || 'Utility'}`);
      return;
    }

    if (slot === 5) {
      this.droppedWeapons.dropWeapon('pulse-core', 1, 0, this._spawnPos, this._forward);
      this.inventory.slots[5] = null;
      this.inventory.equipSlot(1) || this.inventory.equipSlot(2) || this.inventory.equipSlot(3, true);
      this.callbacks.onSyncActiveWeapon();
      this.audio.playWeaponPickup();
      this.hud.addRadioMessage('Dropped Pulse Core C4');
      return;
    }

    if (slot !== 1 && slot !== 2) return;

    this.droppedWeapons.dropWeapon(
      state.weaponId,
      state.currentAmmo,
      state.reserveAmmo,
      this._spawnPos,
      this._forward
    );

    this.inventory.slots[slot] = null;
    this.inventory.equipSlot(1) || this.inventory.equipSlot(2) || this.inventory.equipSlot(3, true);
    this.callbacks.onSyncActiveWeapon();
    this.audio.playReload();
    this.hud.addRadioMessage(`Dropped ${WEAPONS[state.weaponId]?.name || 'Weapon'}`);
  }

  public canLootUtility(weaponId: string): boolean {
    const def = WEAPONS[weaponId];
    if (!def || def.slot !== 4) return false;
    const utilType = def.id as UtilityType;
    const cap = utilType === 'flashbang' ? 2 : 1;
    if ((this.economy.ownedUtilities[utilType] || 0) >= cap) return false;
    const totalGrenades =
      (this.economy.ownedUtilities['smoke-grenade'] || 0) +
      (this.economy.ownedUtilities['flashbang'] || 0) +
      (this.economy.ownedUtilities['he-grenade'] || 0) +
      (this.economy.ownedUtilities['molotov'] || 0) +
      (this.economy.ownedUtilities['incendiary'] || 0) +
      (this.economy.ownedUtilities['decoy'] || 0);
    if (utilType !== 'healthshot' && totalGrenades >= 4) return false;
    return true;
  }

  public equipDroppedWeapon(dropped: { weaponId: string; currentAmmo: number; reserveAmmo: number }): boolean {
    const def = WEAPONS[dropped.weaponId];
    if (!def) return false;

    const slot = def.slot;
    if (slot === 4) {
      if (!this.canLootUtility(def.id)) return false;
      this.economy.addUtility(def.id as UtilityType);
      if (!this.inventory.slots[4]) {
        this.inventory.slots[4] = { weaponId: def.id, currentAmmo: 1, reserveAmmo: 0 };
      }
      this.callbacks.onSyncActiveWeapon();
      this.audio.playWeaponPickup();
      this.hud.addRadioMessage(`Looted ${def.name}`);
      return true;
    }

    if (slot === 5) {
      if (settingsStore.settings.faction !== 'Syndicate' || this.inventory.slots[5]) {
        return false;
      }
      this.inventory.slots[5] = { weaponId: 'pulse-core', currentAmmo: 1, reserveAmmo: 0 };
      this.callbacks.onSyncActiveWeapon();
      this.audio.playWeaponPickup();
      this.hud.addRadioMessage('Recovered Pulse Core C4');
      return true;
    }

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

  private captureBotBlueprints(bots: BotEntity[]): void {
    for (const bot of bots) {
      if (!this.botBlueprints.has(bot)) {
        this.botBlueprints.set(bot, {
          name: bot.name,
          team: bot.team,
          weaponId: bot.weaponId || (bot.team === 'Vanguard' ? 'm4a4' : 'garam-47'),
          waypoints: bot.patrolWaypoints.map((w) => ({ ...w })),
        });
      }
    }
  }

  private applyBotTeamConfig(
    bot: BotEntity,
    targetTeam: 'Vanguard' | 'Syndicate',
    targetName: string,
    targetWeaponId: string,
    targetWaypoints: Vec3[]
  ): void {
    const prevParent = bot.mesh.parent;
    const prevRotY = bot.mesh.rotation.y;
    const prevPos = bot.mesh.position.clone();
    if (bot.team !== targetTeam) {
      bot.rig?.dispose();
      prevParent?.remove(bot.mesh);
      const nextRig = new OperatorRig(targetTeam, targetName);
      nextRig.root.position.copy(prevPos);
      nextRig.root.rotation.y = prevRotY;
      prevParent?.add(nextRig.root);
      bot.rig = nextRig;
      bot.mesh = nextRig.root;
    }
    bot.team = targetTeam;
    bot.name = targetName;
    bot.weaponId = targetWeaponId;
    bot.rig?.setWeapon(targetWeaponId);
    bot.patrolWaypoints = targetWaypoints.map((w) => ({ ...w }));
  }

  private rebalanceBotsForPlayer(bots: BotEntity[], options?: RespawnBotsOptions): void {
    if (!options?.playerTeam || bots.length < 2) return;
    this.captureBotBlueprints(bots);

    const playerTeam = options.playerTeam;
    const targetPlayerBots = Math.floor(bots.length / 2);
    const targetVanguard = playerTeam === 'Vanguard' ? targetPlayerBots : bots.length - targetPlayerBots;

    const origVg = bots.filter((b) => (this.botBlueprints.get(b)?.team ?? b.team) === 'Vanguard');
    const origSyn = bots.filter((b) => (this.botBlueprints.get(b)?.team ?? b.team) === 'Syndicate');
    const vgRef = origVg[0];
    const synRef = origSyn[0];
    const vgWeapon = vgRef ? (this.botBlueprints.get(vgRef)?.weaponId ?? 'm4a4') : 'm4a4';
    const synWeapon = synRef ? (this.botBlueprints.get(synRef)?.weaponId ?? 'garam-47') : 'garam-47';

    // Default restore every bot to its blueprint if count matches, or transfer the trailing excess bot
    const transferToVanguard = origVg.length < targetVanguard ? origSyn.slice(origSyn.length - (targetVanguard - origVg.length)) : [];
    const transferToSyndicate = origVg.length > targetVanguard ? origVg.slice(origVg.length - (origVg.length - targetVanguard)) : [];

    for (const bot of bots) {
      const bp = this.botBlueprints.get(bot);
      if (!bp) continue;
      if (transferToVanguard.includes(bot)) {
        const anchor = options.vanguardSpawn ?? vgRef?.patrolWaypoints[0] ?? bp.waypoints[0];
        const routeTail = (this.botBlueprints.get(vgRef ?? bot)?.waypoints ?? bp.waypoints).slice(1);
        const wps = anchor ? [{ ...anchor }, ...routeTail.map((w) => ({ ...w }))] : bp.waypoints;
        this.applyBotTeamConfig(bot, 'Vanguard', 'Vanguard-Echo', vgWeapon, wps);
      } else if (transferToSyndicate.includes(bot)) {
        const anchor = options.syndicateSpawn ?? synRef?.patrolWaypoints[0] ?? bp.waypoints[0];
        const routeTail = (this.botBlueprints.get(synRef ?? bot)?.waypoints ?? bp.waypoints).slice(1);
        const wps = anchor ? [{ ...anchor }, ...routeTail.map((w) => ({ ...w }))] : bp.waypoints;
        this.applyBotTeamConfig(bot, 'Syndicate', 'Syndicate-Echo', synWeapon, wps);
      } else {
        this.applyBotTeamConfig(bot, bp.team, bp.name, bp.weaponId, bp.waypoints);
      }
    }
  }

  private resolveGroundedClearSpot(
    candidate: Vec3,
    colliders: AABBCollider[] | undefined,
    occupied: readonly Vec3[],
    minSep: number,
    playerSpawn?: Vec3
  ): Vec3 | null {
    const distOk = occupied.every((o) => Math.hypot(candidate.x - o.x, candidate.z - o.z) >= minSep);
    if (!distOk) return null;
    if (playerSpawn && Math.hypot(candidate.x - playerSpawn.x, candidate.z - playerSpawn.z) < 2.6) {
      return null;
    }

    if (!colliders || colliders.length === 0) {
      return { ...candidate };
    }

    let groundY = candidate.y;
    let foundFloor = false;
    let bestDelta = Infinity;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (candidate.x >= b.minX && candidate.x <= b.maxX && candidate.z >= b.minZ && candidate.z <= b.maxZ) {
        const d = Math.abs(b.maxY - candidate.y);
        if (b.maxY >= candidate.y - 1.2 && b.maxY <= candidate.y + 0.8 && d < bestDelta) {
          bestDelta = d;
          groundY = b.maxY;
          foundFloor = true;
        }
      }
    }
    if (!foundFloor && colliders.length > 4) {
      return null;
    }

    if (!hasHeadClearance(candidate.x, groundY, candidate.z, KINEMATICS.CAPSULE_HEIGHT_STAND, colliders)) {
      return null;
    }

    const r = KINEMATICS.CAPSULE_RADIUS + 0.06;
    const minY = groundY + 0.18;
    const maxY = groundY + KINEMATICS.CAPSULE_HEIGHT_STAND - 0.1;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (
        candidate.x + r > b.minX &&
        candidate.x - r < b.maxX &&
        candidate.z + r > b.minZ &&
        candidate.z - r < b.maxZ &&
        maxY > b.minY &&
        minY < b.maxY
      ) {
        return null;
      }
    }
    return { x: candidate.x, y: groundY, z: candidate.z };
  }

  public respawnAllBots(bots: BotEntity[], options?: RespawnBotsOptions): void {
    this.rebalanceBotsForPlayer(bots, options);

    const isDust2 = settingsStore.settings.mapId === 'de_dust2';
    const placedByTeam: Record<'Vanguard' | 'Syndicate', Vec3[]> = {
      Vanguard: [],
      Syndicate: [],
    };
    const colliders = options?.colliders;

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
        const base = bot.patrolWaypoints[0];
        const occupied = placedByTeam[bot.team];
        const sameTeamPlayerSpawn = options?.playerTeam === bot.team ? options.playerSpawn : undefined;
        const teamAnchor =
          bot.team === 'Vanguard'
            ? (options?.vanguardSpawn ?? base)
            : (options?.syndicateSpawn ?? base);

        let chosen = this.resolveGroundedClearSpot(base, colliders, occupied, 2.3, sameTeamPlayerSpawn);
        if (!chosen) {
          const radii = [2.6, 3.6, 4.8, 6.0, 7.5];
          const origins = [base, teamAnchor];
          outer: for (const origin of origins) {
            for (const rad of radii) {
              for (let step = 0; step < 12; step++) {
                const ang = (step * Math.PI * 2) / 12;
                const probe = {
                  x: origin.x + Math.cos(ang) * rad,
                  y: origin.y,
                  z: origin.z + Math.sin(ang) * rad,
                };
                const hit = this.resolveGroundedClearSpot(probe, colliders, occupied, 2.25, sameTeamPlayerSpawn);
                if (hit) {
                  chosen = hit;
                  break outer;
                }
              }
            }
          }
        }

        const spawnPt = chosen ?? base;
        placedByTeam[bot.team].push({ ...spawnPt });
        bot.patrolWaypoints[0] = { ...spawnPt };
        bot.patrolTarget = bot.patrolWaypoints[0];
        bot.mesh.position.set(spawnPt.x, spawnPt.y, spawnPt.z);

        if (bot.patrolWaypoints.length > 1) {
          const wp1 = bot.patrolWaypoints[1];
          const dx = wp1.x - spawnPt.x;
          const dz = wp1.z - spawnPt.z;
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
    bots: BotEntity[],
    modifiers?: {
      isWallbang?: boolean;
      isNoScope?: boolean;
      isAirborne?: boolean;
      isThroughSmoke?: boolean;
      isAttackerFlashed?: boolean;
    }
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
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const hasFlashAssist =
      victimBot.lastFlashedUntilMs !== undefined &&
      nowMs <= victimBot.lastFlashedUntilMs &&
      victimBot.lastFlashedByName &&
      victimBot.lastFlashedByName !== killerName;
    this.hud.addKillEntry({
      killer: killerName,
      killerTeam: settingsStore.settings.faction,
      victim: victimBot.name,
      victimTeam: victimBot.team,
      weaponId: activeWeaponId,
      isHeadshot: headshot,
      isWallbang: modifiers?.isWallbang,
      isNoScope: modifiers?.isNoScope,
      isAirborne: modifiers?.isAirborne,
      isThroughSmoke: modifiers?.isThroughSmoke,
      isAttackerFlashed: modifiers?.isAttackerFlashed,
      ...(hasFlashAssist
        ? {
            flashAssisterName: victimBot.lastFlashedByName,
            flashAssisterTeam: victimBot.lastFlashedByTeam,
          }
        : {}),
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
