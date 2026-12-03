import { AABBCollider, LadderVolume, MapBounds } from '../physics/KinematicPlayerController.js';
import {
  MapBlockCollider,
  CalloutZone,
  TacticalBotConfig,
  CS_OFFICE_BOUNDS,
  CS_OFFICE_BLOCKS,
  CS_OFFICE_COLLIDERS,
  BOMBSITES as CS_OFFICE_BOMBSITES,
  SPAWN_POINTS as CS_OFFICE_SPAWN_POINTS,
  SPAWN_ZONES as CS_OFFICE_SPAWN_ZONES,
  CALLOUT_ZONES as CS_OFFICE_CALLOUT_ZONES,
  getCalloutName as getOfficeCalloutName,
  TACTICAL_BOTS as CS_OFFICE_BOTS,
} from './CsOfficeData.js';
import {
  DE_DUST2_BOUNDS,
  DE_DUST2_BLOCKS,
  DE_DUST2_COLLIDERS,
  DE_DUST2_BOMBSITES,
  DE_DUST2_SPAWN_POINTS,
  DE_DUST2_SPAWN_ZONES,
  DE_DUST2_CALLOUT_ZONES,
  getDust2CalloutName,
  DE_DUST2_BOTS,
  DE_DUST2_NAV_GRAPH,
} from './DeDust2Data.js';
import {
  BreakableBlockSpec,
  DE_NUKE_BOUNDS,
  DE_NUKE_BLOCKS,
  DE_NUKE_COLLIDERS,
  DE_NUKE_LADDERS,
  DE_NUKE_BREAKABLES,
  DE_NUKE_BOMBSITES,
  DE_NUKE_SPAWN_POINTS,
  DE_NUKE_SPAWN_ZONES,
  DE_NUKE_CALLOUT_ZONES,
  getNukeCalloutName,
  DE_NUKE_BOTS,
  DE_NUKE_NAV_GRAPH,
} from './DeNukeData.js';
import {
  DE_INFERNO_BOUNDS,
  DE_INFERNO_BLOCKS,
  DE_INFERNO_COLLIDERS,
  DE_INFERNO_LADDERS,
  DE_INFERNO_BREAKABLES,
  DE_INFERNO_BOMBSITES,
  DE_INFERNO_SPAWN_POINTS,
  DE_INFERNO_SPAWN_ZONES,
  DE_INFERNO_CALLOUT_ZONES,
  getInfernoCalloutName,
  DE_INFERNO_BOTS,
  DE_INFERNO_NAV_GRAPH,
} from './DeInfernoData.js';
import {
  DE_ANUBIS_BOUNDS,
  DE_ANUBIS_BLOCKS,
  DE_ANUBIS_COLLIDERS,
  DE_ANUBIS_LADDERS,
  DE_ANUBIS_BOMBSITES,
  DE_ANUBIS_SPAWN_POINTS,
  DE_ANUBIS_SPAWN_ZONES,
  DE_ANUBIS_CALLOUT_ZONES,
  getAnubisCalloutName,
  DE_ANUBIS_BOTS,
  DE_ANUBIS_NAV_GRAPH,
} from './DeAnubisData.js';
import {
  DE_ANCIENT_BOUNDS,
  DE_ANCIENT_BLOCKS,
  DE_ANCIENT_COLLIDERS,
  DE_ANCIENT_LADDERS,
  DE_ANCIENT_BOMBSITES,
  DE_ANCIENT_SPAWN_POINTS,
  DE_ANCIENT_SPAWN_ZONES,
  DE_ANCIENT_CALLOUT_ZONES,
  getAncientCalloutName,
  DE_ANCIENT_BOTS,
  DE_ANCIENT_NAV_GRAPH,
} from './DeAncientData.js';
import {
  FloorWeaponSpawnSpec,
  FY_SNOW_BOUNDS,
  FY_SNOW_BLOCKS,
  FY_SNOW_COLLIDERS,
  FY_SNOW_FLOOR_WEAPONS,
  FY_SNOW_BOMBSITES,
  FY_SNOW_SPAWN_POINTS,
  FY_SNOW_SPAWN_ZONES,
  FY_SNOW_CALLOUT_ZONES,
  getSnowCalloutName,
  FY_SNOW_BOTS,
  FY_SNOW_NAV_GRAPH,
} from './FySnowData.js';
import {
  HostageSpawnSpec,
  MapObjectiveType,
  RescueZoneSpec,
  CS_OFFICE_HOSTAGE_SPAWNS,
  CS_OFFICE_RESCUE_ZONES,
} from './HostageConfig.js';
import {
  DE_MIRAGE_BOUNDS,
  DE_MIRAGE_BLOCKS,
  DE_MIRAGE_COLLIDERS,
  DE_MIRAGE_LADDERS,
  DE_MIRAGE_BOMBSITES,
  DE_MIRAGE_SPAWN_POINTS,
  DE_MIRAGE_SPAWN_ZONES,
  DE_MIRAGE_CALLOUT_ZONES,
  getMirageCalloutName,
  DE_MIRAGE_BOTS,
  DE_MIRAGE_NAV_GRAPH,
} from './cs2go/DeMirageData.js';
import {
  DE_VERTIGO_BOUNDS,
  DE_VERTIGO_BLOCKS,
  DE_VERTIGO_COLLIDERS,
  DE_VERTIGO_LADDERS,
  DE_VERTIGO_BOMBSITES,
  DE_VERTIGO_SPAWN_POINTS,
  DE_VERTIGO_SPAWN_ZONES,
  DE_VERTIGO_CALLOUT_ZONES,
  getVertigoCalloutName,
  DE_VERTIGO_BOTS,
  DE_VERTIGO_NAV_GRAPH,
} from './cs2go/DeVertigoData.js';
import {
  DE_CACHE_BOUNDS,
  DE_CACHE_BLOCKS,
  DE_CACHE_COLLIDERS,
  DE_CACHE_LADDERS,
  DE_CACHE_BOMBSITES,
  DE_CACHE_SPAWN_POINTS,
  DE_CACHE_SPAWN_ZONES,
  DE_CACHE_CALLOUT_ZONES,
  getCacheCalloutName,
  DE_CACHE_BOTS,
  DE_CACHE_NAV_GRAPH,
} from './cs2go/DeCacheData.js';
import {
  CS2_DUST2_BOUNDS,
  CS2_DUST2_BLOCKS,
  CS2_DUST2_COLLIDERS,
  CS2_DUST2_LADDERS,
  CS2_DUST2_BOMBSITES,
  CS2_DUST2_SPAWN_POINTS,
  CS2_DUST2_SPAWN_ZONES,
  CS2_DUST2_CALLOUT_ZONES,
  getCs2Dust2CalloutName,
  CS2_DUST2_BOTS,
  CS2_DUST2_NAV_GRAPH,
} from './cs2go/Cs2Dust2Data.js';
import {
  CS2_INFERNO_BOUNDS,
  CS2_INFERNO_BLOCKS,
  CS2_INFERNO_COLLIDERS,
  CS2_INFERNO_LADDERS,
  CS2_INFERNO_BOMBSITES,
  CS2_INFERNO_SPAWN_POINTS,
  CS2_INFERNO_SPAWN_ZONES,
  CS2_INFERNO_CALLOUT_ZONES,
  getCs2InfernoCalloutName,
  CS2_INFERNO_BOTS,
  CS2_INFERNO_NAV_GRAPH,
} from './cs2go/Cs2InfernoData.js';
import {
  CS2_NUKE_BOUNDS,
  CS2_NUKE_BLOCKS,
  CS2_NUKE_COLLIDERS,
  CS2_NUKE_LADDERS,
  CS2_NUKE_BOMBSITES,
  CS2_NUKE_SPAWN_POINTS,
  CS2_NUKE_SPAWN_ZONES,
  CS2_NUKE_CALLOUT_ZONES,
  getCs2NukeCalloutName,
  CS2_NUKE_BOTS,
  CS2_NUKE_NAV_GRAPH,
} from './cs2go/Cs2NukeData.js';
import { CS_OFFICE_NAV_GRAPH, type NavNode } from './TacticalNavGraph.js';
import type { BotStrategyRoutes, StrategyWaypoint } from '../simulation/BotRoundStrategy.js';
import {
  CS_ASSAULT_BLOCKS,
  CS_ASSAULT_BOMBSITES,
  CS_ASSAULT_BOTS,
  CS_ASSAULT_BOUNDS,
  CS_ASSAULT_CALLOUT_ZONES,
  CS_ASSAULT_COLLIDERS,
  CS_ASSAULT_NAV_GRAPH,
  CS_ASSAULT_SPAWN_POINTS,
  CS_ASSAULT_SPAWN_ZONES,
  CS_ITALY_BLOCKS,
  CS_ITALY_BOMBSITES,
  CS_ITALY_BOTS,
  CS_ITALY_BOUNDS,
  CS_ITALY_CALLOUT_ZONES,
  CS_ITALY_COLLIDERS,
  CS_ITALY_NAV_GRAPH,
  CS_ITALY_SPAWN_POINTS,
  CS_ITALY_SPAWN_ZONES,
  CS_OFFICE_GLB_BLOCKS,
  CS_OFFICE_GLB_BOMBSITES,
  CS_OFFICE_GLB_BOTS,
  CS_OFFICE_GLB_BOUNDS,
  CS_OFFICE_GLB_CALLOUT_ZONES,
  CS_OFFICE_GLB_COLLIDERS,
  CS_OFFICE_GLB_NAV_GRAPH,
  CS_OFFICE_GLB_SPAWN_POINTS,
  CS_OFFICE_GLB_SPAWN_ZONES,
  getAssaultCalloutName,
  getItalyCalloutName,
  getOfficeGlbCalloutName,
} from './ImportedMapsData.js';

