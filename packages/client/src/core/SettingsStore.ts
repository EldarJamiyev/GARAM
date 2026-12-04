import {
  createDefaultLoadoutDecks,
  sanitizeLoadoutDecks,
  type PlayerLoadoutDecks,
} from '@garam/shared';
import type { SprayEmblemId } from '../combat/SprayManager.js';
import type { StickerSlotPlacement } from '../render/SkinBaker.js';

export type BotDifficulty = 'Recruit' | 'Veteran' | 'Elite' | 'Sovereign';
export type PlayerFaction = 'Vanguard' | 'Syndicate';
export type GameMode = 'offline' | 'multiplayer';
export type ActiveMapId =
  | 'de_dust2'
  | 'de_mirage'
  | 'de_anubis'
  | 'de_ancient'
  | 'cs_assault'
  | 'cs_italy'
  | 'cs_office_glb';
export type GraphicsQuality = 'AUTO' | 'POTATO' | 'LOW' | 'MEDIUM' | 'HIGH';
export type QualityTier = 'POTATO' | 'LOW' | 'MEDIUM' | 'HIGH';
export type FpsLimit = 'VSYNC' | '120' | '240' | 'UNLIMITED';

export interface DamagePredictionSettings {
  body: boolean;
  headshot: boolean;
  ragdoll: boolean;
}

export interface CrosshairConfig {
  thickness: number;
  length: number;
  gap: number;
  outline: boolean;
  centerDot: boolean;
  dynamicSpread: boolean;
  color: string;
}

export interface UserSettings {
  callsign: string;
  faction: PlayerFaction;
  mapId: ActiveMapId;
  botDifficulty: BotDifficulty;
  graphicsQuality: GraphicsQuality;
  fpsLimit: FpsLimit;
  mouseSensitivity: number;
  scopedSensitivityMultiplier: number;
  masterVolume: number;
  fov: number;
  gameMode: GameMode;
  multiplayerHost: string;
  crosshair: CrosshairConfig;
  followRecoil: boolean;
  showHitboxes: boolean;
  rightHanded: boolean;
  fastSwitch: boolean;
  sprayEmblem: SprayEmblemId;
  csOfficeObjective: 'bomb' | 'hostage';
  preferredKnifeId: string;
  preferredGloveId: string;
  preferredMusicKit: string;
  preferredOperatorId: string;
  preferredAgentVanguard: string;
  preferredAgentSyndicate: string;
  statTrakEnabled: boolean;
  equippedSkins: Record<
    string,
    {
      id: string;
      wear: number;
      seed: number;
      stickers?: StickerSlotPlacement[];
      nameTag?: string;
    }
  >;
  equippedCharmId: string | null;
  loadoutDecks: PlayerLoadoutDecks;
  viewmodelFov: number;
  viewmodelOffsetX: number;
  viewmodelOffsetY: number;
  viewmodelOffsetZ: number;
  viewmodelPreset: 'Desktop' | 'Couch' | 'Classic';
  occlusionCulling: boolean;
  hudHue: number;
  musicVolume: number;
  sfxVolume: number;
  radarZoom: number;
  radarRotate: boolean;
  autoBunnyhop: boolean;
  keyBindings: Record<string, string>;
  profileLevel: number;
  profileXp: number;
  competitiveRank: number;
  competitiveIconStyle: 'svg' | 'cs2-new';
  wingmanRank: number;
  dangerZoneRank: number;
  premierRating: number;
  faceitLevel: number;
  serviceMedalYear: number;
  serviceMedalTier: number;
  equippedPinId: string;
  boostPlayerContrast: boolean;
  damagePrediction: DamagePredictionSettings;
  autoexecScript: string;
  consoleBinds: Record<string, string>;
}

export const DEFAULT_KEY_BINDINGS: Readonly<Record<string, string>> = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  crouch: 'ControlLeft',
  walk: 'ShiftLeft',
  reload: 'KeyR',
  drop: 'KeyG',
  inspect: 'KeyF',
  interact: 'KeyE',
  buy: 'KeyB',
  scoreboard: 'Tab',
  quickSwitch: 'KeyQ',
  radarOverview: 'KeyM',
};

