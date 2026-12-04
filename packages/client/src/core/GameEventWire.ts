import * as THREE from 'three';
import {
  WEAPONS,
  HitZone,
  SurfaceMaterial,
  WeaponDef,
  MapBlockCollider,
  AABBCollider,
  SpatialGrid,
  KinematicPlayerController,
  KINEMATICS,
  getMapDescriptor,
  MapDescriptor,
  MapId,
  ECONOMY,
  computeMatchMvp,
  MatchParticipantScore,
  selectRoundMvp,
  selectRoundFunFact,
  calculateBakedBombDamage,
  stepSubtickKinematics,
  resolvePlayerBoostSupport,
  type BoostCarrierActor,
  type EvaluatedSubtickShot,
  type RoundHighlight,
  type SmokeCarveWeaponKind,
  selectBotForTeammateWeaponDrop,
  CstvReplayRecorder,
  MatchAnalyticsTracker,
} from '@garam/shared';
import {
  settingsStore,
  BotDifficulty,
  CrosshairConfig,
  PlayerFaction,
  GraphicsQuality,
  FpsLimit,
  ActiveMapId,
} from './SettingsStore.js';
import { BotEntity } from '../maps/DeCitadelMap.js';
import {
  BotAISystem,
  BotAISystemCallbacks,
  BotMapConfig,
  getBotMapConfigForMap as getSharedBotMapConfig,
  DE_DUST2_BOT_MAP_CONFIG,
  FY_SNOW_BOT_MAP_CONFIG,
} from '../match/BotAISystem.js';
import { buildDeDust2Map } from '../maps/DeDust2Map.js';
import { buildCsOfficeMap } from '../maps/CsOfficeMap.js';
import { buildFySnowMap } from '../maps/FySnowMap.js';
import { buildCs2goArenaMap } from '../maps/CS2GoMapBuilder.js';
import { buildImportedGlbMap } from '../maps/ImportedGlbMapBuilder.js';
import { buildProceduralActiveDutyMap } from '../maps/ProceduralActiveDutyMapBuilder.js';
import type { Cs2goMapConfig } from '../maps/Cs2goMapMaterialHydrator.js';
import { ChickenAmbientManager } from '../maps/ChickenAmbientManager.js';
import { BreakablePropManager } from '../maps/BreakablePropManager.js';
import { SprayManager, SprayEmblemId } from '../combat/SprayManager.js';
import { RadioCommsManager } from '../match/RadioCommsManager.js';
import { PracticeSuite } from '../match/PracticeSuite.js';
import { HostageManager } from '../match/HostageManager.js';
import { SceneManager } from '../render/SceneManager.js';
import type { MapVisibilityCuller } from '../render/MapVisibilityCuller.js';
import { AssetManager } from '../render/AssetManager.js';
import { WeaponController, WeaponCombatCallbacks } from '../combat/WeaponController.js';
import { RoundManager, RoundCallbacks, RoundPhase } from '../match/RoundManager.js';
import type { CustomizerUI, CustomizerCallbacks } from '../ui/CustomizerUI.js';
import { InputManager, InputCallbacks } from './InputManager.js';
import { LobbyUICallbacks } from '../ui/LobbyUI.js';
import { BuyMenuUI, BuyMenuUICallbacks } from '../ui/BuyMenuUI.js';
import { InventoryManager, SlotNumber } from '../combat/InventoryManager.js';
import { UtilityManager, UtilityCallbacks, UtilityType } from '../utility/UtilityManager.js';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';
import { HUDManager } from '../ui/HUDManager.js';
import { EffectsManager } from '../combat/EffectsManager.js';
import { DroppedWeaponManager, DroppedWeaponEntity } from '../combat/DroppedWeaponManager.js';
import { EconomyManager } from '../match/EconomyManager.js';
import { PlayerManager, RespawnBotsOptions } from '../combat/PlayerManager.js';
import { CombatReportManager } from '../ui/CombatReportManager.js';
import { SpectatorManager } from '../match/SpectatorManager.js';
import { NetworkClient, NetworkClientCallbacks } from '../net/NetworkClient.js';
import { WeaponViewmodel } from '../viewmodel/WeaponViewmodel.js';
import { RadarRenderer } from '../ui/RadarRenderer.js';
import { TacticalPingSystem, resolveContextualPing } from '../ui/TacticalPingSystem.js';
import {
  buildTeamHeaderRosters,
  computeTeammateItemOwners,
} from '../ui/TeamLoadoutTracker.js';
import { ConsoleBridge } from './ConsoleBridge.js';
import { VotePanelUI } from '../ui/VotePanelUI.js';
import { GsiPublisher } from '../telemetry/GsiPublisher.js';
import { BroadcastHudOverlay } from '../ui/BroadcastHudOverlay.js';
import { NadeAnnotationRenderer } from '../match/NadeAnnotationCatalog.js';
import { BotMimicRecorder } from '../match/BotMimicRecorder.js';
import { CstvReplayPlayerUI } from '../ui/CstvReplayPlayerUI.js';

export interface GameContext {
  canvas: HTMLCanvasElement;
  renderer?: THREE.WebGLRenderer;
  sceneManager?: SceneManager;
  worldCamera: THREE.PerspectiveCamera;
  viewmodelCamera: THREE.PerspectiveCamera;
  worldScene: THREE.Scene;
  audio: ProceduralAudio;
  hud: HUDManager;
  effects: EffectsManager;
  droppedWeapons: DroppedWeaponManager;
  utilityManager: UtilityManager;
  radar: RadarRenderer;
  inventory: InventoryManager;
  economy: EconomyManager;
  player: KinematicPlayerController;
  playerManager: PlayerManager;
  combatReport: CombatReportManager;
  spectator: SpectatorManager;
  viewmodel: WeaponViewmodel;
  spatialGrid: SpatialGrid;
  bots: BotEntity[];
  blocks: MapBlockCollider[];
  colliders: AABBCollider[];
  spawnPos: { x: number; y: number; z: number };
  hasMatchStarted: { value: boolean };
  isFiring: { value: boolean };
  pendingFireTrigger: { value: boolean };
  isInteracting: { value: boolean };
  cameraPunchPitch: { value: number };
  syncActiveWeapon: () => void;
  applyGraphicsQuality?: (quality: GraphicsQuality) => void;
  applyFpsLimit?: (limit: FpsLimit) => void;
  // Late-initialized controllers populated during GaramGame constructor
  weaponController?: WeaponController;
  roundManager?: RoundManager;
  inputManager?: InputManager;
  botAI?: BotAISystem;
  customizer?: CustomizerUI;
  buyMenuUI?: BuyMenuUI;
  networkClient?: NetworkClient;
  breakableProps?: BreakablePropManager;
  sprayManager?: SprayManager;
  radioComms?: RadioCommsManager;
  hostageManager?: HostageManager;
  chickens?: ChickenAmbientManager;
  nvgActive?: { value: boolean };
  pendingSubtickShot?: EvaluatedSubtickShot | null;
  activeBoostCarrierId?: string | null;
  tacticalPings?: TacticalPingSystem;
  practiceSuite?: PracticeSuite;
  noclipActive?: { value: boolean };
  consoleBridge?: ConsoleBridge;
  votePanel?: VotePanelUI;
  gsiPublisher?: GsiPublisher;
  broadcastHud?: BroadcastHudOverlay;
  nadeAnnotations?: NadeAnnotationRenderer;
  botMimic?: BotMimicRecorder;
  cstvRecorder?: CstvReplayRecorder;
  cstvPlayer?: CstvReplayPlayerUI;
  analyticsTracker?: MatchAnalyticsTracker;
  cstvFrameDivider?: { value: number };
}

const _boostCarriersScratch: BoostCarrierActor[] = [];

export function stepLocalPlayerSubtickTick(
  ctx: GameContext,
  dt: number,
  isFreezeTime: boolean,
  activeWp: WeaponDef,
  activeDesc: MapDescriptor,
  tickNowMs?: number
): void {
  const inputMgr = ctx.inputManager;
  const net = ctx.networkClient;
  if (!inputMgr || !net || ctx.spectator.isSpectating) return;

  inputMgr.update(dt, ctx.player.state.isGrounded);
  const subtickEvents = inputMgr.consumeSubtickEvents(tickNowMs);

  if (ctx.noclipActive?.value) {
    ctx.player.prevState.x = ctx.player.state.x;
    ctx.player.prevState.y = ctx.player.state.y;
    ctx.player.prevState.z = ctx.player.state.z;
    ctx.player.prevState.currentEyeHeight = ctx.player.state.currentEyeHeight;
    const flySpeed = ctx.consoleBridge?.registry.getNumber('noclip_speed', 12) ?? 12;
    const yaw = inputMgr.input.yaw;
    const pitch = inputMgr.input.pitch;
    const cosP = Math.cos(pitch);
    const fx = -Math.sin(yaw) * cosP;
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * cosP;
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const fwdAxis = (inputMgr.input.forward ? 1 : 0) - (inputMgr.input.backward ? 1 : 0);
    const sideAxis = (inputMgr.input.right ? 1 : 0) - (inputMgr.input.left ? 1 : 0);
    const upAxis = (inputMgr.input.jump ? 1 : 0) - (inputMgr.input.crouch ? 1 : 0);
    let mx = fx * fwdAxis + rx * sideAxis;
    let my = fy * fwdAxis + upAxis;
    let mz = fz * fwdAxis + rz * sideAxis;
    const mag = Math.hypot(mx, my, mz);
    if (mag > 1e-4) {
      const step = (flySpeed * dt) / mag;
      mx *= step;
      my *= step;
      mz *= step;
      ctx.player.state.x += mx;
      ctx.player.state.y += my;
      ctx.player.state.z += mz;
    }
    ctx.player.state.vx = 0;
    ctx.player.state.vy = 0;
    ctx.player.state.vz = 0;
    return;
  }

  if (isFreezeTime) {
    inputMgr.input.forward = inputMgr.input.backward = inputMgr.input.left = inputMgr.input.right = inputMgr.input.jump = false;
    ctx.player.state.vx = ctx.player.state.vy = ctx.player.state.vz = 0;
    ctx.player.prevState.x = ctx.player.state.x;
    ctx.player.prevState.y = ctx.player.state.y;
    ctx.player.prevState.z = ctx.player.state.z;
    ctx.player.prevState.currentEyeHeight = ctx.player.state.currentEyeHeight;
    ctx.activeBoostCarrierId = null;
  } else {
    const wasGrounded = ctx.player.state.isGrounded;
    const prevVy = ctx.player.state.vy;
    const moveSpeed =
      activeWp.id === 'tactical-shield' && ctx.viewmodel.isShieldRaised
        ? KINEMATICS.SPEED_SHIELD_UP
        : activeWp.movementSpeed;

    const subtickRes = stepSubtickKinematics(
      ctx.player,
      inputMgr.input,
      subtickEvents,
      dt,
      moveSpeed,
      ctx.colliders,
      activeDesc.bounds,
      ctx.spatialGrid,
      activeDesc.ladders
    );
    if (subtickRes.evaluatedShot) {
      ctx.pendingSubtickShot = subtickRes.evaluatedShot;
    }

    if (ctx.botMimic) {
      ctx.botMimic.recordStep({
        x: ctx.player.state.x,
        y: ctx.player.state.y,
        z: ctx.player.state.z,
        yaw: inputMgr.input.yaw,
        pitch: inputMgr.input.pitch,
        crouch: ctx.player.state.isCrouching,
      });
      if (ctx.botMimic.isPlaying) {
        const mimicTarget =
          ctx.bots.find((b) => b.team !== settingsStore.settings.faction) ?? ctx.bots[0];
        ctx.botMimic.stepPlayback(mimicTarget);
      }
    }

    // Resolve CS2 2-man head boost, run-boost momentum transfer, and 3-man anti-totem slide
    _boostCarriersScratch.length = 0;
    for (let i = 0; i < ctx.bots.length; i++) {
      const b = ctx.bots[i];
      if (b.isDead) continue;
      _boostCarriersScratch.push({
        id: b.id,
        x: b.mesh.position.x,
        y: b.mesh.position.y,
        z: b.mesh.position.z,
        vx: b.vx,
        vz: b.vz,
        height: b.isCrouched ? KINEMATICS.CAPSULE_HEIGHT_CROUCH : KINEMATICS.CAPSULE_HEIGHT_STAND,
        isDead: false,
      });
    }
    const boostRes = resolvePlayerBoostSupport(
      ctx.player,
      _boostCarriersScratch,
      dt,
      moveSpeed,
      ctx.colliders,
      ctx.activeBoostCarrierId ?? null
    );
    ctx.activeBoostCarrierId = boostRes.carrierId;

    if (!wasGrounded && ctx.player.state.isGrounded && prevVy < -2.2) {
      ctx.viewmodel.notifyLanding(prevVy);
      ctx.audio.playLanding('CONCRETE', Math.abs(prevVy));
    }
  }

  if (net.isConnected) {
    net.sendInput(
      inputMgr.input,
      dt,
      activeWp.movementSpeed,
      ctx.player,
      activeWp.id,
      subtickEvents
    );
  }
}

const _utilThrowOrigin = new THREE.Vector3();
const _utilThrowDir = new THREE.Vector3();
const _utilThrowVel = new THREE.Vector3();
const _playerFeetScratch = new THREE.Vector3();

const customizerPromises = new WeakMap<GameContext, Promise<CustomizerUI>>();

export function buildBotRespawnOptions(ctx: GameContext): RespawnBotsOptions {
  const faction = settingsStore.settings.faction;
  const desc = getMapDescriptor(settingsStore.settings.mapId);
  return {
    playerTeam: faction,
    playerSpawn: { x: ctx.spawnPos.x, y: ctx.spawnPos.y, z: ctx.spawnPos.z },
    vanguardSpawn: desc.spawnPoints.VANGUARD_CT,
    syndicateSpawn: desc.spawnPoints.OBSIDIAN_T,
    colliders: ctx.colliders,
  };
}

export function getBotMapConfigForMap(mapId: ActiveMapId): BotMapConfig {
  switch (mapId) {
    case 'de_dust2':
      return DE_DUST2_BOT_MAP_CONFIG;
    default:
      return getSharedBotMapConfig(mapId);
  }
}