export type MapId =
  | 'de_dust2'
  | 'cs_office'
  | 'cs_office_glb'
  | 'cs_assault'
  | 'cs_italy'
  | 'de_nuke'
  | 'de_inferno'
  | 'de_anubis'
  | 'de_ancient'
  | 'fy_snow'
  | 'de_mirage'
  | 'de_vertigo'
  | 'de_cache'
  | 'cs2_dust2'
  | 'cs2_inferno'
  | 'cs2_nuke';

function navListToRecord(nodes: readonly NavNode[]): Record<string, NavNode> {
  const out: Record<string, NavNode> = {};
  for (const n of nodes) out[n.id] = n;
  return out;
}

export const DEFAULT_MAP_ID: MapId = 'de_dust2';

export interface MapBombsiteEntry {
  center: { x: number; y: number; z: number };
  radius: number;
}

export interface MapAIConfig {
  navGraph: Record<string, NavNode>;
  vanguardHolds: readonly string[];
  syndicateExecutes: readonly string[];
  smokeChokes: readonly string[];
  postPlantFallbackNode: string;
  strategyRoutes: BotStrategyRoutes;
}

function nodePos(graph: Record<string, NavNode>, id: string, fallback: { x: number; y: number; z: number }) {
  return graph[id]?.pos ?? fallback;
}

