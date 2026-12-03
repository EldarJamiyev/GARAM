import type { AABBCollider, LadderVolume, MapBounds } from '../physics/KinematicPlayerController.js';
import type { MapBlockCollider, CalloutZone, TacticalBotConfig } from './CsOfficeData.js';
import type { NavNode } from './TacticalNavGraph.js';

/**
 * DE_ANUBIS — Counter-Strike 2 Active Duty Egyptian Sandstone & Canal Arena
 * Elevation Tiers:
 *   - Canal Basin & Water Underpass (Connector <-> B Ruins) : y = -1.8m
 *   - Mid Bridge / Courtyard / B Temple Ruins               : y =  0.0m
 *   - A Main / Fountain / Bombsite A Sanctuary              : y =  1.2m
 */
export const DE_ANUBIS_BOUNDS: MapBounds = {
  minX: -46,
  maxX: 46,
  minZ: -40,
  maxZ: 40,
};

const CANAL_Y = -1.8;
const A_PLAT_Y = 1.2;
const WALL_H = 7.6;

function buildStairs(
  prefix: string,
  axis: 'x' | 'z',
  startCoord: number,
  endCoord: number,
  crossMin: number,
  crossMax: number,
  startY: number,
  endY: number,
  stepCount: number,
  theme: MapBlockCollider['theme'] = 'sanctum'
): MapBlockCollider[] {
  const steps: MapBlockCollider[] = [];
  const run = (endCoord - startCoord) / stepCount;
  const rise = (endY - startY) / stepCount;
  for (let i = 0; i < stepCount; i++) {
    const c0 = startCoord + i * run;
    const c1 = startCoord + (i + 1) * run;
    steps.push({
      id: `${prefix}_stairs_${i + 1}`,
      minX: axis === 'x' ? Math.min(c0, c1) : crossMin,
      maxX: axis === 'x' ? Math.max(c0, c1) : crossMax,
      minY: Number(Math.min(startY + i * rise, startY + (i + 1) * rise).toFixed(3)),
      maxY: Number(Math.max(startY + i * rise, startY + (i + 1) * rise).toFixed(3)),
      minZ: axis === 'z' ? Math.min(c0, c1) : crossMin,
      maxZ: axis === 'z' ? Math.max(c0, c1) : crossMax,
      material: 'CONCRETE',
      theme,
    });
  }
  return steps;
}