export function applyUpdatedMapGeometry(
  ctx: GameContext,
  updated?: { blocks: MapBlockCollider[]; colliders: AABBCollider[] }
): void {
  if (!updated) return;
  ctx.blocks = updated.blocks;
  ctx.colliders = updated.colliders;
  ctx.spatialGrid = new SpatialGrid(ctx.blocks, 6);
  ctx.audio.setMapAcoustics(ctx.blocks, ctx.spatialGrid);
  ctx.networkClient?.setMapColliders(ctx.colliders, ctx.spatialGrid);
  ctx.botAI?.setMapConfig(getBotMapConfigForMap(settingsStore.settings.mapId));
  if (!ctx.hasMatchStarted.value) {
    ctx.playerManager.respawnAllBots(ctx.bots, buildBotRespawnOptions(ctx));
  }
  for (const bot of ctx.bots) {
    bot.rig?.setRagdollWorld(ctx.blocks, ctx.spatialGrid);
  }
}

export function buildArenaMap(
  mapId: ActiveMapId,
  worldScene: THREE.Scene,
  droppedWeapons: DroppedWeaponManager,
  onDust2Ready?: (
    culler?: MapVisibilityCuller | null,
    config?: Cs2goMapConfig | null,
    updatedGeometry?: { blocks: MapBlockCollider[]; colliders: AABBCollider[] }
  ) => void,
  sceneManager?: SceneManager
): { blocks: MapBlockCollider[]; colliders: AABBCollider[]; bots: BotEntity[] } {
  switch (mapId) {
    case 'de_mirage':
      return buildCs2goArenaMap(mapId, worldScene, droppedWeapons, {
        capabilities: sceneManager
          ? {
              supportsBptc: sceneManager.supportsBptc,
              supportsS3tc: sceneManager.supportsS3tc,
              isSoftwareGl: sceneManager.isSoftwareGl,
            }
          : undefined,
        onGlbReady: ({ culler, config, blocks, colliders }) => {
          const desc = getMapDescriptor(mapId);
          const mapCenter = {
            x: (desc.bounds.minX + desc.bounds.maxX) * 0.5,
            y: (desc.spawnPoints.VANGUARD_CT.y + desc.spawnPoints.OBSIDIAN_T.y) * 0.5,
            z: (desc.bounds.minZ + desc.bounds.maxZ) * 0.5,
          };
          sceneManager?.applyCs2goConfigAtmosphere(config, mapCenter);
          onDust2Ready?.(
            culler ?? null,
            config ?? null,
            blocks && colliders ? { blocks, colliders } : undefined
          );
        },
        onTexturesHydrated: () => {
          sceneManager?.invalidateShadows();
        },
      });
    case 'de_anubis':
    case 'de_ancient':
      return buildProceduralActiveDutyMap(mapId, worldScene, () => {
        sceneManager?.prewarmShaders();
        onDust2Ready?.(null, null);
      });
    case 'cs_assault':
    case 'cs_italy':
    case 'cs_office_glb':
      return buildImportedGlbMap(mapId, worldScene, (updated) => {
        sceneManager?.prewarmShaders();
        onDust2Ready?.(null, null, updated);
      });
    default:
      return buildDeDust2Map(worldScene, () => {
        sceneManager?.prewarmShaders();
        onDust2Ready?.(null, null);
      });
  }
}

const teamChatBoundContexts = new WeakSet<GameContext>();
let lastOfflineBotReplyAt = 0;

function syncTeamChatTheme(faction: 'Vanguard' | 'Syndicate'): void {
  const accent = faction === 'Syndicate' ? '#e8b85a' : '#68a8e8';
  const form = document.getElementById('team-chat-form');
  const tag = document.getElementById('team-chat-prompt-tag');
  if (form) form.style.borderLeftColor = accent;
  if (tag) tag.style.color = accent;
}

function gatherOfflineParticipants(ctx: GameContext): MatchParticipantScore[] {
  const localTeam = settingsStore.settings.faction;
  const localCallsign = settingsStore.settings.callsign || 'Operator';
  const participants: MatchParticipantScore[] = [
    {
      id: 'player',
      name: localCallsign,
      team: localTeam,
      kills: ctx.playerManager.kills,
      deaths: ctx.playerManager.deaths,
      isLocalPlayer: true,
      isBot: false,
    },
  ];
  for (const b of ctx.bots) {
    participants.push({
      id: b.id,
      name: b.name,
      team: b.team,
      kills: b.kills,
      deaths: b.deaths,
      isLocalPlayer: false,
      isBot: true,
    });
  }
  return participants;
}

export function presentMatchEndMvp(
  ctx: GameContext,
  winner: 'Vanguard' | 'Syndicate',
  ctScore: number,
  tScore: number,
  participants: MatchParticipantScore[]
): void {
  ctx.isFiring.value = false;
  ctx.pendingFireTrigger.value = false;
  ctx.isInteracting.value = false;
  ctx.hud.setTeamChatInputOpen(false);
  ctx.radioComms?.toggleMenu(false);

  if (ctx.buyMenuUI?.isOpen) {
    const buyMenu = document.getElementById('buy-menu');
    if (buyMenu) buyMenu.style.display = 'none';
    ctx.buyMenuUI.isOpen = false;
  }
  ctx.sceneManager?.buyPreview.setActive(false);
  const sb = document.getElementById('scoreboard-modal');
  if (sb) sb.style.display = 'none';

  document.body.dataset.state = 'gameover';
  if (ctx.inputManager) {
    ctx.inputManager.uiState = 'GAME_OVER';
    ctx.inputManager.resetMovementInputs();
    ctx.inputManager.exitPointerLock();
  }

  ctx.hud.updateScores(ctScore, tScore);
  const summary = computeMatchMvp({ winner, ctScore, tScore, participants });
  ctx.hud.showMatchMvp(summary);
}

function resetMatchStatsAndLoadout(ctx: GameContext): void {
  ctx.playerManager.kills = 0;
  ctx.playerManager.deaths = 0;
  for (const b of ctx.bots) {
    b.kills = 0;
    b.deaths = 0;
  }
  ctx.economy.cash = ECONOMY.startingCash;
  ctx.economy.armor = 100;
  ctx.economy.hasHelmet = true;
  ctx.economy.hasDefuseKit = false;
  ctx.economy.hasNightVision = false;
  ctx.economy.practiceInfiniteUtility = false;
  ctx.economy.clearRoundPurchases();
  ctx.economy.ownedUtilities = {
    'smoke-grenade': 1,
    flashbang: 0,
    'he-grenade': 0,
    molotov: 0,
    incendiary: 0,
    decoy: 0,
    healthshot: 0,
  };
  ctx.inventory.slots[1] = {
    weaponId: 'garam-47',
    currentAmmo: WEAPONS['garam-47'].magCapacity,
    reserveAmmo: WEAPONS['garam-47'].reserveAmmo,
  };
  ctx.inventory.slots[2] = {
    weaponId: 'desert-eagle',
    currentAmmo: WEAPONS['desert-eagle'].magCapacity,
    reserveAmmo: WEAPONS['desert-eagle'].reserveAmmo,
  };
  ctx.inventory.slots[3] = {
    weaponId: 'garam-karambit',
    currentAmmo: 1,
    reserveAmmo: 0,
  };
  ctx.inventory.slots[4] = null;
  ctx.inventory.slots[5] = null;
  ctx.inventory.equipSlot(1, true);
  ctx.syncActiveWeapon();
  ctx.hud.clearTeamChat();
  ctx.hud.updateScores(0, 0);
  ctx.hud.updateScoreboard?.(
    0,
    0,
    ctx.economy.cash,
    ctx.bots,
    true,
    12,
    ctx.inventory.getActiveWeapon?.()?.id,
    0,
    0
  );
}

function cancelTeamChat(ctx: GameContext): void {
  ctx.hud.setTeamChatInputOpen(false);
  if (ctx.inputManager && ctx.inputManager.uiState === 'TEAM_CHAT') {
    ctx.inputManager.uiState = 'PLAYING';
    ctx.inputManager.requestPointerLock();
  }
}

function bindTeamChatAndMvpModals(ctx: GameContext): void {
  if (teamChatBoundContexts.has(ctx)) return;
  teamChatBoundContexts.add(ctx);
  syncTeamChatTheme(settingsStore.settings.faction);
  ctx.hud.setScoreboardAudioHandler((muted) => {
    ctx.audio.setMasterVolume(muted ? 0 : settingsStore.settings.masterVolume);
  });

  const chatForm = document.getElementById('team-chat-form') as HTMLFormElement | null;
  const chatInput = document.getElementById('team-chat-input') as HTMLInputElement | null;

  if (chatForm && chatInput) {
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawText = chatInput.value.trim();
      ctx.hud.setTeamChatInputOpen(false);
      if (ctx.inputManager && ctx.inputManager.uiState === 'TEAM_CHAT') {
        ctx.inputManager.uiState = 'PLAYING';
        ctx.inputManager.requestPointerLock();
      }
      if (!rawText) return;

      const faction = settingsStore.settings.faction;
      const callsign = settingsStore.settings.callsign || 'Operator';
      const desc = getMapDescriptor(settingsStore.settings.mapId);
      const callout = desc.getCalloutName(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);

      if (ctx.networkClient?.isConnected) {
        ctx.networkClient.sendTeamChat(rawText);
      } else {
        ctx.hud.addTeamChatMessage({
          senderName: callsign,
          team: faction,
          text: rawText,
          callout,
          isLocal: true,
        });

        const now = Date.now();
        if (now - lastOfflineBotReplyAt >= 3500) {
          const ally = ctx.bots.find((b) => b.team === faction && !b.isDead);
          if (ally) {
            lastOfflineBotReplyAt = now;
            const lower = rawText.toLowerCase();
            const reply = lower.includes('a')
              ? 'Copy that, covering A site lanes.'
              : lower.includes('b')
                ? 'Roger, rotating toward B sector.'
                : 'Copy, on your call.';
            window.setTimeout(() => {
              ctx.hud.addTeamChatMessage({
                senderName: ally.name,
                team: faction,
                text: reply,
              });
            }, 420);
          }
        }
      }
    });

    chatInput.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelTeamChat(ctx);
      }
    });
  }

  const playAgainBtn = document.getElementById('mvp-play-again-btn');
  if (playAgainBtn) {
    playAgainBtn.addEventListener('click', () => {
      ctx.hud.hideMatchMvp();
      resetMatchStatsAndLoadout(ctx);
      ctx.hasMatchStarted.value = true;
      ctx.sceneManager?.restoreMatchWorldVisuals(ctx.bots, settingsStore.settings.fov);
      ctx.roundManager?.startMatch();
      const blocker = document.getElementById('blocker');
      const overlay = document.getElementById('ui-overlay');
      if (blocker) blocker.style.display = 'none';
      if (overlay) overlay.style.display = 'block';
      document.body.dataset.state = 'playing';
      if (ctx.inputManager) {
        ctx.inputManager.uiState = 'PLAYING';
        ctx.inputManager.requestPointerLock();
      }
    });
  }

  const lobbyBtn = document.getElementById('mvp-lobby-btn');
  if (lobbyBtn) {
    lobbyBtn.addEventListener('click', () => {
      ctx.hud.hideMatchMvp();
      resetMatchStatsAndLoadout(ctx);
      ctx.hasMatchStarted.value = false;
      ctx.networkClient?.disconnect();
      const blocker = document.getElementById('blocker');
      const overlay = document.getElementById('ui-overlay');
      if (overlay) overlay.style.display = 'none';
      if (blocker) blocker.style.display = 'flex';
      document.body.dataset.state = 'title';
      if (ctx.inputManager) {
        ctx.inputManager.uiState = 'PAUSED';
      }
    });
  }
}