const DEFAULT_SETTINGS: UserSettings = {
  callsign: 'SOVEREIGN-1',
  faction: 'Vanguard',
  mapId: 'de_dust2',
  botDifficulty: 'Veteran',
  graphicsQuality: 'AUTO',
  fpsLimit: 'VSYNC',
  mouseSensitivity: 2.2,
  scopedSensitivityMultiplier: 0.8,
  masterVolume: 0.85,
  fov: 90,
  gameMode: 'offline',
  multiplayerHost: 'ws://localhost:2567',
  followRecoil: false,
  showHitboxes: false,
  rightHanded: true,
  fastSwitch: true,
  sprayEmblem: 'sovereign',
  csOfficeObjective: 'hostage',
  preferredKnifeId: 'karambit',
  preferredGloveId: '5029_0',
  preferredMusicKit: 'valve_cs2_01',
  preferredOperatorId: 'ct_sas_ctm_sas',
  preferredAgentVanguard: 'ct_sas_ctm_sas',
  preferredAgentSyndicate: 't_phoenix_tm_phoenix',
  statTrakEnabled: true,
  equippedSkins: {},
  equippedCharmId: null,
  loadoutDecks: createDefaultLoadoutDecks(),
  viewmodelFov: 60,
  viewmodelOffsetX: 0.0,
  viewmodelOffsetY: 0.0,
  viewmodelOffsetZ: 0.0,
  viewmodelPreset: 'Desktop',
  occlusionCulling: true,
  hudHue: 198,
  musicVolume: 0.25,
  sfxVolume: 1.0,
  radarZoom: 0.7,
  radarRotate: true,
  autoBunnyhop: false,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  profileLevel: 13,
  profileXp: 2250,
  competitiveRank: 13,
  competitiveIconStyle: 'svg',
  wingmanRank: 13,
  dangerZoneRank: 12,
  premierRating: 16450,
  faceitLevel: 8,
  serviceMedalYear: 2026,
  serviceMedalTier: 1,
  equippedPinId: 'dust-ii-pin',
  boostPlayerContrast: true,
  damagePrediction: {
    body: true,
    headshot: false,
    ragdoll: false,
  },
  autoexecScript: '',
  consoleBinds: {},
  crosshair: {
    thickness: 2,
    length: 8,
    gap: 4,
    outline: true,
    centerDot: false,
    dynamicSpread: true,
    color: '#00ff66',
  },
};

const STORAGE_KEY = 'garam_tactical_settings_v2';
const LEGACY_STORAGE_KEY = 'garam_tactical_settings_v1';
const VALID_GRAPHICS_QUALITIES: ReadonlySet<GraphicsQuality> = new Set([
  'AUTO',
  'POTATO',
  'LOW',
  'MEDIUM',
  'HIGH',
]);
const VALID_FPS_LIMITS: ReadonlySet<FpsLimit> = new Set([
  'VSYNC',
  '120',
  '240',
  'UNLIMITED',
]);
const VALID_MAP_IDS: ReadonlySet<ActiveMapId> = new Set([
  'de_dust2',
  'de_mirage',
  'de_anubis',
  'de_ancient',
  'cs_assault',
  'cs_italy',
  'cs_office_glb',
]);

export class SettingsStore {
  private static instance: SettingsStore;
  public settings: UserSettings;
  public sandboxWeaponOverrides: Record<string, Partial<Record<string, number>>> = {};

  private constructor() {
    this.settings = this.load();
  }

  public static getInstance(): SettingsStore {
    if (!SettingsStore.instance) {
      SettingsStore.instance = new SettingsStore();
    }
    return SettingsStore.instance;
  }