function buildLaneWaypoints(
  graph: Record<string, NavNode>,
  ids: readonly string[],
  fallback: { x: number; y: number; z: number }
): StrategyWaypoint[] {
  return ids.map((id) => ({
    position: { ...nodePos(graph, id, fallback) },
    radius: 2.2,
    timeout: 9.0,
  }));
}

function buildStrategyRoutes(
  graph: Record<string, NavNode>,
  bombsites: { A: MapBombsiteEntry; B: MapBombsiteEntry },
  spec: {
    lanes: {
      longA: readonly string[];
      shortA: readonly string[];
      tunnelsB: readonly string[];
      midB: readonly string[];
    };
    anchorsA: readonly string[];
    anchorsB: readonly string[];
    ctRotate?: readonly string[];
  }
): BotStrategyRoutes {
  return {
    directRotations: true,
    sites: {
      a: { ...bombsites.A.center },
      b: { ...bombsites.B.center },
    },
    lanes: {
      longA: buildLaneWaypoints(graph, spec.lanes.longA, bombsites.A.center),
      shortA: buildLaneWaypoints(graph, spec.lanes.shortA, bombsites.A.center),
      tunnelsB: buildLaneWaypoints(graph, spec.lanes.tunnelsB, bombsites.B.center),
      midB: buildLaneWaypoints(graph, spec.lanes.midB, bombsites.B.center),
    },
    anchors: {
      a: spec.anchorsA.map((id) => ({ ...nodePos(graph, id, bombsites.A.center) })),
      b: spec.anchorsB.map((id) => ({ ...nodePos(graph, id, bombsites.B.center) })),
    },
    ...(spec.ctRotate
      ? { ctRotate: buildLaneWaypoints(graph, spec.ctRotate, bombsites.A.center) }
      : {}),
  };
}

export interface MapDescriptor {
  id: MapId;
  displayName: string;
  objectiveType: MapObjectiveType;
  bounds: MapBounds;
  blocks: MapBlockCollider[];
  colliders: AABBCollider[];
  ladders: readonly LadderVolume[];
  breakables: readonly BreakableBlockSpec[];
  hostageSpawns: readonly HostageSpawnSpec[];
  rescueZones: readonly RescueZoneSpec[];
  floorWeaponSpawns: readonly FloorWeaponSpawnSpec[];
  bombsites: {
    A: MapBombsiteEntry;
    B: MapBombsiteEntry;
  };
  spawnPoints: {
    VANGUARD_CT: { x: number; y: number; z: number };
    OBSIDIAN_T: { x: number; y: number; z: number };
  };
  spawnZones: {
    VANGUARD_BUY_ZONE: { minX: number; maxX: number; minZ: number; maxZ: number };
    SYNDICATE_BUY_ZONE: { minX: number; maxX: number; minZ: number; maxZ: number };
  };
  calloutZones: CalloutZone[];
  getCalloutName: (x: number, y: number, z: number) => string;
  tacticalBots: TacticalBotConfig[];
  aiConfig: MapAIConfig;
  isGlbArena: boolean;
  initialYaw: {
    Vanguard: number;
    Syndicate: number;
  };
}