export function initCS16Systems(ctx: GameContext, mapDesc: MapDescriptor): void {
  ctx.breakableProps = new BreakablePropManager(ctx.worldScene, ctx.audio, ctx.effects);
  ctx.sprayManager = new SprayManager(ctx.worldScene, ctx.audio, ctx.hud);
  ctx.radioComms = new RadioCommsManager(ctx.audio, ctx.hud);
  ctx.hostageManager = new HostageManager(ctx.worldScene, ctx.audio, ctx.hud);
  ctx.chickens?.dispose();
  ctx.chickens = new ChickenAmbientManager(ctx.worldScene);
  ctx.nvgActive = { value: false };
  ctx.noclipActive = { value: false };
  if (!ctx.consoleBridge) {
    ctx.consoleBridge = new ConsoleBridge(ctx);
  }
  ctx.consoleBridge.runAutoexecIfSaved();
  if (!ctx.votePanel) {
    ctx.votePanel = new VotePanelUI({
      onVoteCastOnline: (vote) => ctx.networkClient?.sendCastVote(vote),
      onOfflineVotePassed: (issue, target) => {
        if (issue === 'timeout' && ctx.roundManager) {
          ctx.roundManager.phaseTimer += 60;
          ctx.hud.addRadioMessage('Tactical Timeout (+60s) Passed');
        } else if (issue === 'changelevel' && target) {
          switchActiveMap(ctx, target as ActiveMapId);
        }
      },
    });
  }
  if (!ctx.gsiPublisher) {
    ctx.gsiPublisher = new GsiPublisher();
  }
  if (!ctx.broadcastHud) {
    ctx.broadcastHud = new BroadcastHudOverlay();
  }
  ctx.nadeAnnotations?.dispose();
  ctx.nadeAnnotations = new NadeAnnotationRenderer(ctx.worldScene);
  ctx.nadeAnnotations.setMap(mapDesc.id, ctx.economy.practiceInfiniteUtility);
  if (!ctx.botMimic) ctx.botMimic = new BotMimicRecorder();
  if (!ctx.analyticsTracker) ctx.analyticsTracker = new MatchAnalyticsTracker();
  if (!ctx.cstvRecorder) ctx.cstvRecorder = new CstvReplayRecorder(mapDesc.id, 64);
  if (!ctx.cstvPlayer) ctx.cstvPlayer = new CstvReplayPlayerUI(ctx.cstvRecorder);
  if (!ctx.cstvFrameDivider) ctx.cstvFrameDivider = { value: 0 };
  ctx.weaponController?.setBreakableManager(ctx.breakableProps);
  bindTeamChatAndMvpModals(ctx);

  const mutableColliders = [...ctx.colliders];
  ctx.breakableProps.initForMap(mapDesc.breakables, mutableColliders);
  ctx.colliders = mutableColliders;
  ctx.networkClient?.setMapColliders(ctx.colliders, ctx.spatialGrid);
  ctx.playerManager.respawnAllBots(ctx.bots, buildBotRespawnOptions(ctx));

  ctx.hostageManager.configure(false, mapDesc.hostageSpawns, mapDesc.rescueZones);
  ctx.roundManager?.setObjectiveType('bomb');
  ctx.sceneManager?.setLobbyCameraForMap(mapDesc.id, mapDesc);
  if (ctx.sceneManager) {
    ctx.sceneManager.onAfterRenderOverlay = (renderer, w, h) =>
      ctx.practiceSuite?.renderPipOverlay(renderer, w, h);
  }
  if (settingsStore.settings.equippedCharmId) {
    ctx.viewmodel.setWeaponCharm(settingsStore.settings.equippedCharmId);
  }

  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__garamMatchTest = {
      simulateMatchEnd: (
        winner: 'Vanguard' | 'Syndicate',
        ctScore: number,
        tScore: number,
        playerKills = 18,
        playerDeaths = 4
      ) => {
        ctx.playerManager.kills = playerKills;
        ctx.playerManager.deaths = playerDeaths;
        if (ctx.roundManager) {
          ctx.roundManager.ctScore = ctScore;
          ctx.roundManager.tScore = tScore;
          ctx.roundManager.phase = 'MATCH_OVER';
        }
        presentMatchEndMvp(ctx, winner, ctScore, tScore, gatherOfflineParticipants(ctx));
      },
      getScores: () => ({
        ctScore: ctx.roundManager?.ctScore ?? 0,
        tScore: ctx.roundManager?.tScore ?? 0,
        playerKills: ctx.playerManager.kills,
        playerDeaths: ctx.playerManager.deaths,
        uiState: ctx.inputManager?.uiState ?? 'PAUSED',
      }),
      getMapStatus: () => {
        const root = ctx.worldScene.children.find((c) => c.userData?.isMapRoot);
        let meshCount = 0;
        let texturedMats = 0;
        let untexturedMats = 0;
        const seen = new Set<THREE.Material>();
        if (root) {
          root.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            meshCount++;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              if (seen.has(m)) continue;
              seen.add(m);
              const std = m as THREE.MeshStandardMaterial;
              if (std.map) texturedMats++;
              else untexturedMats++;
            }
          });
        }
        return {
          mapId: settingsStore.settings.mapId,
          rootName: root?.name ?? null,
          hydrationDone: Boolean(root?.userData?.hydrationDone),
          meshCount,
          texturedMats,
          untexturedMats,
          childNames: root ? root.children.map((c) => c.name) : [],
        };
      },
    };
  }
}

export function switchActiveMap(ctx: GameContext, mapId: ActiveMapId): void {
  const desc = getMapDescriptor(mapId);

  ctx.spectator.stop();
  ctx.droppedWeapons.clearAll();
  ctx.utilityManager.resetRound();
  ctx.radar.clearSpotted();
  ctx.effects.clearAll();
  ctx.sprayManager?.clearAll();
  ctx.radioComms?.resetRound();
  if (ctx.nvgActive) ctx.nvgActive.value = false;
  ctx.hud.setNightVision(false);

  for (const bot of ctx.bots) {
    bot.rig?.dispose();
    ctx.worldScene.remove(bot.mesh);
  }
  const toRemove: THREE.Object3D[] = [];
  for (const child of ctx.worldScene.children) {
    if (child.userData?.isMapRoot) {
      toRemove.push(child);
    }
  }
  for (const root of toRemove) {
    const ac = root.userData?.abortController as AbortController | undefined;
    if (ac && typeof ac.abort === 'function') ac.abort();
    const hydrated = root.userData?.hydratedTextures as THREE.Texture[] | undefined;
    if (Array.isArray(hydrated)) {
      for (const tex of hydrated) tex.dispose();
      hydrated.length = 0;
    }
    ctx.worldScene.remove(root);
    AssetManager.disposeObject3D(root, true);
  }

  ctx.sceneManager?.setMapVisibility(null);
  ctx.sceneManager?.configureMapAtmosphere(mapId);
  ctx.sceneManager?.setLobbyCameraForMap(mapId, desc);
  void ctx.sceneManager?.loadMapHdrEnvironment(mapId);

  const mapData = buildArenaMap(
    mapId,
    ctx.worldScene,
    ctx.droppedWeapons,
    (culler, _cfg, updated) => {
      applyUpdatedMapGeometry(ctx, updated);
      ctx.sceneManager?.setMapVisibility(culler ?? null);
      if (ctx.renderer) {
        ctx.radar.bakeFromScene(ctx.renderer, ctx.worldScene);
      }
      ctx.sceneManager?.invalidateShadows();
    },
    ctx.sceneManager
  );

  const mutableColliders = [...mapData.colliders];
  ctx.breakableProps?.initForMap(desc.breakables, mutableColliders);
  ctx.blocks = mapData.blocks;
  ctx.colliders = mutableColliders;
  ctx.bots = mapData.bots;
  ctx.spatialGrid = new SpatialGrid(mapData.blocks, 6);

  ctx.economy.setSpawnZones(desc.spawnZones);
  ctx.utilityManager.setMapBounds(desc.bounds);
  ctx.audio.setMapAcoustics(ctx.blocks, ctx.spatialGrid);
  if (desc.id === 'de_dust2' || desc.id === 'cs2_dust2') {
    void ctx.audio.loadMapAcousticsBinary();
  }
  ctx.roundManager?.setBombsites(desc.bombsites);
  ctx.hostageManager?.configure(
    desc.objectiveType === 'hostage',
    desc.hostageSpawns,
    desc.rescueZones
  );
  ctx.roundManager?.setObjectiveType(desc.objectiveType);
  ctx.botAI?.setMapConfig(getBotMapConfigForMap(mapId));
  ctx.networkClient?.setMapColliders(ctx.colliders, ctx.spatialGrid);

  ctx.radar.configureMap(desc.bounds, desc.bombsites, desc.isGlbArena);
  if (ctx.renderer) {
    ctx.radar.bakeFromScene(ctx.renderer, ctx.worldScene);
  }
  ctx.sceneManager?.invalidateShadows();

  const scoreboardTitle = document.querySelector('#scoreboard-modal h2');
  if (scoreboardTitle) {
    scoreboardTitle.textContent = `${desc.id.toUpperCase()} — 5V5 COMPETITIVE MR12`;
  }

  const faction = settingsStore.settings.faction;
  const factionSpawn =
    faction === 'Syndicate' ? desc.spawnPoints.OBSIDIAN_T : desc.spawnPoints.VANGUARD_CT;
  ctx.spawnPos.x = factionSpawn.x;
  ctx.spawnPos.y = factionSpawn.y;
  ctx.spawnPos.z = factionSpawn.z;

  const initialYaw = desc.initialYaw[faction];
  ctx.weaponController?.resetRoundCombatState();
  ctx.cameraPunchPitch.value = 0;
  ctx.isFiring.value = false;
  ctx.pendingFireTrigger.value = false;
  ctx.isInteracting.value = false;
  ctx.inputManager?.resetMovementInputs();
  ctx.playerManager.reset(ctx.spawnPos, initialYaw);
  if (ctx.inputManager) {
    ctx.inputManager.input.yaw = initialYaw;
    ctx.inputManager.input.pitch = 0;
    ctx.inputManager.mouseDeltaX = 0;
    ctx.inputManager.mouseDeltaY = 0;
  }
  ctx.worldCamera.position.set(ctx.spawnPos.x, ctx.spawnPos.y + KINEMATICS.EYE_HEIGHT_STAND, ctx.spawnPos.z);
  ctx.worldCamera.rotation.set(0, initialYaw, 0, 'YXZ');
  ctx.worldCamera.updateMatrixWorld(true);
  ctx.viewmodel.resetMotionState();
  ctx.playerManager.respawnAllBots(ctx.bots, buildBotRespawnOptions(ctx));
  ctx.hud.resetRoundKills();
  ctx.hud.setFactionTheme(faction);
  ctx.hud.updateScoreboard?.(
    ctx.playerManager.kills,
    ctx.playerManager.deaths,
    ctx.economy.cash,
    ctx.bots,
    ctx.playerManager.playerHealth > 0,
    12,
    ctx.inventory.getActiveWeapon?.()?.id,
    ctx.roundManager?.ctScore ?? 0,
    ctx.roundManager?.tScore ?? 0
  );
}

export function ensureCustomizer(ctx: GameContext): Promise<CustomizerUI> {
  if (ctx.customizer) return Promise.resolve(ctx.customizer);
  const inflight = customizerPromises.get(ctx);
  if (inflight) return inflight;

  const loader = import('../ui/CustomizerUI.js').then(({ CustomizerUI: CustomizerCtor }) => {
    const instance = new CustomizerCtor(buildCustomizerCallbacks(ctx));
    ctx.customizer = instance;
    return instance;
  });
  customizerPromises.set(ctx, loader);
  return loader;
}

export function buildNetworkCallbacks(ctx: GameContext): NetworkClientCallbacks {
  return {
    onKillfeed: (text: string) => ctx.hud.addKillfeed(text),
    onScoresUpdated: (ct: number, t: number) => ctx.hud.updateScores(ct, t),
    onMapSync: (serverMapId: MapId) => {
      const nextId = serverMapId as ActiveMapId;
      if (nextId !== settingsStore.settings.mapId) {
        settingsStore.update('mapId', nextId);
        const sel = document.getElementById('map-selector') as HTMLSelectElement | null;
        if (sel) sel.value = nextId;
        switchActiveMap(ctx, nextId);
      }
    },
    onEconomySync: (payload) => {
      ctx.economy.cash = payload.cash;
      ctx.economy.armor = payload.armor;
      ctx.economy.hasHelmet = payload.hasHelmet;
      ctx.economy.hasDefuseKit = payload.hasDefuseKit;

      for (const weaponId of payload.ownedWeapons) {
        const def = WEAPONS[weaponId];
        if (!def) continue;
        const slot = def.slot as SlotNumber;
        if (slot === 1 || slot === 2) {
          const existing = ctx.inventory.slots[slot];
          if (!existing || existing.weaponId !== def.id) {
            ctx.inventory.slots[slot] = {
              weaponId: def.id,
              currentAmmo: def.magCapacity,
              reserveAmmo: def.reserveAmmo,
            };
          }
        }
      }
      ctx.syncActiveWeapon();
    },
    onUtilityEvent: (evt) => {
      const validTypes: UtilityType[] = [
        'smoke-grenade',
        'flashbang',
        'he-grenade',
        'molotov',
        'incendiary',
        'decoy',
      ];
      if (!validTypes.includes(evt.utilityType as UtilityType)) return;
      _utilThrowOrigin.set(evt.origin.x, evt.origin.y, evt.origin.z);
      _utilThrowDir.set(evt.direction.x, evt.direction.y, evt.direction.z);
      _utilThrowVel.set(evt.velocity.x, evt.velocity.y, evt.velocity.z);
      ctx.utilityManager.throwGrenade(
        evt.utilityType as UtilityType,
        _utilThrowOrigin,
        _utilThrowDir,
        _utilThrowVel,
        'long'
      );
    },
    onLocalStateSync: (state) => {
      if (state.health < ctx.playerManager.playerHealth || state.armor < ctx.economy.armor) {
        ctx.economy.invalidateEquipmentReceiptsOnDamage();
      }
      ctx.playerManager.playerHealth = state.health;
      ctx.economy.armor = state.armor;
      if (state.hasHelmet !== undefined) ctx.economy.hasHelmet = state.hasHelmet;
      if (state.hasDefuseKit !== undefined) ctx.economy.hasDefuseKit = state.hasDefuseKit;
      const activeSlot = ctx.inventory.getActiveSlotState();
      if (activeSlot && activeSlot.weaponId === state.activeWeapon) {
        activeSlot.currentAmmo = state.currentAmmo;
        activeSlot.reserveAmmo = state.reserveAmmo;
      }
    },
    onRadioBroadcast: (payload) => {
      ctx.audio.playRadioClick?.(payload.text, 1.0);
      ctx.hud.addRadioMessage(`[RADIO] ${payload.senderName}: "${payload.text}"`);
    },
    onTeamChatBroadcast: (payload) => {
      ctx.hud.addTeamChatMessage({
        senderName: payload.senderName,
        team: payload.team,
        text: payload.text,
        isLocal: payload.senderId === ctx.networkClient?.localPlayerId,
      });
    },
    onMatchComplete: (winner, ctScore, tScore, participants) => {
      presentMatchEndMvp(ctx, winner, ctScore, tScore, participants);
    },
    onBreakableBroken: (blockId: string) => {
      ctx.breakableProps?.applyDamage(blockId, 999);
    },
    onSprayEvent: (payload) => {
      ctx.sprayManager?.spawnSprayAt(
        payload.emblemId as SprayEmblemId,
        new THREE.Vector3(payload.pos.x, payload.pos.y, payload.pos.z),
        new THREE.Vector3(payload.normal.x, payload.normal.y, payload.normal.z)
      );
    },
    onVoteState: (payload) => {
      ctx.votePanel?.applyServerVoteState(payload);
    },
  };
}

export function buildUtilityCallbacks(ctx: GameContext): UtilityCallbacks {
  return {
    onFlashPlayer: (dur: number) => ctx.hud.triggerFlashEffect(dur),
    onFlashbangExploded: (flashPos: THREE.Vector3) => {
      ctx.botAI?.onFlashbangExploded(flashPos, ctx.bots);
    },
    onPlayerDamage: (dmg: number) => {
      ctx.playerManager.damagePlayer(
        dmg,
        null,
        ctx.worldCamera.position,
        ctx.inputManager?.input.yaw ?? 0,
        ctx.bots,
        true,
        0
      );
    },
    onKillfeed: (text: string) => {
      if (text.includes('eliminated')) {
        ctx.hud.addKillfeed(text);
      } else {
        ctx.hud.addRadioMessage(text);
      }
    },
  };
}