  private load(): UserSettings {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        const data = localStorage.getItem(STORAGE_KEY);
        if (data) {
          const parsed = JSON.parse(data) as Partial<UserSettings>;
          const rawQuality = parsed.graphicsQuality;
          const graphicsQuality: GraphicsQuality =
            rawQuality && VALID_GRAPHICS_QUALITIES.has(rawQuality) && rawQuality !== 'POTATO'
              ? rawQuality
              : 'AUTO';
          const rawFpsLimit = parsed.fpsLimit;
          const fpsLimit: FpsLimit =
            rawFpsLimit && VALID_FPS_LIMITS.has(rawFpsLimit) ? rawFpsLimit : 'VSYNC';
          const rawMapId = parsed.mapId;
          const mapId: ActiveMapId =
            rawMapId && VALID_MAP_IDS.has(rawMapId) ? rawMapId : 'de_dust2';
          const profileLevel =
            typeof parsed.profileLevel === 'number' && Number.isFinite(parsed.profileLevel)
              ? Math.max(1, Math.min(40, Math.floor(parsed.profileLevel)))
              : DEFAULT_SETTINGS.profileLevel;
          const profileXp =
            typeof parsed.profileXp === 'number' && Number.isFinite(parsed.profileXp)
              ? Math.max(0, Math.min(5000, Math.floor(parsed.profileXp)))
              : DEFAULT_SETTINGS.profileXp;
          const competitiveRank =
            typeof parsed.competitiveRank === 'number' && Number.isFinite(parsed.competitiveRank)
              ? Math.max(-1, Math.min(18, Math.floor(parsed.competitiveRank)))
              : DEFAULT_SETTINGS.competitiveRank;
          const competitiveIconStyle: 'svg' | 'cs2-new' =
            parsed.competitiveIconStyle === 'cs2-new' ? 'cs2-new' : 'svg';
          const boostPlayerContrast =
            typeof parsed.boostPlayerContrast === 'boolean'
              ? parsed.boostPlayerContrast
              : DEFAULT_SETTINGS.boostPlayerContrast;
          const rawDp = parsed.damagePrediction;
          const damagePrediction: DamagePredictionSettings = {
            body:
              typeof rawDp?.body === 'boolean'
                ? rawDp.body
                : DEFAULT_SETTINGS.damagePrediction.body,
            headshot:
              typeof rawDp?.headshot === 'boolean'
                ? rawDp.headshot
                : DEFAULT_SETTINGS.damagePrediction.headshot,
            ragdoll:
              typeof rawDp?.ragdoll === 'boolean'
                ? rawDp.ragdoll
                : DEFAULT_SETTINGS.damagePrediction.ragdoll,
          };
          const loadoutDecks = sanitizeLoadoutDecks(parsed.loadoutDecks);
          const equippedCharmId =
            typeof parsed.equippedCharmId === 'string' && parsed.equippedCharmId.trim()
              ? parsed.equippedCharmId.trim()
              : null;
          const autoexecScript =
            typeof parsed.autoexecScript === 'string' ? parsed.autoexecScript : '';
          const consoleBinds =
            parsed.consoleBinds && typeof parsed.consoleBinds === 'object'
              ? { ...(parsed.consoleBinds as Record<string, string>) }
              : {};
          return {
            ...DEFAULT_SETTINGS,
            ...parsed,
            mapId,
            graphicsQuality,
            fpsLimit,
            profileLevel,
            profileXp,
            competitiveRank,
            competitiveIconStyle,
            boostPlayerContrast,
            damagePrediction,
            equippedCharmId,
            loadoutDecks,
            autoexecScript,
            consoleBinds,
            crosshair: { ...DEFAULT_SETTINGS.crosshair, ...(parsed.crosshair ?? {}) },
            keyBindings: { ...DEFAULT_KEY_BINDINGS, ...(parsed.keyBindings ?? {}) },
            equippedSkins: { ...(parsed.equippedSkins ?? {}) },
          };
        }
      }
    } catch {
      // Fallback to defaults when storage is blocked or unavailable
    }
    return {
      ...DEFAULT_SETTINGS,
      damagePrediction: { ...DEFAULT_SETTINGS.damagePrediction },
      loadoutDecks: createDefaultLoadoutDecks(),
      consoleBinds: {},
      crosshair: { ...DEFAULT_SETTINGS.crosshair },
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
      equippedSkins: {},
    };
  }

  public save(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      }
    } catch {
      // Ignore storage quota / sandbox restrictions
    }
  }

  public update<K extends keyof UserSettings>(key: K, value: UserSettings[K]): void {
    this.settings[key] = value;
    this.save();
  }
}

export const settingsStore = SettingsStore.getInstance();