export const MAP_REGISTRY: Readonly<Record<MapId, MapDescriptor>> = Object.freeze({
  de_dust2: {
    id: 'de_dust2',
    displayName: 'DE_DUST2',
    objectiveType: 'bomb',
    bounds: DE_DUST2_BOUNDS,
    blocks: DE_DUST2_BLOCKS,
    colliders: DE_DUST2_COLLIDERS,
    ladders: [],
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: DE_DUST2_BOMBSITES,
    spawnPoints: DE_DUST2_SPAWN_POINTS,
    spawnZones: DE_DUST2_SPAWN_ZONES,
    calloutZones: DE_DUST2_CALLOUT_ZONES,
    getCalloutName: getDust2CalloutName,
    tacticalBots: DE_DUST2_BOTS,
    aiConfig: {
      navGraph: DE_DUST2_NAV_GRAPH,
      vanguardHolds: [
        'long_corner',
        'default',
        'short_plat',
        'goose',
        'mid_doors_north',
        'b_default',
        'b_doors_in',
        'b_back_plat',
        'b_car',
        'b_window_in',
        'ramp_top',
        'car',
        'site_center',
        'ct_mid',
        'stairs_bot',
        'site_sw',
        'site_e',
        'elbow',
        'pit',
      ],
      syndicateExecutes: [
        'default',
        'site_center',
        'b_default',
        'b_back_plat',
        'b_site_south',
        'b_car',
        'site_nw',
        'site_n',
        'short_plat',
        'xbox_bot',
        'mid_doors_south',
        'upper_tunnels_mid',
        'lower_tunnels_west',
        'long_corner',
        'car',
        'elbow',
        'goose',
      ],
      smokeChokes: [
        'long_corner',
        'ramp_top',
        'short_plat',
        'mid_doors_north',
        'b_doors_in',
        'b_window_in',
        'upper_tunnels_exit',
      ],
      postPlantFallbackNode: 'goose',
      strategyRoutes: buildStrategyRoutes(DE_DUST2_NAV_GRAPH, DE_DUST2_BOMBSITES, {
        lanes: {
          longA: ['long_1', 'long_3', 'long_4', 'elbow', 'car', 'long_corner', 'site_e', 'default'],
          shortA: ['top_mid', 'short_t', 'short_1', 'stairs_bot', 'stairs_top', 'short_plat', 'site_sw', 'default'],
          tunnelsB: [
            't_west_bridge',
            't_outside_tunnels',
            'upper_tunnels_entry',
            'upper_tunnels_mid',
            'upper_tunnels_exit',
            'b_tunnels_mouth',
            'b_site_south',
            'b_default',
          ],
          midB: [
            'suicide_mid',
            'top_mid',
            'mid_alley',
            'xbox_bot',
            'mid_doors_south',
            'mid_doors_north',
            'ct_mid',
            'ct_mid_west',
            'b_doors_out',
            'b_doors_in',
            'b_default',
          ],
        },
        anchorsA: ['default', 'goose', 'short_plat', 'long_corner', 'ramp_top', 'ninja', 'site_nw'],
        anchorsB: ['b_default', 'b_back_plat', 'b_car', 'b_doors_in', 'b_window_in', 'b_site_south'],
        ctRotate: ['ct_mid', 'ct_mid_west', 'ramp_top'],
      }),
    },
    isGlbArena: true,
    initialYaw: { Vanguard: -0.35, Syndicate: -Math.PI * 0.5 },
  },
  cs_office: {
    id: 'cs_office',
    displayName: 'CS_OFFICE (HOSTAGE)',
    objectiveType: 'hostage',
    bounds: CS_OFFICE_BOUNDS,
    blocks: CS_OFFICE_BLOCKS,
    colliders: CS_OFFICE_COLLIDERS,
    ladders: [],
    breakables: [],
    hostageSpawns: CS_OFFICE_HOSTAGE_SPAWNS,
    rescueZones: CS_OFFICE_RESCUE_ZONES,
    floorWeaponSpawns: [],
    bombsites: CS_OFFICE_BOMBSITES,
    spawnPoints: CS_OFFICE_SPAWN_POINTS,
    spawnZones: CS_OFFICE_SPAWN_ZONES,
    calloutZones: CS_OFFICE_CALLOUT_ZONES,
    getCalloutName: getOfficeCalloutName,
    tacticalBots: CS_OFFICE_BOTS,
    aiConfig: {
      navGraph: CS_OFFICE_NAV_GRAPH,
      vanguardHolds: [
        'front_hall_mid',
        'sniper_mezz_center',
        'front_hall_west',
        'front_hall_east',
        'long_hall_north',
        'side_hall_west',
        'storage_entry',
        'a_site_center',
        'b_site_paper_center',
        'main_hall_north',
      ],
      syndicateExecutes: [
        'a_site_center',
        'a_site_west_door',
        'b_site_paper_center',
        'b_site_paper_south',
        'main_hall_north',
        'long_hall_mid_n',
        'front_main_door',
        'kitchen_north_door',
        'side_hall_west',
      ],
      smokeChokes: ['front_main_door', 'long_hall_north', 'a_site_north_door', 'b_site_paper_east'],
      postPlantFallbackNode: 'a_site_east',
      strategyRoutes: buildStrategyRoutes(CS_OFFICE_NAV_GRAPH, CS_OFFICE_BOMBSITES, {
        lanes: {
          longA: ['main_hall_north', 'a_site_west_door', 'a_site_center'],
          shortA: ['front_hall_mid', 'a_site_north_door', 'a_site_center'],
          tunnelsB: ['long_hall_mid_n', 'b_site_paper_south', 'b_site_paper_center'],
          midB: ['front_main_door', 'b_site_paper_east', 'b_site_paper_center'],
        },
        anchorsA: ['front_hall_mid', 'a_site_center', 'sniper_mezz_center'],
        anchorsB: ['long_hall_north', 'b_site_paper_center', 'side_hall_west'],
        ctRotate: ['front_hall_mid', 'main_hall_north'],
      }),
    },
    isGlbArena: false,
    initialYaw: { Vanguard: Math.PI, Syndicate: 0 },
  },
  cs_office_glb: {
    id: 'cs_office_glb',
    displayName: 'CS_OFFICE',
    objectiveType: 'elimination',
    bounds: CS_OFFICE_GLB_BOUNDS,
    blocks: CS_OFFICE_GLB_BLOCKS,
    colliders: CS_OFFICE_GLB_COLLIDERS,
    ladders: [],
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS_OFFICE_GLB_BOMBSITES,
    spawnPoints: CS_OFFICE_GLB_SPAWN_POINTS,
    spawnZones: CS_OFFICE_GLB_SPAWN_ZONES,
    calloutZones: CS_OFFICE_GLB_CALLOUT_ZONES,
    getCalloutName: getOfficeGlbCalloutName,
    tacticalBots: CS_OFFICE_GLB_BOTS,
    aiConfig: {
      navGraph: CS_OFFICE_GLB_NAV_GRAPH,
      vanguardHolds: ['office_glb_ct', 'office_glb_mid'],
      syndicateExecutes: ['office_glb_mid', 'office_glb_t'],
      smokeChokes: ['office_glb_mid'],
      postPlantFallbackNode: 'office_glb_mid',
      strategyRoutes: buildStrategyRoutes(CS_OFFICE_GLB_NAV_GRAPH, CS_OFFICE_GLB_BOMBSITES, {
        lanes: {
          longA: ['office_glb_ct', 'office_glb_mid', 'office_glb_t'],
          shortA: ['office_glb_ct', 'office_glb_mid'],
          tunnelsB: ['office_glb_t', 'office_glb_mid'],
          midB: ['office_glb_mid', 'office_glb_ct'],
        },
        anchorsA: ['office_glb_ct', 'office_glb_mid'],
        anchorsB: ['office_glb_t', 'office_glb_mid'],
        ctRotate: ['office_glb_ct', 'office_glb_mid'],
      }),
    },
    isGlbArena: true,
    initialYaw: { Vanguard: Math.PI, Syndicate: 0 },
  },
  cs_assault: {
    id: 'cs_assault',
    displayName: 'CS_ASSAULT',
    objectiveType: 'elimination',
    bounds: CS_ASSAULT_BOUNDS,
    blocks: CS_ASSAULT_BLOCKS,
    colliders: CS_ASSAULT_COLLIDERS,
    ladders: [],
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS_ASSAULT_BOMBSITES,
    spawnPoints: CS_ASSAULT_SPAWN_POINTS,
    spawnZones: CS_ASSAULT_SPAWN_ZONES,
    calloutZones: CS_ASSAULT_CALLOUT_ZONES,
    getCalloutName: getAssaultCalloutName,
    tacticalBots: CS_ASSAULT_BOTS,
    aiConfig: {
      navGraph: CS_ASSAULT_NAV_GRAPH,
      vanguardHolds: ['assault_ct', 'assault_mid'],
      syndicateExecutes: ['assault_mid', 'assault_t'],
      smokeChokes: ['assault_mid'],
      postPlantFallbackNode: 'assault_mid',
      strategyRoutes: buildStrategyRoutes(CS_ASSAULT_NAV_GRAPH, CS_ASSAULT_BOMBSITES, {
        lanes: {
          longA: ['assault_ct', 'assault_mid', 'assault_t'],
          shortA: ['assault_ct', 'assault_mid'],
          tunnelsB: ['assault_t', 'assault_mid'],
          midB: ['assault_mid', 'assault_ct'],
        },
        anchorsA: ['assault_ct', 'assault_mid'],
        anchorsB: ['assault_t', 'assault_mid'],
        ctRotate: ['assault_ct', 'assault_mid'],
      }),
    },
    isGlbArena: true,
    initialYaw: { Vanguard: Math.PI, Syndicate: 0 },
  },
  cs_italy: {
    id: 'cs_italy',
    displayName: 'CS_ITALY',
    objectiveType: 'elimination',
    bounds: CS_ITALY_BOUNDS,
    blocks: CS_ITALY_BLOCKS,
    colliders: CS_ITALY_COLLIDERS,
    ladders: [],
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS_ITALY_BOMBSITES,
    spawnPoints: CS_ITALY_SPAWN_POINTS,
    spawnZones: CS_ITALY_SPAWN_ZONES,
    calloutZones: CS_ITALY_CALLOUT_ZONES,
    getCalloutName: getItalyCalloutName,
    tacticalBots: CS_ITALY_BOTS,
    aiConfig: {
      navGraph: CS_ITALY_NAV_GRAPH,
      vanguardHolds: ['italy_ct', 'italy_mid'],
      syndicateExecutes: ['italy_mid', 'italy_t'],
      smokeChokes: ['italy_mid'],
      postPlantFallbackNode: 'italy_mid',
      strategyRoutes: buildStrategyRoutes(CS_ITALY_NAV_GRAPH, CS_ITALY_BOMBSITES, {
        lanes: {
          longA: ['italy_ct', 'italy_mid', 'italy_t'],
          shortA: ['italy_ct', 'italy_mid'],
          tunnelsB: ['italy_t', 'italy_mid'],
          midB: ['italy_mid', 'italy_ct'],
        },
        anchorsA: ['italy_ct', 'italy_mid'],
        anchorsB: ['italy_t', 'italy_mid'],
        ctRotate: ['italy_ct', 'italy_mid'],
      }),
    },
    isGlbArena: true,
    initialYaw: { Vanguard: Math.PI, Syndicate: 0 },
  },
  de_nuke: {
    id: 'de_nuke',
    displayName: 'DE_NUKE',
    objectiveType: 'bomb',
    bounds: CS2_NUKE_BOUNDS,
    blocks: CS2_NUKE_BLOCKS,
    colliders: CS2_NUKE_COLLIDERS,
    ladders: CS2_NUKE_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS2_NUKE_BOMBSITES,
    spawnPoints: CS2_NUKE_SPAWN_POINTS,
    spawnZones: CS2_NUKE_SPAWN_ZONES,
    calloutZones: CS2_NUKE_CALLOUT_ZONES,
    getCalloutName: getCs2NukeCalloutName,
    tacticalBots: CS2_NUKE_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(CS2_NUKE_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, CS2_NUKE_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(CS2_NUKE_BOMBSITES.A.center.x - CS2_NUKE_SPAWN_POINTS.VANGUARD_CT.x),
        -(CS2_NUKE_BOMBSITES.A.center.z - CS2_NUKE_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(CS2_NUKE_BOMBSITES.A.center.x - CS2_NUKE_SPAWN_POINTS.OBSIDIAN_T.x),
        -(CS2_NUKE_BOMBSITES.A.center.z - CS2_NUKE_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  de_inferno: {
    id: 'de_inferno',
    displayName: 'DE_INFERNO',
    objectiveType: 'bomb',
    bounds: CS2_INFERNO_BOUNDS,
    blocks: CS2_INFERNO_BLOCKS,
    colliders: CS2_INFERNO_COLLIDERS,
    ladders: CS2_INFERNO_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS2_INFERNO_BOMBSITES,
    spawnPoints: CS2_INFERNO_SPAWN_POINTS,
    spawnZones: CS2_INFERNO_SPAWN_ZONES,
    calloutZones: CS2_INFERNO_CALLOUT_ZONES,
    getCalloutName: getCs2InfernoCalloutName,
    tacticalBots: CS2_INFERNO_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(CS2_INFERNO_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, CS2_INFERNO_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(CS2_INFERNO_BOMBSITES.A.center.x - CS2_INFERNO_SPAWN_POINTS.VANGUARD_CT.x),
        -(CS2_INFERNO_BOMBSITES.A.center.z - CS2_INFERNO_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(CS2_INFERNO_BOMBSITES.A.center.x - CS2_INFERNO_SPAWN_POINTS.OBSIDIAN_T.x),
        -(CS2_INFERNO_BOMBSITES.A.center.z - CS2_INFERNO_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  fy_snow: {
    id: 'fy_snow',
    displayName: 'FY_SNOW (ICE ARENA)',
    objectiveType: 'elimination',
    bounds: FY_SNOW_BOUNDS,
    blocks: FY_SNOW_BLOCKS,
    colliders: FY_SNOW_COLLIDERS,
    ladders: [],
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: FY_SNOW_FLOOR_WEAPONS,
    bombsites: FY_SNOW_BOMBSITES,
    spawnPoints: FY_SNOW_SPAWN_POINTS,
    spawnZones: FY_SNOW_SPAWN_ZONES,
    calloutZones: FY_SNOW_CALLOUT_ZONES,
    getCalloutName: getSnowCalloutName,
    tacticalBots: FY_SNOW_BOTS,
    aiConfig: {
      navGraph: FY_SNOW_NAV_GRAPH,
      vanguardHolds: ['snow_w_lane', 'snow_mid', 'snow_e_lane'],
      syndicateExecutes: ['snow_w_lane', 'snow_mid', 'snow_e_lane'],
      smokeChokes: ['snow_mid'],
      postPlantFallbackNode: 'snow_mid',
      strategyRoutes: buildStrategyRoutes(FY_SNOW_NAV_GRAPH, FY_SNOW_BOMBSITES, {
        lanes: {
          longA: ['snow_w_lane', 'snow_mid'],
          shortA: ['snow_mid'],
          tunnelsB: ['snow_e_lane', 'snow_mid'],
          midB: ['snow_mid', 'snow_e_lane'],
        },
        anchorsA: ['snow_w_lane', 'snow_mid'],
        anchorsB: ['snow_e_lane', 'snow_mid'],
      }),
    },
    isGlbArena: true,
    initialYaw: { Vanguard: Math.PI, Syndicate: 0 },
  },
  de_mirage: {
    id: 'de_mirage',
    displayName: 'DE_MIRAGE',
    objectiveType: 'bomb',
    bounds: DE_MIRAGE_BOUNDS,
    blocks: DE_MIRAGE_BLOCKS,
    colliders: DE_MIRAGE_COLLIDERS,
    ladders: DE_MIRAGE_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: DE_MIRAGE_BOMBSITES,
    spawnPoints: DE_MIRAGE_SPAWN_POINTS,
    spawnZones: DE_MIRAGE_SPAWN_ZONES,
    calloutZones: DE_MIRAGE_CALLOUT_ZONES,
    getCalloutName: getMirageCalloutName,
    tacticalBots: DE_MIRAGE_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(DE_MIRAGE_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, DE_MIRAGE_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(DE_MIRAGE_BOMBSITES.A.center.x - DE_MIRAGE_SPAWN_POINTS.VANGUARD_CT.x),
        -(DE_MIRAGE_BOMBSITES.A.center.z - DE_MIRAGE_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(DE_MIRAGE_BOMBSITES.A.center.x - DE_MIRAGE_SPAWN_POINTS.OBSIDIAN_T.x),
        -(DE_MIRAGE_BOMBSITES.A.center.z - DE_MIRAGE_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  de_vertigo: {
    id: 'de_vertigo',
    displayName: 'DE_VERTIGO',
    objectiveType: 'bomb',
    bounds: DE_VERTIGO_BOUNDS,
    blocks: DE_VERTIGO_BLOCKS,
    colliders: DE_VERTIGO_COLLIDERS,
    ladders: DE_VERTIGO_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: DE_VERTIGO_BOMBSITES,
    spawnPoints: DE_VERTIGO_SPAWN_POINTS,
    spawnZones: DE_VERTIGO_SPAWN_ZONES,
    calloutZones: DE_VERTIGO_CALLOUT_ZONES,
    getCalloutName: getVertigoCalloutName,
    tacticalBots: DE_VERTIGO_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(DE_VERTIGO_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, DE_VERTIGO_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(DE_VERTIGO_BOMBSITES.A.center.x - DE_VERTIGO_SPAWN_POINTS.VANGUARD_CT.x),
        -(DE_VERTIGO_BOMBSITES.A.center.z - DE_VERTIGO_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(DE_VERTIGO_BOMBSITES.A.center.x - DE_VERTIGO_SPAWN_POINTS.OBSIDIAN_T.x),
        -(DE_VERTIGO_BOMBSITES.A.center.z - DE_VERTIGO_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  de_cache: {
    id: 'de_cache',
    displayName: 'DE_CACHE',
    objectiveType: 'bomb',
    bounds: DE_CACHE_BOUNDS,
    blocks: DE_CACHE_BLOCKS,
    colliders: DE_CACHE_COLLIDERS,
    ladders: DE_CACHE_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: DE_CACHE_BOMBSITES,
    spawnPoints: DE_CACHE_SPAWN_POINTS,
    spawnZones: DE_CACHE_SPAWN_ZONES,
    calloutZones: DE_CACHE_CALLOUT_ZONES,
    getCalloutName: getCacheCalloutName,
    tacticalBots: DE_CACHE_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(DE_CACHE_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, DE_CACHE_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(DE_CACHE_BOMBSITES.A.center.x - DE_CACHE_SPAWN_POINTS.VANGUARD_CT.x),
        -(DE_CACHE_BOMBSITES.A.center.z - DE_CACHE_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(DE_CACHE_BOMBSITES.A.center.x - DE_CACHE_SPAWN_POINTS.OBSIDIAN_T.x),
        -(DE_CACHE_BOMBSITES.A.center.z - DE_CACHE_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  cs2_dust2: {
    id: 'cs2_dust2',
    displayName: 'CS2 DUST II (NATIVE GLB)',
    objectiveType: 'bomb',
    bounds: CS2_DUST2_BOUNDS,
    blocks: CS2_DUST2_BLOCKS,
    colliders: CS2_DUST2_COLLIDERS,
    ladders: CS2_DUST2_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS2_DUST2_BOMBSITES,
    spawnPoints: CS2_DUST2_SPAWN_POINTS,
    spawnZones: CS2_DUST2_SPAWN_ZONES,
    calloutZones: CS2_DUST2_CALLOUT_ZONES,
    getCalloutName: getCs2Dust2CalloutName,
    tacticalBots: CS2_DUST2_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(CS2_DUST2_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, CS2_DUST2_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(CS2_DUST2_BOMBSITES.A.center.x - CS2_DUST2_SPAWN_POINTS.VANGUARD_CT.x),
        -(CS2_DUST2_BOMBSITES.A.center.z - CS2_DUST2_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(CS2_DUST2_BOMBSITES.A.center.x - CS2_DUST2_SPAWN_POINTS.OBSIDIAN_T.x),
        -(CS2_DUST2_BOMBSITES.A.center.z - CS2_DUST2_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  cs2_inferno: {
    id: 'cs2_inferno',
    displayName: 'CS2 INFERNO (NATIVE GLB)',
    objectiveType: 'bomb',
    bounds: CS2_INFERNO_BOUNDS,
    blocks: CS2_INFERNO_BLOCKS,
    colliders: CS2_INFERNO_COLLIDERS,
    ladders: CS2_INFERNO_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS2_INFERNO_BOMBSITES,
    spawnPoints: CS2_INFERNO_SPAWN_POINTS,
    spawnZones: CS2_INFERNO_SPAWN_ZONES,
    calloutZones: CS2_INFERNO_CALLOUT_ZONES,
    getCalloutName: getCs2InfernoCalloutName,
    tacticalBots: CS2_INFERNO_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(CS2_INFERNO_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, CS2_INFERNO_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(CS2_INFERNO_BOMBSITES.A.center.x - CS2_INFERNO_SPAWN_POINTS.VANGUARD_CT.x),
        -(CS2_INFERNO_BOMBSITES.A.center.z - CS2_INFERNO_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(CS2_INFERNO_BOMBSITES.A.center.x - CS2_INFERNO_SPAWN_POINTS.OBSIDIAN_T.x),
        -(CS2_INFERNO_BOMBSITES.A.center.z - CS2_INFERNO_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  cs2_nuke: {
    id: 'cs2_nuke',
    displayName: 'CS2 NUKE (NATIVE GLB)',
    objectiveType: 'bomb',
    bounds: CS2_NUKE_BOUNDS,
    blocks: CS2_NUKE_BLOCKS,
    colliders: CS2_NUKE_COLLIDERS,
    ladders: CS2_NUKE_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: CS2_NUKE_BOMBSITES,
    spawnPoints: CS2_NUKE_SPAWN_POINTS,
    spawnZones: CS2_NUKE_SPAWN_ZONES,
    calloutZones: CS2_NUKE_CALLOUT_ZONES,
    getCalloutName: getCs2NukeCalloutName,
    tacticalBots: CS2_NUKE_BOTS,
    aiConfig: (() => {
      const g = navListToRecord(CS2_NUKE_NAV_GRAPH);
      const ids = Object.keys(g);
      return {
        navGraph: g,
        vanguardHolds: ids.slice(0, 5),
        syndicateExecutes: ids.slice(5, 9),
        smokeChokes: ids.slice(9, 12),
        postPlantFallbackNode: ids[0] ?? 'n_0',
        strategyRoutes: buildStrategyRoutes(g, CS2_NUKE_BOMBSITES, {
          lanes: { longA: ids.slice(0, 4), shortA: ids.slice(4, 8), tunnelsB: ids.slice(8, 12), midB: ids.slice(12, 16) },
          anchorsA: ids.slice(0, 3),
          anchorsB: ids.slice(3, 6),
        }),
      };
    })(),
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.atan2(
        -(CS2_NUKE_BOMBSITES.A.center.x - CS2_NUKE_SPAWN_POINTS.VANGUARD_CT.x),
        -(CS2_NUKE_BOMBSITES.A.center.z - CS2_NUKE_SPAWN_POINTS.VANGUARD_CT.z)
      ),
      Syndicate: Math.atan2(
        -(CS2_NUKE_BOMBSITES.A.center.x - CS2_NUKE_SPAWN_POINTS.OBSIDIAN_T.x),
        -(CS2_NUKE_BOMBSITES.A.center.z - CS2_NUKE_SPAWN_POINTS.OBSIDIAN_T.z)
      ),
    },
  },
  de_anubis: {
    id: 'de_anubis',
    displayName: 'DE_ANUBIS',
    objectiveType: 'bomb',
    bounds: DE_ANUBIS_BOUNDS,
    blocks: DE_ANUBIS_BLOCKS,
    colliders: DE_ANUBIS_COLLIDERS,
    ladders: DE_ANUBIS_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: DE_ANUBIS_BOMBSITES,
    spawnPoints: DE_ANUBIS_SPAWN_POINTS,
    spawnZones: DE_ANUBIS_SPAWN_ZONES,
    calloutZones: DE_ANUBIS_CALLOUT_ZONES,
    getCalloutName: getAnubisCalloutName,
    tacticalBots: DE_ANUBIS_BOTS,
    aiConfig: {
      navGraph: DE_ANUBIS_NAV_GRAPH,
      vanguardHolds: ['anu_a_site', 'anu_mid_doors', 'anu_connector', 'anu_b_site'],
      syndicateExecutes: ['anu_a_fountain', 'anu_mid_bridge', 'anu_canal_east', 'anu_b_main'],
      smokeChokes: ['anu_a_ct_stairs', 'anu_mid_doors', 'anu_connector', 'anu_b_main'],
      postPlantFallbackNode: 'anu_a_fountain',
      strategyRoutes: buildStrategyRoutes(DE_ANUBIS_NAV_GRAPH, DE_ANUBIS_BOMBSITES, {
        lanes: {
          longA: ['anu_t_north', 'anu_a_main', 'anu_a_fountain', 'anu_a_site'],
          shortA: ['anu_t_mid', 'anu_mid_bridge', 'anu_mid_doors', 'anu_a_ct_stairs'],
          tunnelsB: ['anu_t_south', 'anu_b_main', 'anu_b_site'],
          midB: ['anu_t_mid', 'anu_canal_west', 'anu_canal_east', 'anu_connector', 'anu_b_site'],
        },
        anchorsA: ['anu_a_site', 'anu_a_ct_stairs', 'anu_mid_doors'],
        anchorsB: ['anu_b_site', 'anu_connector', 'anu_b_ct'],
      }),
    },
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.PI * 0.5,
      Syndicate: -Math.PI * 0.5,
    },
  },
  de_ancient: {
    id: 'de_ancient',
    displayName: 'DE_ANCIENT',
    objectiveType: 'bomb',
    bounds: DE_ANCIENT_BOUNDS,
    blocks: DE_ANCIENT_BLOCKS,
    colliders: DE_ANCIENT_COLLIDERS,
    ladders: DE_ANCIENT_LADDERS,
    breakables: [],
    hostageSpawns: [],
    rescueZones: [],
    floorWeaponSpawns: [],
    bombsites: DE_ANCIENT_BOMBSITES,
    spawnPoints: DE_ANCIENT_SPAWN_POINTS,
    spawnZones: DE_ANCIENT_SPAWN_ZONES,
    calloutZones: DE_ANCIENT_CALLOUT_ZONES,
    getCalloutName: getAncientCalloutName,
    tacticalBots: DE_ANCIENT_BOTS,
    aiConfig: {
      navGraph: DE_ANCIENT_NAV_GRAPH,
      vanguardHolds: ['anc_a_site', 'anc_donut', 'anc_cave', 'anc_b_site'],
      syndicateExecutes: ['anc_a_entry', 'anc_mid', 'anc_cave', 'anc_b_ramp'],
      smokeChokes: ['anc_donut', 'anc_red_room', 'anc_cave', 'anc_b_ramp'],
      postPlantFallbackNode: 'anc_a_entry',
      strategyRoutes: buildStrategyRoutes(DE_ANCIENT_NAV_GRAPH, DE_ANCIENT_BOMBSITES, {
        lanes: {
          longA: ['anc_t_north', 'anc_a_main', 'anc_a_entry', 'anc_a_site'],
          shortA: ['anc_elbow', 'anc_mid', 'anc_donut', 'anc_a_site'],
          tunnelsB: ['anc_t_south', 'anc_b_ramp', 'anc_b_site'],
          midB: ['anc_elbow', 'anc_mid', 'anc_cave', 'anc_b_site'],
        },
        anchorsA: ['anc_a_site', 'anc_donut', 'anc_a_ct'],
        anchorsB: ['anc_b_site', 'anc_cave', 'anc_b_ct'],
      }),
    },
    isGlbArena: true,
    initialYaw: {
      Vanguard: Math.PI * 0.5,
      Syndicate: -Math.PI * 0.5,
    },
  },
});

export function isValidMapId(value: unknown): value is MapId {
  return (
    value === 'de_dust2' ||
    value === 'cs_office' ||
    value === 'cs_office_glb' ||
    value === 'cs_assault' ||
    value === 'cs_italy' ||
    value === 'de_nuke' ||
    value === 'de_inferno' ||
    value === 'de_anubis' ||
    value === 'de_ancient' ||
    value === 'fy_snow' ||
    value === 'de_mirage' ||
    value === 'de_vertigo' ||
    value === 'de_cache' ||
    value === 'cs2_dust2' ||
    value === 'cs2_inferno' ||
    value === 'cs2_nuke'
  );
}

export function getMapDescriptor(mapId?: string | null): MapDescriptor {
  if (isValidMapId(mapId)) {
    return MAP_REGISTRY[mapId];
  }
  return MAP_REGISTRY[DEFAULT_MAP_ID];
}