export function buildBotAICallbacks(ctx: GameContext): BotAISystemCallbacks {
  return {
    onBotShootPlayer: (
      bot: BotEntity,
      dmg: number,
      _hitZone: HitZone,
      isHeadshot: boolean,
      _penetrated: number,
      armorDamage = 0
    ) => {
      ctx.combatReport.recordDamageTaken(bot.id, bot.name, dmg, isHeadshot);
      const botWeaponId =
        bot.weaponId && WEAPONS[bot.weaponId]
          ? bot.weaponId
          : bot.team === 'Syndicate'
            ? 'garam-47'
            : 'vanguard-m4';
      // RaycastEngine already computed armor-penetration damage and armor durability loss
      ctx.playerManager.damagePlayer(
        dmg,
        bot.mesh.position,
        ctx.worldCamera.position,
        ctx.inputManager?.input.yaw ?? 0,
        ctx.bots,
        true,
        armorDamage,
        {
          name: bot.name,
          team: bot.team,
          weaponId: botWeaponId,
          isHeadshot,
        }
      );
      ctx.audio.playGunshot(botWeaponId, bot.mesh.position, ctx.worldCamera.position, ctx.blocks);
    },
    onBotShootBot: (
      s: BotEntity,
      v: BotEntity,
      dmg: number,
      _hz: HitZone,
      hs: boolean,
      pen: number,
      armorDamage = 0
    ) => {
      ctx.playerManager.handleBotDamagedByBot(
        s,
        v,
        dmg,
        hs,
        pen,
        ctx.blocks,
        ctx.worldCamera.position,
        ctx.bots,
        armorDamage
      );
    },
    onBotSpawnTracer: (from: THREE.Vector3, to: THREE.Vector3, weaponId?: string) =>
      ctx.effects.spawnTracer(from, to, weaponId || 'garam-47'),
    onBotSpawnDecal: (pt: THREE.Vector3, norm: THREE.Vector3, mat: SurfaceMaterial) =>
      ctx.effects.spawnBulletDecal(pt, norm, mat),
    onBotThrowUtility: (bot: BotEntity, type: 'smoke' | 'flash' | 'molotov', target: THREE.Vector3) => {
      _utilThrowDir.copy(target).sub(bot.mesh.position).normalize();
      _utilThrowOrigin.copy(bot.mesh.position).setY(bot.mesh.position.y + 1.6);
      const utilMap: Record<'smoke' | 'flash' | 'molotov', UtilityType> = {
        smoke: 'smoke-grenade',
        flash: 'flashbang',
        molotov: 'molotov',
      };
      ctx.utilityManager.throwGrenade(utilMap[type], _utilThrowOrigin, _utilThrowDir, _utilThrowVel, 'long');
    },
    onBotRadioCallout: (bot: BotEntity, message: string) => {
      ctx.audio.playRadioChirp();
      ctx.hud.addRadioMessage(`${bot.name}: "${message}"`);
    },
  };
}

export function buildWeaponControllerCallbacks(ctx: GameContext): WeaponCombatCallbacks {
  return {
    onKill: (k: string, b: BotEntity, hs: boolean, wp: string, r: number, modifiers) => {
      ctx.playerManager.handlePlayerKill(k, b, hs, wp, r, ctx.bots, modifiers);
      ctx.viewmodel.setStatTrakCount(ctx.playerManager.kills);
    },
    getSmokeOccluders: () => ctx.utilityManager.getActiveSmokeOccluders(),
    isLocalFlashed: () =>
      typeof performance !== 'undefined' && performance.now() < ctx.hud.isFlashedUntilMs,
    onCameraPunch: (pitchRad: number) => {
      ctx.cameraPunchPitch.value = Math.min(0.18, ctx.cameraPunchPitch.value + pitchRad);
    },
    onScopeChanged: (zoomStage: number, fov: number, sens: number, scopeMode?: 'none' | 'sniper' | 'optical-aug' | 'optical-sg553') => {
      ctx.worldCamera.fov = fov;
      ctx.worldCamera.updateProjectionMatrix();
      ctx.hud.setScopeOverlay(scopeMode ?? (zoomStage > 0 ? 'sniper' : 'none'));
      const scopedSens = sens * settingsStore.settings.scopedSensitivityMultiplier;
      ctx.inputManager?.setSensitivity(scopedSens);
    },
    onSyncWeapon: () => ctx.syncActiveWeapon(),
    onUtilityThrown: () => ctx.hud.addRadioMessage('Tactical Smoke Deployed'),
    onHitmarker: (headshot: boolean) => ctx.hud.triggerHitmarker(headshot),
    onBulletImpact: (point: THREE.Vector3) => {
      if (ctx.practiceSuite?.showImpacts) {
        ctx.practiceSuite.spawnImpactPair({ x: point.x, y: point.y, z: point.z });
      }
    },
    onRadioNotice: (message: string) => ctx.hud.addRadioMessage(message),
    onBreakableHit: (blockId: string) => ctx.networkClient?.sendBreakableHit(blockId, 100),
    onSecondaryToggle: (weaponId: string, action: 'silencer' | 'burst' | 'shield') => {
      ctx.networkClient?.sendSecondaryToggle(weaponId, action);
    },
    onFire: (weapon: WeaponDef, isScoped: boolean, rayDir: THREE.Vector3, isSecondaryMelee: boolean) => {
      // Alert nearby hostile bots & Dust2 chickens to gunshot acoustic signature, and punch dynamic smoke holes
      if (weapon.category !== 'melee') {
        const carveKind: SmokeCarveWeaponKind =
          weapon.category === 'sniper'
            ? 'sniper'
            : weapon.category === 'shotgun'
              ? 'shotgun'
              : weapon.category === 'smg'
                ? 'smg'
                : weapon.category === 'pistol'
                  ? 'pistol'
                  : 'rifle';
        ctx.utilityManager.punchSmokeHole(ctx.worldCamera.position, rayDir, 65, carveKind);
        ctx.chickens?.scareNear(ctx.worldCamera.position, 16);
        const isSuppressed =
          (weapon.id === 'vanguard-m4' || weapon.id === 'usp-s') &&
          ctx.inventory.isSilencerAttached(weapon.id);
        ctx.botAI?.onSoundEvent({
          type: isSuppressed ? 'suppressed_gunfire' : 'gunfire',
          pos: ctx.worldCamera.position,
          radius: isSuppressed ? 24 : 48,
          team: settingsStore.settings.faction,
          timestamp: Date.now(),
        });
      }
      if (ctx.networkClient?.isConnected && ctx.inputManager) {
        const subtickFraction = ctx.pendingSubtickShot?.fraction;
        ctx.networkClient.sendFire(
          rayDir,
          weapon.id,
          ctx.pendingSubtickShot?.yaw ?? ctx.inputManager.input.yaw,
          ctx.pendingSubtickShot?.pitch ?? ctx.inputManager.input.pitch,
          isSecondaryMelee,
          isScoped,
          subtickFraction
        );
      }
    },
  };
}

export function buildRoundCallbacks(ctx: GameContext): RoundCallbacks {
  return {
    onPhaseChanged: (phase: RoundPhase, round: number) => {
      if (phase === 'FREEZE_TIME') {
        ctx.audio.playMusicCue?.(null);
        ctx.combatReport.resetRound();
        ctx.spectator.stop();
        if (ctx.roundManager) {
          ctx.botAI?.startNewRound(round, ctx.bots, ctx.roundManager.ctLossStreak, ctx.roundManager.tLossStreak);
        }
        ctx.hud.showCenterBanner(`ROUND ${round}`, 'FREEZE TIME — REQUISITION WEAPONS [B]', 3000);
      } else if (phase === 'BOMB_ARMED') {
        ctx.audio.playMusicCue?.('bomb');
      } else if (phase === 'ROUND_LIVE') {
        const objType = ctx.roundManager?.objectiveType ?? 'bomb';
        const objective =
          objType === 'hostage'
            ? settingsStore.settings.faction === 'Vanguard'
              ? 'RESCUE HOSTAGES [E] TO EXTRACTION ZONE'
              : 'DEFEND HOSTAGES FROM VANGUARD'
            : objType === 'elimination'
              ? 'ELIMINATE ALL HOSTILE OPERATORS'
              : settingsStore.settings.faction === 'Syndicate'
                ? 'PLANT PULSE CORE AT SITE A OR B'
                : 'DEFEND SITES A & B';
        ctx.hud.showCenterBanner('LIVE', objective, 1800);
      }
    },
    onTimerTick: (timeRemaining: number, isBombArmed: boolean) =>
      ctx.hud.updateRoundTimer(timeRemaining, isBombArmed),
    onPlantProgress: (p: number) => ctx.hud.updateInteractionBar(p, 'PLANTING PULSE CORE...'),
    onDefuseProgress: (p: number) => ctx.hud.updateInteractionBar(p, 'DEFUSING PULSE CORE...'),
    onBombDetonated: (bombPos: THREE.Vector3) => {
      const origin = { x: bombPos.x, y: bombPos.y + 0.25, z: bombPos.z };
      const playerTarget = { x: ctx.player.state.x, y: ctx.player.state.y + 1.1, z: ctx.player.state.z };
      if (ctx.playerManager.playerHealth > 0) {
        const res = calculateBakedBombDamage(origin, playerTarget, ctx.blocks, ctx.economy.armor, ctx.spatialGrid);
        if (res.healthDamage > 0) {
          ctx.playerManager.damagePlayer(
            res.healthDamage,
            bombPos,
            ctx.worldCamera.position,
            ctx.inputManager?.input.yaw ?? 0,
            ctx.bots,
            true,
            res.armorDamage,
            {
              name: 'C4 Explosive',
              team: 'Syndicate',
              weaponId: 'c4',
            }
          );
        }
      }
      for (const bot of ctx.bots) {
        if (bot.isDead) continue;
        const botTarget = { x: bot.mesh.position.x, y: bot.mesh.position.y + 1.1, z: bot.mesh.position.z };
        const res = calculateBakedBombDamage(origin, botTarget, ctx.blocks, bot.armor, ctx.spatialGrid);
        if (res.healthDamage > 0) {
          bot.armor = Math.max(0, bot.armor - Math.round(res.armorDamage));
          bot.health = Math.max(0, bot.health - Math.round(res.healthDamage));
          if (bot.health <= 0) {
            bot.isDead = true;
            bot.deaths++;
          }
        }
      }
    },
    onRoundWon: (winner: 'Vanguard' | 'Syndicate', reason: string, ctScore: number, tScore: number) => {
      ctx.hud.updateScores(ctScore, tScore);
      const localTeam = settingsStore.settings.faction;
      const didWin = winner === localTeam;

      const highlights: RoundHighlight[] = [
        {
          id: 'local',
          name: settingsStore.settings.callsign || 'Operator',
          team: localTeam,
          kills: ctx.playerManager.kills,
          headshots: 0,
          knives: 0,
          grenades: 0,
        },
        ...ctx.bots.map((b) => ({
          id: b.id,
          name: b.name,
          team: b.team,
          kills: b.kills,
          headshots: 0,
          knives: 0,
          grenades: 0,
        })),
      ];
      const winningDeaths = ctx.bots.filter((b) => b.team === winner && b.isDead).length +
        (localTeam === winner && ctx.playerManager.playerHealth <= 0 ? 1 : 0);
      const factInput = {
        winner,
        reason,
        durationSec: Math.max(1, ECONOMY.roundLiveSec - (ctx.roundManager?.phaseTimer ?? 0)),
        enemyCount: highlights.filter((p) => p.team !== winner).length,
        winningDeaths,
        players: highlights,
      };
      const mvpAward = selectRoundMvp(factInput);
      const funFact = selectRoundFunFact(factInput);
      const mvpName = mvpAward?.name ?? (settingsStore.settings.callsign || 'Operator');

      ctx.hud.recordRoundOutcome(winner, reason, ctx.roundManager?.matchSim.maxRounds ?? 24);
      ctx.hud.showRoundWinRibbon(winner, reason, mvpName, 4500, funFact, mvpAward?.reason);
      ctx.analyticsTracker?.recordPlayerRound('local', {
        kills: ctx.hud.roundKillCount,
        headshotKills: 0,
        assists: 0,
        survived: ctx.playerManager.playerHealth > 0,
        tradedWithin5Sec: false,
        damageDealt: ctx.hud.roundKillCount * 100,
        utilityDamageDealt: 0,
      });
      ctx.cstvRecorder?.addBookmark({
        tick: ctx.cstvFrameDivider?.value ?? 0,
        round: ctx.roundManager?.roundNumber ?? 1,
        kind: reason.includes('DETONAT') ? 'bomb_plant' : 'round_start',
        label: `${winner} — ${reason}`,
      });
      ctx.audio.playMusicCue?.(didWin ? 'win' : 'lose');
      ctx.combatReport.show();

      const lossStreak =
        localTeam === 'Vanguard'
          ? (ctx.roundManager?.ctLossStreak ?? 0)
          : (ctx.roundManager?.tLossStreak ?? 0);
      const payout = ctx.economy.awardRoundEndPayout(
        didWin,
        lossStreak,
        reason.includes('Defused') || reason.includes('Detonated')
      );
      ctx.hud.addRadioMessage(`Round End Payout: +$${payout}`);
    },
    onResetRound: () => {
      const desc = getMapDescriptor(settingsStore.settings.mapId);
      const faction = settingsStore.settings.faction;
      const factionSpawn =
        faction === 'Syndicate' ? desc.spawnPoints.OBSIDIAN_T : desc.spawnPoints.VANGUARD_CT;
      ctx.spawnPos.x = factionSpawn.x;
      ctx.spawnPos.y = factionSpawn.y;
      ctx.spawnPos.z = factionSpawn.z;
      const initialYaw = desc.initialYaw[faction];

      // Instant CS2 hard-cut round reset: stop deathcam, zero camera roll/punch/zoom, lock kinematics to spawn floor
      ctx.spectator.stop();
      ctx.weaponController?.resetRoundCombatState();
      ctx.cameraPunchPitch.value = 0;
      ctx.isFiring.value = false;
      ctx.pendingFireTrigger.value = false;
      ctx.isInteracting.value = false;
      ctx.inputManager?.resetMovementInputs();

      ctx.droppedWeapons.clearAll();
      ctx.economy.clearRoundPurchases();
      if (desc.floorWeaponSpawns.length > 0) {
        const zeroDir = new THREE.Vector3(0, 0, 0);
        for (const fw of desc.floorWeaponSpawns) {
          const def = WEAPONS[fw.weaponId];
          if (def) {
            ctx.droppedWeapons.dropWeapon(
              def.id,
              def.magCapacity,
              def.reserveAmmo,
              new THREE.Vector3(fw.pos.x, fw.pos.y + 0.25, fw.pos.z),
              zeroDir
            );
          }
        }
      }
      ctx.breakableProps?.resetRound();
      ctx.radioComms?.resetRound();
      ctx.tacticalPings?.resetRound();
      ctx.hostageManager?.resetRound(desc.hostageSpawns);
      if (ctx.nvgActive) ctx.nvgActive.value = false;
      ctx.hud.setNightVision?.(false);
      ctx.utilityManager.resetRound();
      ctx.effects.clearAll();
      ctx.radar.clearSpotted();
      ctx.playerManager.reset(ctx.spawnPos, initialYaw);
      if (ctx.roundManager?.matchSim.rules.freeArmorAndHelmet) {
        ctx.economy.armor = 100;
        ctx.economy.hasHelmet = true;
      }
      if (ctx.roundManager?.matchSim.rules.freeDefuseKit && faction === 'Vanguard') {
        ctx.economy.hasDefuseKit = true;
      }
      if (ctx.inputManager) {
        ctx.inputManager.input.yaw = initialYaw;
        ctx.inputManager.input.pitch = 0;
        ctx.inputManager.mouseDeltaX = 0;
        ctx.inputManager.mouseDeltaY = 0;
      }
      ctx.worldCamera.position.set(
        ctx.spawnPos.x,
        ctx.spawnPos.y + KINEMATICS.EYE_HEIGHT_STAND,
        ctx.spawnPos.z
      );
      ctx.worldCamera.rotation.set(0, initialYaw, 0, 'YXZ');
      ctx.worldCamera.updateMatrixWorld(true);
      ctx.viewmodel.resetMotionState();
      ctx.hud.resetRoundKills();
      ctx.hud.setFactionTheme(faction);
      ctx.hud.setHudHue?.(settingsStore.settings.hudHue);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && window.location?.protocol !== 'file:') {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }

      ctx.playerManager.respawnAllBots(ctx.bots, buildBotRespawnOptions(ctx));
      for (let s = 1; s <= 3; s++) {
        const state = ctx.inventory.slots[s as SlotNumber];
        if (state && WEAPONS[state.weaponId]) {
          const def = WEAPONS[state.weaponId];
          state.currentAmmo = def.magCapacity;
          state.reserveAmmo = def.reserveAmmo;
        }
      }
      ctx.syncActiveWeapon();
      ctx.hud.updateScoreboard?.(
        ctx.playerManager.kills,
        ctx.playerManager.deaths,
        ctx.economy.cash,
        ctx.bots,
        ctx.playerManager.playerHealth > 0,
        12,
        ctx.inventory.getActiveWeapon?.()?.id,
        ctx.roundManager?.ctScore ?? 0,
        ctx.roundManager?.tScore ?? 0
      );
    },
    onMatchComplete: (winner: 'Vanguard' | 'Syndicate', ctScore: number, tScore: number) => {
      presentMatchEndMvp(ctx, winner, ctScore, tScore, gatherOfflineParticipants(ctx));
    },
  };
}