export const DE_ANUBIS_BLOCKS: MapBlockCollider[] = [
  // Outer Perimeter Sandstone Bastions
  { id: 'anu_perim_n', minX: -46, maxX: 46, minY: CANAL_Y, maxY: WALL_H, minZ: -41, maxZ: -40, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_perim_s', minX: -46, maxX: 46, minY: CANAL_Y, maxY: WALL_H, minZ: 40, maxZ: 41, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_perim_w', minX: -47, maxX: -46, minY: CANAL_Y, maxY: WALL_H, minZ: -41, maxZ: 41, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_perim_e', minX: 46, maxX: 47, minY: CANAL_Y, maxY: WALL_H, minZ: -41, maxZ: 41, material: 'CONCRETE', theme: 'sanctum' },

  // Ground Decks framing the Sunken Canal Channel (z in [6, 15], x in [-18, 12] sits at y = -1.8m)
  { id: 'anu_deck_west_t', minX: -46, maxX: -18, minY: CANAL_Y, maxY: 0, minZ: -40, maxZ: 40, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_deck_north_mid', minX: -18, maxX: 46, minY: CANAL_Y, maxY: 0, minZ: -40, maxZ: 6, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_deck_south_b', minX: -18, maxX: 46, minY: CANAL_Y, maxY: 0, minZ: 15, maxZ: 40, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_deck_east_ct', minX: 12, maxX: 46, minY: CANAL_Y, maxY: 0, minZ: 6, maxZ: 15, material: 'CONCRETE', theme: 'sanctum' },
  // Mid Bridge spanning across the Canal at x in [-5, 1]
  { id: 'anu_mid_bridge', minX: -5, maxX: 1, minY: -0.35, maxY: 0, minZ: 6, maxZ: 15, material: 'CONCRETE', theme: 'sanctum' },
  // Canal Stairs: West T-Side down into Canal, and Canal East up into Connector / Palace
  ...buildStairs('anu_canal_w', 'x', -18, -12, 8, 13, 0.0, CANAL_Y, 6, 'sanctum'),
  ...buildStairs('anu_canal_e', 'x', 6, 12, 8, 13, CANAL_Y, 0.0, 6, 'sanctum'),

  // Elevated Bombsite A Sanctuary Terrace (z in [-38, -14], x in [8, 44], y = 1.2m)
  { id: 'anu_a_terrace', minX: 8, maxX: 46, minY: 0, maxY: A_PLAT_Y, minZ: -40, maxZ: -14, material: 'CONCRETE', theme: 'sanctum' },
  ...buildStairs('anu_a_main', 'x', 2, 8, -28, -20, 0.0, A_PLAT_Y, 5, 'sanctum'),
  ...buildStairs('anu_a_ct', 'z', -14, -9, 24, 32, A_PLAT_Y, 0.0, 5, 'sanctum'),

  // Mid Temple Dividers (leaving clear sightlines through Mid Doors, A Main, and B Main)
  { id: 'anu_mid_pillar_nw', minX: -16, maxX: -4, minY: 0, maxY: WALL_H, minZ: -16, maxZ: -8, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_palace_wall', minX: 4, maxX: 18, minY: 0, maxY: WALL_H, minZ: -12, maxZ: -5, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_b_gate_wall', minX: -14, maxX: 2, minY: 0, maxY: WALL_H, minZ: 16, maxZ: 21, material: 'CONCRETE', theme: 'sanctum' },

  // Bombsite A Obelisk, Fountain Plinth & Sandstone Cover Blocks
  { id: 'anu_a_obelisk', minX: 21, maxX: 24.2, minY: A_PLAT_Y, maxY: A_PLAT_Y + 4.8, minZ: -27.5, maxZ: -24.3, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_a_heaven_box', minX: 30, maxX: 33.5, minY: A_PLAT_Y, maxY: A_PLAT_Y + 1.65, minZ: -31, maxZ: -27.5, material: 'WOOD_THIN', theme: 'wood' },
  { id: 'anu_a_fountain_low', minX: 13, maxX: 16.5, minY: A_PLAT_Y, maxY: A_PLAT_Y + 1.15, minZ: -23, maxZ: -19.5, material: 'CONCRETE', theme: 'sanctum' },

  // Bombsite B Sanctuary Pillars & Sarcophagus Cover
  { id: 'anu_b_pillar_center', minX: 15, maxX: 18.2, minY: 0, maxY: 4.6, minZ: 25.5, maxZ: 28.7, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anu_b_default_crate', minX: 21.5, maxX: 24.5, minY: 0, maxY: 1.6, minZ: 28, maxZ: 31, material: 'WOOD_THIN', theme: 'wood' },
  { id: 'anu_b_backsite_wall', minX: 28, maxX: 31, minY: 0, maxY: 2.2, minZ: 23, maxZ: 32, material: 'CONCRETE', theme: 'sanctum' },
];

export const DE_ANUBIS_COLLIDERS: AABBCollider[] = DE_ANUBIS_BLOCKS.map((b) => ({
  minX: b.minX,
  maxX: b.maxX,
  minY: b.minY,
  maxY: b.maxY,
  minZ: b.minZ,
  maxZ: b.maxZ,
}));

export const DE_ANUBIS_LADDERS: LadderVolume[] = [];

export const DE_ANUBIS_BOMBSITES = {
  A: { center: { x: 22.5, y: A_PLAT_Y, z: -26.0 }, radius: 6.0 },
  B: { center: { x: 18.0, y: 0.0, z: 27.5 }, radius: 6.0 },
};

export const DE_ANUBIS_SPAWN_POINTS = {
  VANGUARD_CT: { x: 36.0, y: 0.0, z: 0.0 },
  OBSIDIAN_T: { x: -36.0, y: 0.0, z: 0.0 },
};

export const DE_ANUBIS_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: { minX: 28, maxX: 45, minZ: -10, maxZ: 10 },
  SYNDICATE_BUY_ZONE: { minX: -45, maxX: -27, minZ: -12, maxZ: 12 },
};

export const DE_ANUBIS_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'CT SPAWN', minX: 28, maxX: 46, minZ: -10, maxZ: 12 },
  { name: 'T SPAWN', minX: -46, maxX: -26, minZ: -14, maxZ: 14 },
  { name: 'CANAL', minX: -18, maxX: 12, minZ: 6, maxZ: 15, minY: -2.2 },
  { name: 'BRIDGE', minX: -6, maxX: 2, minZ: 5, maxZ: 16, minY: -0.4 },
  { name: 'MIDDLE', minX: -18, maxX: 14, minZ: -6, maxZ: 6 },
  { name: 'A MAIN', minX: -18, maxX: 8, minZ: -34, maxZ: -16 },
  { name: 'BOMBSITE A', minX: 8, maxX: 38, minZ: -38, maxZ: -14 },
  { name: 'PALACE', minX: 14, maxX: 28, minZ: -12, maxZ: 6 },
  { name: 'B MAIN', minX: -20, maxX: 4, minZ: 21, maxZ: 38 },
  { name: 'BOMBSITE B', minX: 6, maxX: 34, minZ: 18, maxZ: 38 },
];

export function getAnubisCalloutName(x: number, y: number, z: number): string {
  if (x >= -18 && x <= 12 && z >= 6 && z <= 15 && y < -0.5) {
    return 'CANAL';
  }
  for (const zDef of DE_ANUBIS_CALLOUT_ZONES) {
    if (zDef.name === 'CANAL') continue;
    if (
      x >= zDef.minX &&
      x <= zDef.maxX &&
      z >= zDef.minZ &&
      z <= zDef.maxZ &&
      (zDef.minY === undefined || y >= zDef.minY)
    ) {
      return zDef.name;
    }
  }
  return 'COURTYARD';
}

export const DE_ANUBIS_NAV_GRAPH: Record<string, NavNode> = {
  anu_t_spawn: { id: 'anu_t_spawn', pos: { x: -36, y: 0, z: 0 }, neighbors: ['anu_t_north', 'anu_t_mid', 'anu_t_south'], callout: 'T SPAWN', watchAngles: [Math.PI * 0.5] },
  anu_t_north: { id: 'anu_t_north', pos: { x: -24, y: 0, z: -24 }, neighbors: ['anu_t_spawn', 'anu_a_main'], callout: 'A MAIN', watchAngles: [Math.PI * 0.5] },
  anu_a_main: { id: 'anu_a_main', pos: { x: -2, y: 0, z: -24 }, neighbors: ['anu_t_north', 'anu_a_fountain'], callout: 'A MAIN', isChoke: true, watchAngles: [Math.PI * 0.5] },
  anu_a_fountain: { id: 'anu_a_fountain', pos: { x: 11, y: A_PLAT_Y, z: -25 }, neighbors: ['anu_a_main', 'anu_a_site'], callout: 'BOMBSITE A', watchAngles: [Math.PI * 0.5] },
  anu_a_site: { id: 'anu_a_site', pos: { x: 25, y: A_PLAT_Y, z: -22 }, neighbors: ['anu_a_fountain', 'anu_a_ct_stairs'], callout: 'BOMBSITE A', watchAngles: [-Math.PI * 0.5, 0] },
  anu_a_ct_stairs: { id: 'anu_a_ct_stairs', pos: { x: 28, y: 0, z: -6 }, neighbors: ['anu_a_site', 'anu_ct_spawn', 'anu_mid_doors'], callout: 'PALACE', isChoke: true, watchAngles: [Math.PI] },
  anu_t_mid: { id: 'anu_t_mid', pos: { x: -20, y: 0, z: 0 }, neighbors: ['anu_t_spawn', 'anu_mid_bridge', 'anu_canal_west'], callout: 'MIDDLE', watchAngles: [Math.PI * 0.5] },
  anu_mid_bridge: { id: 'anu_mid_bridge', pos: { x: -2, y: 0, z: 0 }, neighbors: ['anu_t_mid', 'anu_mid_doors'], callout: 'BRIDGE', isChoke: true, watchAngles: [Math.PI * 0.5] },
  anu_mid_doors: { id: 'anu_mid_doors', pos: { x: 20, y: 0, z: 0 }, neighbors: ['anu_mid_bridge', 'anu_a_ct_stairs', 'anu_ct_spawn', 'anu_b_ct'], callout: 'PALACE', isChoke: true, watchAngles: [-Math.PI * 0.5] },
  anu_canal_west: { id: 'anu_canal_west', pos: { x: -10, y: CANAL_Y, z: 10.5 }, neighbors: ['anu_t_mid', 'anu_canal_east'], callout: 'CANAL', watchAngles: [Math.PI * 0.5] },
  anu_canal_east: { id: 'anu_canal_east', pos: { x: 4, y: CANAL_Y, z: 10.5 }, neighbors: ['anu_canal_west', 'anu_connector'], callout: 'CANAL', watchAngles: [Math.PI * 0.5] },
  anu_connector: { id: 'anu_connector', pos: { x: 15, y: 0, z: 10.5 }, neighbors: ['anu_canal_east', 'anu_mid_doors', 'anu_b_site'], callout: 'BOMBSITE B', isChoke: true, watchAngles: [0, Math.PI] },
  anu_t_south: { id: 'anu_t_south', pos: { x: -24, y: 0, z: 28 }, neighbors: ['anu_t_spawn', 'anu_b_main'], callout: 'B MAIN', watchAngles: [Math.PI * 0.5] },
  anu_b_main: { id: 'anu_b_main', pos: { x: 2, y: 0, z: 28 }, neighbors: ['anu_t_south', 'anu_b_site'], callout: 'B MAIN', isChoke: true, watchAngles: [Math.PI * 0.5] },
  anu_b_site: { id: 'anu_b_site', pos: { x: 19, y: 0, z: 23 }, neighbors: ['anu_b_main', 'anu_connector', 'anu_b_ct'], callout: 'BOMBSITE B', watchAngles: [-Math.PI * 0.5] },
  anu_b_ct: { id: 'anu_b_ct', pos: { x: 32, y: 0, z: 18 }, neighbors: ['anu_b_site', 'anu_ct_spawn', 'anu_mid_doors'], callout: 'BOMBSITE B', watchAngles: [-Math.PI * 0.5] },
  anu_ct_spawn: { id: 'anu_ct_spawn', pos: { x: 36, y: 0, z: 0 }, neighbors: ['anu_a_ct_stairs', 'anu_mid_doors', 'anu_b_ct'], callout: 'CT SPAWN', watchAngles: [-Math.PI * 0.5] },
};

export const DE_ANUBIS_BOTS: TacticalBotConfig[] = [
  { id: 'anu-ct-1', name: 'Vanguard-Pharaoh', team: 'Vanguard', waypoints: [{ x: 36, y: 0, z: 0 }, { x: 25, y: A_PLAT_Y, z: -22 }, { x: 11, y: A_PLAT_Y, z: -25 }] },
  { id: 'anu-ct-2', name: 'Vanguard-Nile', team: 'Vanguard', waypoints: [{ x: 35, y: 0, z: -4 }, { x: 20, y: 0, z: 0 }, { x: -2, y: 0, z: 0 }] },
  { id: 'anu-ct-3', name: 'Vanguard-Luxor', team: 'Vanguard', waypoints: [{ x: 35, y: 0, z: 4 }, { x: 19, y: 0, z: 23 }, { x: 2, y: 0, z: 28 }] },
  { id: 'anu-ct-4', name: 'Vanguard-Karnak', team: 'Vanguard', waypoints: [{ x: 33, y: 0, z: 2 }, { x: 15, y: 0, z: 10.5 }, { x: 19, y: 0, z: 23 }] },
  { id: 'anu-ct-5', name: 'Vanguard-Horus', team: 'Vanguard', waypoints: [{ x: 37, y: 0, z: -2 }, { x: 28, y: 0, z: -6 }, { x: 25, y: A_PLAT_Y, z: -22 }] },
  { id: 'anu-t-1', name: 'Syndicate-Jackal', team: 'Syndicate', waypoints: [{ x: -36, y: 0, z: 0 }, { x: -2, y: 0, z: -24 }, { x: 25, y: A_PLAT_Y, z: -22 }] },
  { id: 'anu-t-2', name: 'Syndicate-Scarab', team: 'Syndicate', waypoints: [{ x: -35, y: 0, z: 4 }, { x: 2, y: 0, z: 28 }, { x: 19, y: 0, z: 23 }] },
  { id: 'anu-t-3', name: 'Syndicate-Mirage', team: 'Syndicate', waypoints: [{ x: -35, y: 0, z: -4 }, { x: -2, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }] },
  { id: 'anu-t-4', name: 'Syndicate-Sirocco', team: 'Syndicate', waypoints: [{ x: -37, y: 0, z: 2 }, { x: -10, y: CANAL_Y, z: 10.5 }, { x: 19, y: 0, z: 23 }] },
  { id: 'anu-t-5', name: 'Syndicate-Dune', team: 'Syndicate', waypoints: [{ x: -34, y: 0, z: -2 }, { x: 11, y: A_PLAT_Y, z: -25 }, { x: 25, y: A_PLAT_Y, z: -22 }] },
];