export function buildCustomizerCallbacks(ctx: GameContext): CustomizerCallbacks {
  return {
    onCrosshairChanged: (cfg: CrosshairConfig) => {
      document.querySelectorAll('.crosshair-bar, .crosshair-dot').forEach((el) => {
        (el as HTMLElement).style.background = cfg.color;
      });
    },
    onViewmodelChanged: () => {
      if (typeof window !== 'undefined') {
        ctx.sceneManager?.updateViewmodelProjection(window.innerWidth, window.innerHeight);
      }
    },
    onAudioHudChanged: (opts) => {
      ctx.audio.setMasterVolume(opts.masterVolume);
      ctx.audio.setEffectsVolume(opts.effectsVolume);
      ctx.audio.setMusicVolume(opts.musicVolume);
      ctx.hud.setHudHue(opts.hudHue);
    },
    getRendererContext: () => ctx.renderer?.getContext() ?? null,
    onGrantCash: () => {
      ctx.economy.devPracticeMoney();
      ctx.hud.addRadioMessage('Practice Mode: $16,000 Cash + Infinite Utility Granted');
    },
    onToggleInfiniteAmmo: (en: boolean) => ctx.hud.addRadioMessage(`Infinite Ammo: ${en ? 'ON' : 'OFF'}`),
    onToggleShowImpacts: (en: boolean) => {
      if (!ctx.practiceSuite) ctx.practiceSuite = new PracticeSuite(ctx.worldScene);
      ctx.practiceSuite.showImpacts = en;
      ctx.hud.addRadioMessage(`Show Impacts: ${en ? 'ON' : 'OFF'}`);
    },
    onToggleFreezeBots: (fr: boolean) => ctx.hud.addRadioMessage(`Freeze Bots: ${fr ? 'FROZEN' : 'ACTIVE'}`),
    onToggleHitboxes: (sh: boolean) => {
      ctx.bots.forEach((b) => b.rig?.setWireframesVisible(sh));
      ctx.sceneManager?.setCollisionDebugVisible(sh, ctx.blocks);
      ctx.hud.addRadioMessage(`Collision & Hitbox Wireframes (Red AABB): ${sh ? 'ON' : 'OFF'}`);
    },
    onToggleFollowRecoil: (en: boolean) => ctx.hud.addRadioMessage(`Follow Recoil: ${en ? 'ON' : 'OFF'}`),
    onKnifeChanged: (knifeId: string) => {
      void ctx.viewmodel.setKnifeModel(knifeId);
      ctx.hud.addRadioMessage(`Armory: Equipped ${knifeId.replace(/_/g, ' ').toUpperCase()}`);
    },
    onGloveChanged: (gloveId: string) => {
      ctx.viewmodel.setGloveStyle(gloveId);
      ctx.hud.addRadioMessage(`Armory: Gloves updated (${gloveId || 'Agent Default'})`);
    },
    onMusicKitChanged: (kitId: string) => {
      ctx.audio.setMusicKit(kitId);
      ctx.hud.addRadioMessage(`Audio: Equipped Music Kit (${kitId})`);
    },
    onPreviewMusicKit: (kitId: string) => {
      void ctx.audio.previewMusicKit(kitId);
    },
    getActiveWeaponId: () => ctx.inventory.getActiveWeapon().id,
    onSkinChanged: (weaponId, selection) => {
      void ctx.viewmodel.setWeaponSkin?.(weaponId, selection);
      ctx.hud.addRadioMessage(
        selection?.id
          ? `Armory Finish Applied: ${selection.id} (${selection.wear.toFixed(2)})`
          : `Restored Factory Finish on ${weaponId.toUpperCase()}`
      );
    },
    onCharmChanged: (charmId: string | null) => {
      ctx.viewmodel.setWeaponCharm(charmId);
      ctx.hud.addRadioMessage(
        charmId ? `Armory: Attached charm (${charmId})` : 'Armory: Detached weapon charm'
      );
    },
    onAgentChanged: (faction: 'Vanguard' | 'Syndicate', agentId: string) => {
      ctx.sceneManager?.buyPreview.setAgentModel(faction, agentId);
      ctx.hud.addRadioMessage(`Armory: ${faction} Agent updated`);
    },
    onStatTrakChanged: (enabled: boolean) => {
      void ctx.viewmodel.setStatTrakEnabled(enabled);
      ctx.hud.addRadioMessage(`StatTrak™ Module: ${enabled ? 'ENABLED' : 'DISABLED'}`);
    },
    onRespawnBots: () => {
      ctx.playerManager.respawnAllBots(ctx.bots, buildBotRespawnOptions(ctx));
      ctx.hud.addRadioMessage('Respawned all bots to tactical spawn positions');
    },
    onExit: () => {
      if (ctx.hasMatchStarted.value) {
        const blocker = document.getElementById('blocker');
        const overlay = document.getElementById('ui-overlay');
        if (blocker) blocker.style.display = 'none';
        if (overlay) overlay.style.display = 'block';
        document.body.dataset.state = 'playing';
        if (ctx.inputManager) {
          ctx.inputManager.uiState = 'PLAYING';
          ctx.inputManager.requestPointerLock();
        }
      } else {
        document.body.dataset.state = 'title';
      }
    },
  };
}

export function buildInputManagerCallbacks(ctx: GameContext): InputCallbacks {
  const _forward = new THREE.Vector3();
  return {
    onFireDown: () => {
      if (ctx.spectator.isSpectating) {
        ctx.spectator.cycleTeammate(1, ctx.bots);
        return;
      }
      if (ctx.roundManager?.phase === 'FREEZE_TIME') return;
      const active = ctx.inventory.getActiveWeapon();
      if (active.category === 'grenade') {
        const mode = ctx.inputManager?.isDualMouseHeld() ? 'medium' : 'long';
        if (ctx.inputManager?.isJumpThrowWindowActive()) {
          ctx.hud.addRadioMessage('Jump-Throw Executed');
        }
        ctx.playerManager.throwUtilityGrenade(mode, ctx.worldCamera);
        return;
      }
      ctx.isFiring.value = true;
      ctx.pendingFireTrigger.value = true;
    },
    onFireUp: () => {
      ctx.isFiring.value = false;
      ctx.pendingFireTrigger.value = false;
      ctx.weaponController?.onFireRelease();
    },
    onAltFire: () => {
      if (ctx.spectator.isSpectating) {
        ctx.spectator.cycleTeammate(-1, ctx.bots);
        return;
      }
      const active = ctx.inventory.getActiveWeapon();
      if (ctx.roundManager?.phase === 'FREEZE_TIME') {
        // Allow scopes, silencer/burst toggles, and shield guard during freeze time; block knife stab & grenade throw
        if (active.category === 'melee' || active.category === 'grenade') return;
      }
      if (active.category === 'grenade') {
        const mode = ctx.inputManager?.isDualMouseHeld() ? 'medium' : 'short';
        ctx.playerManager.throwUtilityGrenade(mode, ctx.worldCamera);
        return;
      }
      ctx.weaponController?.handleSecondaryFire(ctx.worldCamera, ctx.blocks, ctx.bots, ctx.spatialGrid);
    },
    onReload: () => {
      const slotState = ctx.inventory.getActiveSlotState();
      ctx.viewmodel.isEmptyReload = slotState.currentAmmo === 0;
      if (ctx.inventory.startReload()) {
        ctx.audio.playReload(ctx.viewmodel.isEmptyReload, ctx.inventory.getActiveWeapon().id);
        ctx.viewmodel.isReloading = true;
        if (ctx.networkClient?.isConnected) {
          ctx.networkClient.sendReload();
        }
      }
    },
    onQuickSwitch: () => {
      if (ctx.inventory.quickSwitch()) {
        ctx.audio.cancelReloadAudio();
        ctx.syncActiveWeapon();
      }
    },
    onSlotSelect: (slot: SlotNumber) => {
      if (slot === 3) {
        if (ctx.inventory.selectOrCycleMeleeSlot()) {
          ctx.audio.cancelReloadAudio();
          ctx.syncActiveWeapon();
        }
        return;
      }
      if (slot === 4 && (ctx.inventory.activeSlot === 4 || !ctx.inventory.slots[4])) {
        const nextUtil = ctx.inventory.cycleOwnedUtility(
          ctx.economy.ownedUtilities,
          ctx.economy.practiceInfiniteUtility
        );
        if (nextUtil) {
          ctx.inventory.equipSlot(4, true);
          ctx.audio.cancelReloadAudio();
          ctx.syncActiveWeapon();
          return;
        }
      }
      if (ctx.inventory.equipSlot(slot)) {
        ctx.audio.cancelReloadAudio();
        ctx.syncActiveWeapon();
      } else if (!ctx.inventory.hasSlot(slot)) {
        ctx.audio.playDryFire();
      }
    },
    onCycleWeapon: (dir: 1 | -1) => {
      const switched = dir > 0 ? ctx.inventory.cycleNext() : ctx.inventory.cyclePrev();
      if (switched) {
        ctx.audio.cancelReloadAudio();
        ctx.syncActiveWeapon();
      }
    },
    onToggleBuyMenu: () => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      ctx.buyMenuUI?.toggle(
        undefined,
        ctx.roundManager?.phase ?? 'ROUND_LIVE',
        ctx.roundManager?.phaseTimer ?? 0,
        _playerFeetScratch
      );
      if (ctx.sceneManager) {
        ctx.sceneManager.buyPreview.setActive(ctx.buyMenuUI?.isOpen ?? false);
      }
    },
    onBuyItem: (key: number) => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      ctx.buyMenuUI?.handleBuyByKey(
        key,
        ctx.roundManager?.phase ?? 'ROUND_LIVE',
        ctx.roundManager?.phaseTimer ?? 0,
        _playerFeetScratch
      );
    },
    onBuyMenuEscape: () => ctx.buyMenuUI?.handleEscape() ?? false,
    onPracticeToggle: () => {
      if (!ctx.practiceSuite) ctx.practiceSuite = new PracticeSuite(ctx.worldScene);
      ctx.economy.devPracticeMoney();
      ctx.nadeAnnotations?.setMap(settingsStore.settings.mapId, true);
      ctx.buyMenuUI?.refreshCurrentState();
      ctx.hud.addRadioMessage('Practice Mode: $16,000 Cash + Infinite Utility + 3D Nade Lineups');
    },
    onRethrowLastGrenade: () => {
      const rec = ctx.practiceSuite?.lastThrownGrenade;
      if (!rec) {
        ctx.hud.addRadioMessage('Practice: Throw a grenade first before [Shift+P] rethrow');
        return;
      }
      const origin = new THREE.Vector3(rec.origin.x, rec.origin.y, rec.origin.z);
      const dir = new THREE.Vector3(rec.direction.x, rec.direction.y, rec.direction.z);
      const vel = new THREE.Vector3(rec.playerVelocity.x, rec.playerVelocity.y, rec.playerVelocity.z);
      ctx.utilityManager.throwGrenade(rec.type, origin, dir, vel, rec.mode);
      ctx.hud.addRadioMessage(`sv_rethrow_last_grenade: Replayed ${rec.type.toUpperCase()}`);
    },
    onInspectWeapon: () => ctx.weaponController?.inspectWeapon(),
    onDropWeapon: () => {
      ctx.audio.cancelReloadAudio();
      ctx.playerManager.handleDropActiveWeapon(ctx.worldCamera);
    },
    onUtilityQuickSelect: (type: 'molotov' | 'smoke' | 'flash' | 'he') =>
      ctx.playerManager.handleQuickUtility(type),
    onToggleCustomizer: () => {
      const willOpen = !(ctx.customizer?.isOpen ?? false);
      if (willOpen && ctx.inputManager) {
        // Set uiState BEFORE exiting PointerLock so pointerlockchange does not pop #blocker
        ctx.inputManager.uiState = 'SETTINGS';
        document.body.dataset.state = 'customizer';
        ctx.inputManager.exitPointerLock();
      }
      void ensureCustomizer(ctx).then((cust) => cust.toggle(willOpen));
    },
    onInteractDown: () => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      if (ctx.hostageManager?.enabled && ctx.roundManager?.phase === 'ROUND_LIVE') {
        const handledHostage = ctx.hostageManager.tryInteract(
          'local',
          settingsStore.settings.faction,
          _playerFeetScratch,
          (amount) => ctx.economy.addCash(amount)
        );
        if (handledHostage) return;
      }
      if (ctx.roundManager?.phase !== 'FREEZE_TIME') {
        ctx.isInteracting.value = true;
        if (ctx.networkClient?.isConnected) {
          const action = settingsStore.settings.faction === 'Syndicate' ? 'plant' : 'defuse';
          ctx.networkClient.sendPlantDefuse(action);
        }
      }
      ctx.worldCamera.getWorldDirection(_forward);
      ctx.droppedWeapons.tryLootAimingAt(ctx.worldCamera.position, _forward, (dropped: DroppedWeaponEntity) => {
        return ctx.playerManager.equipDroppedWeapon(dropped);
      });
    },
    onInteractUp: () => {
      ctx.isInteracting.value = false;
      if (ctx.networkClient?.isConnected) {
        ctx.networkClient.sendPlantDefuse('cancel');
      }
    },
    onAutoBuy: () => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      ctx.buyMenuUI?.executeAutoBuy(
        ctx.roundManager?.phase ?? 'ROUND_LIVE',
        ctx.roundManager?.phaseTimer ?? 0,
        _playerFeetScratch
      );
      ctx.networkClient?.sendAutoBuy();
    },
    onRebuy: () => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      ctx.buyMenuUI?.executeRebuy(
        ctx.roundManager?.phase ?? 'ROUND_LIVE',
        ctx.roundManager?.phaseTimer ?? 0,
        _playerFeetScratch
      );
      ctx.networkClient?.sendRebuy();
    },
    onToggleRadioMenu: () => ctx.radioComms?.toggleMenu(),
    onSwitchHands: () => {
      const nextRight = !settingsStore.settings.rightHanded;
      settingsStore.update('rightHanded', nextRight);
      ctx.viewmodel.setLeftHanded(!nextRight);
      ctx.viewmodel.resetMotionState();
      ctx.audio.playWeaponDraw(ctx.inventory.getActiveWeapon().id);
      ctx.hud.addRadioMessage(
        nextRight ? 'Switch Hands [H]: Right-Handed' : 'Switch Hands [H]: Left-Handed'
      );
    },
    onTacticalPing: () => {
      if (!ctx.tacticalPings) ctx.tacticalPings = new TacticalPingSystem();
      const desc = getMapDescriptor(settingsStore.settings.mapId);
      ctx.worldCamera.getWorldDirection(_forward);
      const localTeam = settingsStore.settings.faction;
      const hostiles = ctx.bots
        .filter((b) => b.team !== localTeam && !b.isDead)
        .map((b) => ({
          id: b.id,
          name: b.name,
          pos: { x: b.mesh.position.x, y: b.mesh.position.y, z: b.mesh.position.z },
          isDead: b.isDead,
        }));
      const bombPos = ctx.roundManager?.bombPosition ?? ctx.roundManager?.droppedBombPosition ?? null;
      const pingRes = resolveContextualPing({
        origin: {
          x: ctx.worldCamera.position.x,
          y: ctx.worldCamera.position.y,
          z: ctx.worldCamera.position.z,
        },
        direction: { x: _forward.x, y: _forward.y, z: _forward.z },
        blocks: ctx.blocks,
        smokeOccluders: ctx.utilityManager.getActiveSmokeOccluders(),
        spatialGrid: ctx.spatialGrid,
        hostiles,
        bombPos: bombPos ? { x: bombPos.x, y: bombPos.y, z: bombPos.z } : null,
        isBombPlanted: ctx.roundManager?.isBombPlanted ?? false,
        bombsites: desc.bombsites,
        getCalloutName: desc.getCalloutName,
      });
      const sender = settingsStore.settings.callsign || 'Operator';
      ctx.tacticalPings.spawnPing(pingRes, sender);
      ctx.audio.playRadioChirp();
      const prefix = pingRes.kind === 'hostile' ? '⚠️ DANGER' : '📍 PING';
      ctx.hud.addRadioMessage(
        `[${prefix}] ${sender}: ${pingRes.label} (${Math.round(pingRes.distanceMeters)}m @ ${pingRes.callout})`
      );
    },
    onToggleRadarOverview: () => {
      const ov = ctx.radar.toggleOverview();
      ctx.hud.addRadioMessage(ov ? 'Radar: Tactical Overview' : 'Radar: Player Follow');
    },
    onToggleConsole: () => {
      if (!ctx.consoleBridge) ctx.consoleBridge = new ConsoleBridge(ctx);
      ctx.consoleBridge.toggleConsole();
    },
    onConsoleBindTrigger: (keyCode: string) =>
      ctx.consoleBridge?.handleBoundKey(keyCode) ?? false,
    isVoteOpen: () => Boolean(ctx.votePanel?.isActive),
    onVoteCast: (vote: 'yes' | 'no') =>
      ctx.votePanel?.castVote(vote, Boolean(ctx.networkClient?.isConnected)),
    onToggleSpectatorXray: () => {
      const on = ctx.spectator.toggleXray();
      ctx.hud.addRadioMessage(`Spectator X-Ray [X]: ${on ? 'ON' : 'OFF'}`);
    },
    onToggleGrenadeFollow: () => {
      const on = ctx.spectator.toggleGrenadeFollow();
      ctx.hud.addRadioMessage(`Spectator Grenade Cam [Alt]: ${on ? 'FOLLOW' : 'OFF'}`);
    },
    onToggleBroadcastHud: () => {
      ctx.broadcastHud?.toggle();
      ctx.hud.addRadioMessage(
        `Broadcast Observer HUD [O]: ${ctx.broadcastHud?.isVisible ? 'ON' : 'OFF'}`
      );
    },
    onCycleRadarZoom: () => {
      const z = ctx.radar.cycleZoom();
      ctx.hud.addRadioMessage(`Radar Zoom: ${z.toFixed(2)}x`);
    },
    onRadioCommand: (num: number) => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      const desc = getMapDescriptor(settingsStore.settings.mapId);
      const callout = desc.getCalloutName(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      const cmd = ctx.radioComms?.issueCommand(
        num,
        settingsStore.settings.callsign || 'Operator',
        settingsStore.settings.faction,
        _playerFeetScratch,
        callout,
        ctx.bots
      );
      if (
        cmd?.id === 'need_drop' &&
        (ctx.roundManager?.phase === 'FREEZE_TIME' || ctx.economy.practiceInfiniteUtility) &&
        !ctx.inventory.slots[1]
      ) {
        const dropPick = selectBotForTeammateWeaponDrop(ctx.bots, settingsStore.settings.faction);
        const donor = dropPick ? ctx.bots.find((b) => b.id === dropPick.botId) : null;
        const wpDef = dropPick ? WEAPONS[dropPick.dropWeaponId] : null;
        if (donor && wpDef) {
          const dropDir = new THREE.Vector3()
            .subVectors(_playerFeetScratch, donor.mesh.position)
            .setY(0.15)
            .normalize();
          const dropPos = donor.mesh.position.clone().add(new THREE.Vector3(0, 1.1, 0)).addScaledVector(dropDir, 0.7);
          ctx.droppedWeapons.dropWeapon(wpDef.id, wpDef.magCapacity, wpDef.reserveAmmo, dropPos, dropDir);
          ctx.hud.addRadioMessage(`${donor.name} dropped ${wpDef.name} for you!`);
        }
      }
      if (cmd) ctx.networkClient?.sendRadioCmd(cmd.id, callout);
    },
    onSprayLogo: () => {
      const emblem = settingsStore.settings.sprayEmblem || 'sovereign';
      const placed = ctx.sprayManager?.trySpray(ctx.worldCamera, ctx.blocks, ctx.spatialGrid, emblem);
      if (placed) {
        ctx.networkClient?.sendSprayLogo(
          emblem,
          { x: placed.pos.x, y: placed.pos.y, z: placed.pos.z },
          { x: placed.normal.x, y: placed.normal.y, z: placed.normal.z }
        );
      }
    },
    onToggleNightVision: () => {
      if (!ctx.economy.hasNightVision) {
        ctx.hud.addRadioMessage('Buy NightVision Goggles ($1,250) in [B] Buy Menu first');
        return;
      }
      if (!ctx.nvgActive) ctx.nvgActive = { value: false };
      ctx.nvgActive.value = !ctx.nvgActive.value;
      ctx.hud.setNightVision?.(ctx.nvgActive.value);
      ctx.audio.playNvgToggle?.(ctx.nvgActive.value);
    },
    onBuyAmmo: (kind: 'primary' | 'secondary') => {
      _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      ctx.buyMenuUI?.executePurchase(
        kind === 'primary' ? 'primammo' : 'secammo',
        ctx.roundManager?.phase ?? 'ROUND_LIVE',
        ctx.roundManager?.phaseTimer ?? 0,
        _playerFeetScratch
      );
    },
    onCycleSpectatorMode: () => {
      if (ctx.spectator.isSpectating) {
        ctx.spectator.cycleCameraMode(ctx.worldCamera);
      }
    },
    onOpenTeamChat: () => {
      if (!ctx.inputManager || ctx.inputManager.uiState !== 'PLAYING') return;
      ctx.inputManager.uiState = 'TEAM_CHAT';
      ctx.inputManager.resetMovementInputs();
      ctx.inputManager.exitPointerLock();
      const overlay = document.getElementById('ui-overlay');
      if (overlay) overlay.style.display = 'block';
      syncTeamChatTheme(settingsStore.settings.faction);
      ctx.hud.setTeamChatInputOpen(true);
    },
    onCancelTeamChat: () => cancelTeamChat(ctx),
    isRadioMenuOpen: () => ctx.radioComms?.isMenuOpen ?? false,
    isSpectating: () => ctx.spectator.isSpectating,
  };
}

export function buildBuyMenuCallbacks(ctx: GameContext): BuyMenuUICallbacks {
  const _dropOrigin = new THREE.Vector3();
  const _dropDir = new THREE.Vector3();
  return {
    onTogglePointerLock: (lock: boolean) => {
      if (!ctx.inputManager) return;
      if (lock) {
        ctx.inputManager.uiState = 'PLAYING';
        document.body.dataset.state = 'playing';
        ctx.inputManager.requestPointerLock();
      } else {
        ctx.inputManager.uiState = 'BUY_MENU';
        ctx.inputManager.exitPointerLock();
      }
    },
    onWeaponEquipped: () => ctx.syncActiveWeapon(),
    getBuyState: () => ({
      phase: ctx.roundManager?.phase ?? 'ROUND_LIVE',
      phaseTimer: ctx.roundManager?.phaseTimer ?? 0,
      playerPos: _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z),
    }),
    onOnlineBuy: (itemId: string) => {
      if (ctx.networkClient?.isConnected) {
        ctx.networkClient.sendBuy(itemId);
        return true;
      }
      return false;
    },
    getTeammateOwners: () => {
      const rosters = buildTeamHeaderRosters(
        {
          name: settingsStore.settings.callsign || 'Operator',
          faction: settingsStore.settings.faction,
          isAlive: ctx.playerManager.playerHealth > 0,
          cash: ctx.economy.cash,
          primaryWeaponId: ctx.inventory.slots[1]?.weaponId ?? null,
          secondaryWeaponId: ctx.inventory.slots[2]?.weaponId ?? null,
          armor: ctx.economy.armor,
          hasHelmet: ctx.economy.hasHelmet,
          hasDefuseKit: ctx.economy.hasDefuseKit,
          ownedUtilities: ctx.economy.ownedUtilities,
        },
        ctx.bots
      );
      return computeTeammateItemOwners(rosters.allies);
    },
    onDropForTeammate: (weaponId: string) => {
      const def = WEAPONS[weaponId];
      if (!def) return false;
      ctx.worldCamera.getWorldDirection(_dropDir);
      _dropOrigin.copy(ctx.worldCamera.position).addScaledVector(_dropDir, 0.75);
      _dropOrigin.y -= 0.25;
      ctx.droppedWeapons.dropWeapon(def.id, def.magCapacity, def.reserveAmmo, _dropOrigin, _dropDir);
      return true;
    },
    onItemHover: (itemId: string | null) => {
      ctx.sceneManager?.buyPreview.setHoveredBuyItem(itemId);
    },
    getNearbyDroppedWeapons: () => {
      const feet = _playerFeetScratch.set(ctx.player.state.x, ctx.player.state.y, ctx.player.state.z);
      return ctx.droppedWeapons.getNearbyDroppedWeapons(feet, 3.2).map((d) => ({
        id: d.id,
        weaponId: d.weaponId,
        name: WEAPONS[d.weaponId]?.name ?? d.weaponId.toUpperCase(),
      }));
    },
    onPickupNearbyWeapon: (dropId: string) => {
      return ctx.droppedWeapons.pickupDroppedById(dropId, (entity) =>
        ctx.playerManager.equipDroppedWeapon(entity)
      );
    },
  };
}

export function buildLobbyCallbacks(ctx: GameContext): LobbyUICallbacks {
  const deployToArena = () => {
    const blocker = document.getElementById('blocker');
    const overlay = document.getElementById('ui-overlay');
    if (blocker) blocker.style.display = 'none';
    if (overlay) overlay.style.display = 'block';
    document.body.dataset.state = 'playing';
    ctx.sceneManager?.buyPreview.setActive(false);
    const activeGameplayFov =
      ctx.weaponController && ctx.weaponController.zoomStage > 0
        ? ctx.worldCamera.fov
        : settingsStore.settings.fov;
    ctx.sceneManager?.restoreMatchWorldVisuals(ctx.bots, activeGameplayFov);
    if (ctx.inputManager) {
      ctx.inputManager.uiState = 'PLAYING';
    }

    if (!ctx.hasMatchStarted.value) {
      ctx.hasMatchStarted.value = true;
      ctx.hud.hideMatchMvp();
      ctx.roundManager?.startMatch();
      const faction = settingsStore.settings.faction;
      syncTeamChatTheme(faction);
      const ally = ctx.bots.find((b) => b.team === faction);
      if (ally) {
        ctx.hud.addTeamChatMessage({
          senderName: ally.name,
          team: faction,
          text: 'Squad comms live. Press [U] to chat.',
        });
      }
      const desc = getMapDescriptor(settingsStore.settings.mapId);
      const initialYaw = desc.initialYaw[faction];
      if (ctx.inputManager) {
        ctx.inputManager.input.yaw = initialYaw;
        ctx.inputManager.input.pitch = 0;
      }
      ctx.worldCamera.position.set(ctx.spawnPos.x, ctx.spawnPos.y + 1.68, ctx.spawnPos.z);
      ctx.worldCamera.rotation.set(0, initialYaw, 0, 'YXZ');
      ctx.viewmodel.mesh.visible = true;
    }

    if (settingsStore.settings.gameMode === 'multiplayer') {
      if (ctx.networkClient && !ctx.networkClient.isConnected) {
        const host = window.location.hostname || 'localhost';
        const wsProto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const defaultWs = host.endsWith('.run.app')
          ? `${wsProto}://${window.location.host}/ws`
          : `${wsProto}://${host}:2567`;
        const urlInput = document.getElementById('server-url-input') as HTMLInputElement | null;
        const nameInput = document.getElementById('player-callsign-input') as HTMLInputElement | null;
        let wsUrl = urlInput?.value?.trim() || defaultWs;
        if (wsUrl === 'ws://localhost:2567' && host !== 'localhost' && host !== '127.0.0.1') {
          wsUrl = defaultWs;
        }
        const pinInput = document.getElementById('lobby-pin-input') as HTMLInputElement | null;
        const roomPin = pinInput?.value?.trim();
        if (roomPin && !wsUrl.includes('room=')) {
          wsUrl += (wsUrl.includes('?') ? '&' : '?') + `room=${encodeURIComponent(roomPin)}`;
        }
        const callsign = nameInput?.value?.trim() || settingsStore.settings.callsign || 'Eldar Garamov';
        ctx.networkClient.connect(
          wsUrl,
          callsign,
          settingsStore.settings.faction,
          settingsStore.settings.mapId
        );
      }
    } else {
      ctx.networkClient?.disconnect();
    }
    ctx.inputManager?.requestPointerLock();
  };

  return {
    onDeploy: deployToArena,
    onCustomizer: () => {
      void ensureCustomizer(ctx).then((cust) => cust.toggle(true));
    },
    onSensitivityChanged: (val: number) => ctx.inputManager?.setSensitivity(val),
    onFovChanged: (val: number) => {
      ctx.worldCamera.fov = val;
      ctx.worldCamera.updateProjectionMatrix();
    },
    onVolumeChanged: (vol: number) => ctx.audio.setMasterVolume(vol),
    onSfxVolumeChanged: (vol: number) => ctx.audio.setEffectsVolume?.(vol),
    onMusicVolumeChanged: (vol: number) => ctx.audio.setMusicVolume?.(vol),
    onDifficultyChanged: (diff: BotDifficulty) => {
      ctx.botAI?.setDifficulty(diff);
      ctx.hud.addRadioMessage(`Bot Difficulty: ${diff.toUpperCase()}`);
    },
    onFactionChanged: (faction: PlayerFaction) => {
      ctx.viewmodel.setFaction(faction);
      ctx.hud.setFactionTheme(faction);
      ctx.hud.setHudHue?.(settingsStore.settings.hudHue);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && window.location?.protocol !== 'file:') {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
      ctx.buyMenuUI?.refreshCurrentState();
      syncTeamChatTheme(faction);
      ctx.hud.clearTeamChat();
      const desc = getMapDescriptor(settingsStore.settings.mapId);
      const nextSpawn =
        faction === 'Syndicate' ? desc.spawnPoints.OBSIDIAN_T : desc.spawnPoints.VANGUARD_CT;
      ctx.spawnPos.x = nextSpawn.x;
      ctx.spawnPos.y = nextSpawn.y;
      ctx.spawnPos.z = nextSpawn.z;
      if (!ctx.hasMatchStarted.value) {
        const nextYaw = desc.initialYaw[faction];
        ctx.player.hardReset(nextSpawn.x, nextSpawn.y, nextSpawn.z, nextYaw, 0);
        if (ctx.inputManager) {
          ctx.inputManager.input.yaw = nextYaw;
          ctx.inputManager.input.pitch = 0;
        }
        ctx.worldCamera.position.set(nextSpawn.x, nextSpawn.y + KINEMATICS.EYE_HEIGHT_STAND, nextSpawn.z);
        ctx.worldCamera.rotation.set(0, nextYaw, 0, 'YXZ');
        ctx.playerManager.respawnAllBots(ctx.bots, buildBotRespawnOptions(ctx));
        ctx.hud.updateScoreboard?.(
          ctx.playerManager.kills,
          ctx.playerManager.deaths,
          ctx.economy.cash,
          ctx.bots,
          ctx.playerManager.playerHealth > 0,
          12,
          ctx.inventory.getActiveWeapon?.()?.id,
          ctx.roundManager?.ctScore ?? 0,
          ctx.roundManager?.tScore ?? 0
        );
      }
    },
    onMapChanged: (mapId: ActiveMapId) => {
      switchActiveMap(ctx, mapId);
      ctx.hud.addRadioMessage(`Arena Loaded: ${mapId.toUpperCase()}`);
    },
    onLoadoutDeckChanged: () => {
      ctx.buyMenuUI?.refreshCurrentState();
    },
    onQualityChanged: (quality: GraphicsQuality) => {
      ctx.applyGraphicsQuality?.(quality);
      ctx.hud.addRadioMessage(`Graphics Quality: ${quality}`);
    },
    onFpsLimitChanged: (limit: FpsLimit) => {
      ctx.applyFpsLimit?.(limit);
      ctx.hud.addRadioMessage(`Frame Pacing: ${limit}`);
    },
    onRightHandChanged: (rightHanded: boolean) => {
      ctx.viewmodel.setLeftHanded(!rightHanded);
      ctx.hud.addRadioMessage(
        rightHanded ? 'Viewmodel: Right-Handed (cl_righthand 1)' : 'Viewmodel: Left-Handed (cl_righthand 0)'
      );
    },
    onOfficeObjectiveChanged: (mode: 'bomb' | 'hostage') => {
      ctx.hud.addRadioMessage(
        mode === 'hostage' ? 'Objective: Hostage Rescue' : 'Objective: Bomb Defusal'
      );
    },
    onPreviewWeapon: (weaponId: string) => {
      ctx.sceneManager?.buyPreview.setLobbyWeapon(weaponId);
    },
    onKnifeEquipped: (knifeId: string) => {
      void ctx.viewmodel.setKnifeModel(knifeId);
      ctx.sceneManager?.buyPreview.setLobbyWeapon(knifeId);
      ctx.hud.addRadioMessage(`Armory: Equipped ${knifeId.replace(/_/g, ' ').toUpperCase()}`);
    },
    onGloveEquipped: (gloveId: string) => {
      ctx.viewmodel.setGloveStyle(gloveId);
      ctx.hud.addRadioMessage(`Armory: Equipped Gloves ${gloveId.toUpperCase()}`);
    },
    onSkinEquipped: (weaponId: string, skinId: string) => {
      void ctx.viewmodel.setWeaponSkin(
        weaponId,
        skinId && skinId !== 'standard' ? { id: skinId, wear: 0.05, seed: 1 } : null
      );
      ctx.hud.addRadioMessage(`Armory: Applied ${skinId.toUpperCase()} to ${weaponId.toUpperCase()}`);
    },
    onMusicKitEquipped: (kitId: string) => {
      ctx.audio.setMusicKit?.(kitId);
      ctx.hud.addRadioMessage(`Music Kit Equipped: ${kitId.toUpperCase()}`);
    },
    onOperatorChanged: (faction: PlayerFaction, operatorId: string) => {
      ctx.sceneManager?.buyPreview.setAgentModel(faction, operatorId);
    },
    onRotateOperator: (deltaPixelsX: number) => {
      ctx.sceneManager?.buyPreview.addTurntableDelta(deltaPixelsX);
    },
    onPointerParallax: (normX: number, normY: number) => {
      ctx.sceneManager?.buyPreview.setPointerParallax(normX, normY);
    },
    onPlay: () => {
      // Slides open/toggles #lobby-play-stack Match Setup drawer via LobbyUI
    },
    onTabChange: (_tabName: string) => {
      // Handled via LobbyUI drawer transitions
    },
    onOpenSettings: () => {
      // Settings drawer opened
    },
    onQuit: () => {
      if (ctx.hasMatchStarted.value) {
        ctx.networkClient?.disconnect();
        ctx.hasMatchStarted.value = false;
        resetMatchStatsAndLoadout(ctx);
        document.body.dataset.state = 'title';
      }
    },
    onUiClick: () => {
      ctx.audio.playFireModeSwitch();
    },
    musicPlayer: ctx.audio.musicPlayer,
  };
}

export interface FrameStepState {
  frameDelta: number;
  hozSpeed: number;
  distanceTraveled: number;
  isFreezeTime: boolean;
  playerFeet: THREE.Vector3;
  interpX: number;
  interpEyeY: number;
  interpZ: number;
  currentZone: string;
}

const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _camForward = new THREE.Vector3();

export function stepMatchFrame(ctx: GameContext, s: FrameStepState): void {
  const { frameDelta, hozSpeed, isFreezeTime, playerFeet, currentZone } = s;
  const worldCamera = ctx.worldCamera;
  const activeWp = ctx.inventory.getActiveWeapon();
  const activeSlotState = ctx.inventory.getActiveSlotState();
  const inputMgr = ctx.inputManager;
  const wc = ctx.weaponController;
  const rm = ctx.roundManager;
  const botAI = ctx.botAI;
  const cust = ctx.customizer;
  const net = ctx.networkClient;
  if (!inputMgr || !wc || !rm || !botAI || !net) return;

  ctx.audio.updateListener(worldCamera);
  ctx.audio.setAcousticCalloutZone?.(currentZone);

  const invUpdate = ctx.inventory.update(frameDelta);
  if (invUpdate.reloadCompleted) {
    ctx.viewmodel.isReloading = false;
    ctx.hud.updateReloadProgress(false, 0);
  }
  if (invUpdate.zeusRechargedNow) {
    ctx.audio.playWeaponDraw('zeus-x27');
    ctx.hud.addRadioMessage('Zeus x27 Recharged & Ready [3]');
  }
  if (ctx.inventory.isReloading) {
    const progress = 1 - ctx.inventory.reloadRemaining / ctx.inventory.reloadDuration;
    ctx.viewmodel.reloadProgress = progress;
    ctx.hud.updateReloadProgress(true, progress);
  }

  wc.update(frameDelta, hozSpeed, inputMgr.input.crouch, ctx.player.state.isGrounded);
  ctx.effects.update(frameDelta);
  ctx.chickens?.update(frameDelta);
  ctx.droppedWeapons.update(frameDelta, ctx.colliders, playerFeet, (dropped) => {
    const def = WEAPONS[dropped.weaponId];
    if (!def) return false;
    if (def.slot === 4) {
      return ctx.playerManager.canLootUtility(def.id)
        ? ctx.playerManager.equipDroppedWeapon(dropped)
        : false;
    }
    if (def.slot === 5) {
      return settingsStore.settings.faction === 'Syndicate' && !ctx.inventory.slots[5]
        ? ctx.playerManager.equipDroppedWeapon(dropped)
        : false;
    }
    return !ctx.inventory.slots[def.slot] ? ctx.playerManager.equipDroppedWeapon(dropped) : false;
  });

  ctx.cameraPunchPitch.value += (0 - ctx.cameraPunchPitch.value) * (1 - Math.exp(-18 * frameDelta));

  rm.update(
    frameDelta,
    playerFeet,
    ctx.isInteracting.value,
    ctx.inventory.slots[5] !== null,
    ctx.economy.hasDefuseKit,
    ctx.bots,
    ctx.playerManager.playerHealth
  );

  if (ctx.hostageManager?.enabled && rm.phase === 'ROUND_LIVE') {
    const activeDesc = getMapDescriptor(settingsStore.settings.mapId);
    ctx.hostageManager.update(
      frameDelta,
      playerFeet,
      settingsStore.settings.faction,
      ctx.colliders,
      activeDesc.bounds,
      (amount) => ctx.economy.addCash(amount),
      (reason) => rm.endRound('Vanguard', reason)
    );
  }

  if (ctx.playerManager.playerHealth <= 0 && ctx.nvgActive?.value) {
    ctx.nvgActive.value = false;
    ctx.hud.setNightVision?.(false);
  }

  ctx.utilityManager.update(frameDelta, ctx.colliders, ctx.blocks, playerFeet, worldCamera, ctx.bots, ctx.spatialGrid);
  ctx.votePanel?.tick(frameDelta);
  if (ctx.economy.practiceInfiniteUtility || ctx.practiceSuite) {
    if (!ctx.practiceSuite) ctx.practiceSuite = new PracticeSuite(ctx.worldScene);
    const activeGrenade =
      activeWp.category === 'grenade' ? (activeWp.id as UtilityType) : null;
    const previewMode = inputMgr.isDualMouseHeld() ? 'medium' : 'long';
    ctx.practiceSuite.update(
      ctx.economy.practiceInfiniteUtility,
      activeGrenade,
      previewMode,
      worldCamera,
      { x: ctx.player.state.vx, y: ctx.player.state.vy, z: ctx.player.state.vz },
      ctx.blocks,
      ctx.spatialGrid,
      getMapDescriptor(settingsStore.settings.mapId).bounds
    );
  }
  const smokeOccluders = ctx.utilityManager.getActiveSmokeOccluders();

  if (!cust?.freezeBots && !net.isConnected) {
    worldCamera.getWorldDirection(_camForward);
    botAI.update(
      ctx.bots,
      frameDelta,
      ctx.colliders,
      ctx.blocks,
      playerFeet,
      worldCamera.position,
      smokeOccluders,
      rm.isBombPlanted,
      rm.bombPlantSite,
      ctx.playerManager.playerHealth,
      ctx.economy.armor,
      settingsStore.settings.faction,
      isFreezeTime,
      ctx.spatialGrid,
      ctx.economy.hasHelmet,
      _camForward,
      ctx.radioComms,
      rm
    );
  }

  const isLocalFlashed =
    typeof performance !== 'undefined' && performance.now() < ctx.hud.isFlashedUntilMs;
  ctx.radar.update(
    playerFeet,
    inputMgr.input.yaw,
    ctx.blocks,
    ctx.bots,
    smokeOccluders,
    rm.bombPosition,
    rm.isBombPlanted,
    ctx.spatialGrid,
    isLocalFlashed
  );

  if (ctx.spectator.isSpectating) {
    ctx.spectator.update(
      frameDelta,
      worldCamera,
      ctx.bots,
      inputMgr.input,
      ctx.utilityManager.getActiveProjectilePosition()
    );
    ctx.sceneManager?.updateFirstPersonBody({
      feetX: s.interpX,
      feetY: s.playerFeet.y,
      feetZ: s.interpZ,
      yaw: inputMgr.input.yaw,
      pitch: inputMgr.input.pitch,
      isCrouching: false,
      isGrounded: true,
      horizontalSpeed: 0,
      distanceTraveled: s.distanceTraveled,
      faction: settingsStore.settings.faction,
      visible: false,
    });
  } else {
    const predOff = net.predictionErrorOffset;
    worldCamera.position.set(s.interpX + predOff.x, s.interpEyeY + predOff.y, s.interpZ + predOff.z);
    const effectivePitch = inputMgr.input.pitch + ctx.cameraPunchPitch.value + wc.aimPunchPitch;
    const effectiveYaw = inputMgr.input.yaw + wc.aimPunchYaw;
    _camEuler.set(effectivePitch, effectiveYaw, 0, 'YXZ');
    worldCamera.quaternion.setFromEuler(_camEuler);
    ctx.sceneManager?.updateFirstPersonBody({
      feetX: s.interpX + predOff.x,
      feetY: s.playerFeet.y + predOff.y,
      feetZ: s.interpZ + predOff.z,
      yaw: inputMgr.input.yaw,
      pitch: effectivePitch,
      isCrouching: ctx.player.state.isCrouching,
      isGrounded: ctx.player.state.isGrounded,
      horizontalSpeed: hozSpeed,
      distanceTraveled: s.distanceTraveled,
      faction: settingsStore.settings.faction,
      visible: ctx.playerManager.playerHealth > 0,
    });
  }
  worldCamera.updateMatrixWorld(true);

  const shouldFire =
    (ctx.pendingFireTrigger.value || (ctx.isFiring.value && activeWp.fireMode === 'auto')) &&
    inputMgr.isLocked &&
    !ctx.spectator.isSpectating &&
    !isFreezeTime;
  if (shouldFire) {
    ctx.pendingFireTrigger.value = false;
    if (cust?.infiniteAmmo) activeSlotState.currentAmmo = activeWp.magCapacity;
    const subtickShot = ctx.pendingSubtickShot ?? null;
    const savedCamX = worldCamera.position.x;
    const savedCamY = worldCamera.position.y;
    const savedCamZ = worldCamera.position.z;
    if (subtickShot) {
      const predOff = net.predictionErrorOffset;
      worldCamera.position.set(
        subtickShot.origin.x + predOff.x,
        subtickShot.origin.y + predOff.y,
        subtickShot.origin.z + predOff.z
      );
      worldCamera.updateMatrixWorld(true);
    }
    wc.handlePrimaryFire(
      worldCamera,
      subtickShot ? subtickShot.horizontalSpeed : hozSpeed,
      subtickShot ? subtickShot.isGrounded : ctx.player.state.isGrounded,
      subtickShot ? subtickShot.isCrouching : inputMgr.input.crouch,
      subtickShot ? subtickShot.yaw : inputMgr.input.yaw,
      subtickShot ? subtickShot.pitch : inputMgr.input.pitch,
      ctx.blocks,
      ctx.bots,
      ctx.spatialGrid
    );
    if (subtickShot) {
      worldCamera.position.set(savedCamX, savedCamY, savedCamZ);
      worldCamera.updateMatrixWorld(true);
      ctx.pendingSubtickShot = null;
    }
  }

  const walkBob = Math.sin(s.distanceTraveled * 4) * 0.008 * (hozSpeed / 5.45);
  const strafeRoll = inputMgr.input.left ? 0.025 : inputMgr.input.right ? -0.025 : 0;
  ctx.viewmodel.update(frameDelta, inputMgr.mouseDeltaX, inputMgr.mouseDeltaY, walkBob, strafeRoll, hozSpeed);
  inputMgr.mouseDeltaX = 0;
  inputMgr.mouseDeltaY = 0;

  const isPinpoint = hozSpeed <= 0.38 && ctx.player.state.isGrounded;
  const localFaction = settingsStore.settings.faction;
  ctx.hud.updatePlayerStats(
    ctx.playerManager.playerHealth,
    ctx.economy.armor,
    ctx.economy.cash,
    hozSpeed,
    isPinpoint,
    activeWp.name,
    activeSlotState.currentAmmo,
    activeSlotState.reserveAmmo,
    ctx.inventory.activeSlot
  );
  ctx.hud.updateEquipmentSlots?.({
    activeSlot: ctx.inventory.activeSlot,
    activeWeaponName: activeWp.name,
    activeFireMode: activeWp.fireMode,
    primaryWeaponId: ctx.inventory.slots[1]?.weaponId ?? null,
    secondaryWeaponId: ctx.inventory.slots[2]?.weaponId ?? null,
    knifeWeaponId:
      ctx.inventory.slots[3]?.weaponId === 'zeus-x27'
        ? 'zeus-x27'
        : settingsStore.settings.preferredKnifeId || 'karambit',
    activeUtilityId: ctx.inventory.slots[4]?.weaponId ?? null,
    c4WeaponId: ctx.inventory.slots[5]?.weaponId ?? null,
    hasHelmet: ctx.economy.armor > 0 && ctx.economy.hasHelmet,
    hasDefuseKit: ctx.economy.hasDefuseKit,
    ownedUtilities: ctx.economy.ownedUtilities,
    faction: localFaction,
  });
  ctx.hud.updateCrosshair(
    hozSpeed,
    wc.consecutiveShots,
    isPinpoint,
    wc.aimPunchYaw,
    wc.aimPunchPitch,
    settingsStore.settings.followRecoil
  );
  let ctAlive = localFaction === 'Vanguard' && ctx.playerManager.playerHealth > 0 ? 1 : 0;
  let tAlive = localFaction === 'Syndicate' && ctx.playerManager.playerHealth > 0 ? 1 : 0;
  for (let i = 0; i < ctx.bots.length; i++) {
    const b = ctx.bots[i];
    if (!b.isDead) {
      if (b.team === 'Vanguard') ctAlive++;
      else tAlive++;
    }
  }
  ctx.hud.updateAliveCounts(ctAlive, tAlive);
  const teamRosters = buildTeamHeaderRosters(
    {
      name: settingsStore.settings.callsign || 'Operator',
      faction: localFaction,
      isAlive: ctx.playerManager.playerHealth > 0,
      hp: ctx.playerManager.playerHealth,
      cash: ctx.economy.cash,
      primaryWeaponId: ctx.inventory.slots[1]?.weaponId ?? null,
      secondaryWeaponId: ctx.inventory.slots[2]?.weaponId ?? null,
      armor: ctx.economy.armor,
      hasHelmet: ctx.economy.hasHelmet,
      hasDefuseKit: ctx.economy.hasDefuseKit,
      ownedUtilities: ctx.economy.ownedUtilities,
    },
    ctx.bots
  );
  ctx.hud.updateTeamEquipmentBar(teamRosters, isFreezeTime || Boolean(ctx.buyMenuUI?.isOpen));
  ctx.hud.updateCallout(currentZone);
  const safeDtMs = Math.max(0.5, frameDelta * 1000);
  ctx.hud.updateTelemetryHud?.(
    1000 / safeDtMs,
    safeDtMs,
    net.isConnected ? (net.ping ?? 16) : 0
  );
  if (ctx.tacticalPings && typeof window !== 'undefined') {
    ctx.tacticalPings.updateScreenProjection(worldCamera, window.innerWidth, window.innerHeight);
  }
  if (typeof document !== 'undefined' && document.getElementById('scoreboard-modal')?.style.display === 'block') {
    ctx.hud.updateScoreboard?.(
      ctx.playerManager.kills,
      ctx.playerManager.deaths,
      ctx.economy.cash,
      ctx.bots,
      ctx.playerManager.playerHealth > 0,
      12,
      activeWp.id,
      rm.ctScore,
      rm.tScore
    );
  }

  if (ctx.gsiPublisher) {
    const gsiPlayers = [
      {
        id: 'local',
        name: settingsStore.settings.callsign || 'Operator',
        team: settingsStore.settings.faction,
        observerSlot: 0,
        health: ctx.playerManager.playerHealth,
        armor: ctx.economy.armor,
        hasHelmet: ctx.economy.hasHelmet,
        hasDefuseKit: ctx.economy.hasDefuseKit,
        cash: ctx.economy.cash,
        roundKills: ctx.hud.roundKillCount,
        roundHeadshots: 0,
        kills: ctx.playerManager.kills,
        assists: 0,
        deaths: ctx.playerManager.deaths,
        mvps: 0,
        score: ctx.playerManager.kills * 2,
        activeWeaponId: activeWp.id,
        weapons: [
          {
            name: activeWp.id,
            type: activeWp.category,
            state: 'active' as const,
            ammoClip: activeSlotState.currentAmmo,
            ammoReserve: activeSlotState.reserveAmmo,
          },
        ],
        equipValue: activeWp.price,
      },
      ...ctx.bots.map((b, idx) => {
        const bWp = b.weaponId || 'garam-47';
        return {
          id: b.id,
          name: b.name,
          team: b.team,
          observerSlot: (idx + 1) % 10,
          health: b.health,
          armor: b.armor,
          hasHelmet: b.hasHelmet,
          hasDefuseKit: Boolean(b.hasDefuseKit),
          cash: 0,
          roundKills: 0,
          roundHeadshots: 0,
          kills: b.kills,
          assists: 0,
          deaths: b.deaths,
          mvps: 0,
          score: b.kills * 2,
          activeWeaponId: bWp,
          weapons: [{ name: bWp, type: 'rifle', state: 'active' as const }],
          equipValue: WEAPONS[bWp]?.price ?? 0,
        };
      }),
    ];
    const emittedGsi = ctx.gsiPublisher.publish({
      mapId: settingsStore.settings.mapId,
      roundNumber: rm.roundNumber,
      matchPhase: rm.phase === 'BOMB_ARMED' ? 'ROUND_LIVE' : rm.phase,
      ctScore: rm.ctScore,
      tScore: rm.tScore,
      ctLossStreak: rm.matchSim.ctLossStreak,
      tLossStreak: rm.matchSim.tLossStreak,
      bombState: rm.isBombPlanted ? 'planted' : 'carried',
      bombCountdown: rm.isBombPlanted ? rm.phaseTimer : undefined,
      localPlayerId: 'local',
      players: gsiPlayers,
    });
    if (emittedGsi && ctx.broadcastHud?.isVisible) {
      ctx.broadcastHud.updateFromGsi(emittedGsi);
    }
  }

  if (ctx.cstvRecorder && ctx.cstvFrameDivider) {
    ctx.cstvFrameDivider.value++;
    if (ctx.cstvFrameDivider.value % 4 === 0) {
      ctx.cstvRecorder.recordFrame({
        tick: ctx.cstvFrameDivider.value,
        round: rm.roundNumber,
        timeSec: Math.max(0, ECONOMY.roundLiveSec - rm.phaseTimer),
        actors: [
          {
            id: 'local',
            team: settingsStore.settings.faction,
            pos: { x: playerFeet.x, y: playerFeet.y, z: playerFeet.z },
            yaw: inputMgr.input.yaw,
            pitch: inputMgr.input.pitch,
            hp: ctx.playerManager.playerHealth,
            weaponId: activeWp.id,
          },
          ...ctx.bots.map((b) => ({
            id: b.id,
            team: b.team,
            pos: { x: b.mesh.position.x, y: b.mesh.position.y, z: b.mesh.position.z },
            yaw: b.mesh.rotation.y,
            pitch: 0,
            hp: b.health,
            weaponId: b.weaponId || 'garam-47',
          })),
        ],
      });
    }
  }

  if (ctx.buyMenuUI?.isOpen) {
    ctx.buyMenuUI.refreshLiveState(rm.phase, rm.phaseTimer, playerFeet);
    if (ctx.sceneManager) {
      ctx.sceneManager.buyPreview.setMode('buy');
      ctx.sceneManager.buyPreview.setActive(true);
      ctx.sceneManager.buyPreview.update(
        frameDelta,
        settingsStore.settings.faction,
        ctx.buyMenuUI.getPreviewWeaponId()
      );
    }
  } else if (document.body.dataset.state === 'paused' && ctx.sceneManager) {
    ctx.sceneManager.buyPreview.setMode('lobby');
    ctx.sceneManager.buyPreview.setActive(true);
    ctx.sceneManager.buyPreview.update(
      frameDelta,
      settingsStore.settings.faction,
      ctx.sceneManager.buyPreview.getLobbyWeaponId()
    );
  } else if (ctx.sceneManager?.buyPreview.active) {
    ctx.sceneManager.buyPreview.setActive(false);
  }
}


