import type { AABBCollider, LadderVolume, MapBounds } from '../physics/KinematicPlayerController.js';
import type { MapBlockCollider, CalloutZone, TacticalBotConfig } from './CsOfficeData.js';
import type { NavNode } from './TacticalNavGraph.js';

/**
 * DE_ANCIENT — Counter-Strike 2 Active Duty Mayan Jungle Sanctuary Arena
 * Elevation Tiers:
 *   - Courtyard / Mid / Donut / B Ramp / Cave : y = 0.0m
 *   - Bombsite A Temple Sanctuary & CT Lane   : y = 1.0m
 */
export const DE_ANCIENT_BOUNDS: MapBounds = {
  minX: -44,
  maxX: 44,
  minZ: -38,
  maxZ: 38,
};

const TEMPLE_Y = 1.0;
const WALL_H = 7.5;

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

export const DE_ANCIENT_BLOCKS: MapBlockCollider[] = [
  // Outer Mossy Limestone Temple Perimeter
  { id: 'anc_perim_n', minX: -44, maxX: 44, minY: 0, maxY: WALL_H, minZ: -39, maxZ: -38, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_perim_s', minX: -44, maxX: 44, minY: 0, maxY: WALL_H, minZ: 38, maxZ: 39, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_perim_w', minX: -45, maxX: -44, minY: 0, maxY: WALL_H, minZ: -39, maxZ: 39, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_perim_e', minX: 44, maxX: 45, minY: 0, maxY: WALL_H, minZ: -39, maxZ: 39, material: 'CONCRETE', theme: 'sanctum' },

  // Elevated Bombsite A Mayan Temple Platform (z in [-38, -14], x in [10, 44], y = 1.0m)
  { id: 'anc_a_temple_plat', minX: 10, maxX: 44, minY: 0, maxY: TEMPLE_Y, minZ: -38, maxZ: -14, material: 'CONCRETE', theme: 'sanctum' },
  ...buildStairs('anc_a_main', 'x', 4, 10, -28, -20, 0.0, TEMPLE_Y, 4, 'sanctum'),
  ...buildStairs('anc_donut_to_a', 'z', -14, -9, 14, 21, TEMPLE_Y, 0.0, 4, 'sanctum'),
  ...buildStairs('anc_ct_to_a', 'z', -14, -9, 30, 37, TEMPLE_Y, 0.0, 4, 'sanctum'),

  // Donut Central Rotunda & Mid Dividers
  { id: 'anc_donut_core', minX: 2, maxX: 8, minY: 0, maxY: WALL_H, minZ: -14, maxZ: -8, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_mid_west_ruin', minX: -18, maxX: -8, minY: 0, maxY: WALL_H, minZ: -14, maxZ: -7, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_cave_divider', minX: -14, maxX: 4, minY: 0, maxY: WALL_H, minZ: 8, maxZ: 15, material: 'CONCRETE', theme: 'sanctum' },

  // Bombsite A Stepped Pyramid Shrine & Triple Crate Cover
  { id: 'anc_a_bigbox', minX: 20, maxX: 23.8, minY: TEMPLE_Y, maxY: TEMPLE_Y + 2.4, minZ: -27.5, maxZ: -23.7, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_a_triple_crate', minX: 14.5, maxX: 17.5, minY: TEMPLE_Y, maxY: TEMPLE_Y + 1.65, minZ: -32, maxZ: -29, material: 'WOOD_THIN', theme: 'wood' },
  { id: 'anc_a_temple_wall', minX: 30, maxX: 33.5, minY: TEMPLE_Y, maxY: TEMPLE_Y + 3.6, minZ: -31, maxZ: -23, material: 'CONCRETE', theme: 'sanctum' },

  // Bombsite B Monolith Pillar, Cave Exit & Backsite Cover
  { id: 'anc_b_totem_pillar', minX: 17, maxX: 20.4, minY: 0, maxY: 4.8, minZ: 24.5, maxZ: 27.9, material: 'CONCRETE', theme: 'sanctum' },
  { id: 'anc_b_default_crate', minX: 23.5, maxX: 26.5, minY: 0, maxY: 1.6, minZ: 28, maxZ: 31, material: 'WOOD_THIN', theme: 'wood' },
  { id: 'anc_b_ramp_halfwall', minX: 4, maxX: 8, minY: 0, maxY: 1.35, minZ: 29, maxZ: 32, material: 'CONCRETE', theme: 'sanctum' },
];

export const DE_ANCIENT_COLLIDERS: AABBCollider[] = DE_ANCIENT_BLOCKS.map((b) => ({
  minX: b.minX,
  maxX: b.maxX,
  minY: b.minY,
  maxY: b.maxY,
  minZ: b.minZ,
  maxZ: b.maxZ,
}));

export const DE_ANCIENT_LADDERS: LadderVolume[] = [];

export const DE_ANCIENT_BOMBSITES = {
  A: { center: { x: 22.0, y: TEMPLE_Y, z: -25.5 }, radius: 6.0 },
  B: { center: { x: 19.0, y: 0.0, z: 26.5 }, radius: 6.0 },
};

export const DE_ANCIENT_SPAWN_POINTS = {
  VANGUARD_CT: { x: 35.0, y: 0.0, z: 0.0 },
  OBSIDIAN_T: { x: -35.0, y: 0.0, z: 0.0 },
};

export const DE_ANCIENT_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: { minX: 27, maxX: 43, minZ: -10, maxZ: 10 },
  SYNDICATE_BUY_ZONE: { minX: -43, maxX: -26, minZ: -12, maxZ: 12 },
};

export const DE_ANCIENT_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'CT SPAWN', minX: 27, maxX: 44, minZ: -10, maxZ: 12 },
  { name: 'T SPAWN', minX: -44, maxX: -25, minZ: -14, maxZ: 14 },
  { name: 'MIDDLE', minX: -20, maxX: 16, minZ: -6, maxZ: 7 },
  { name: 'DONUT', minX: 8, maxX: 22, minZ: -14, maxZ: -4 },
  { name: 'A MAIN', minX: -20, maxX: 10, minZ: -34, maxZ: -16 },
  { name: 'BOMBSITE A', minX: 10, maxX: 38, minZ: -38, maxZ: -14 },
  { name: 'CAVE', minX: 4, maxX: 18, minZ: 8, maxZ: 20 },
  { name: 'B RAMP', minX: -20, maxX: 8, minZ: 18, maxZ: 36 },
  { name: 'BOMBSITE B', minX: 8, maxX: 34, minZ: 18, maxZ: 38 },
];

export function getAncientCalloutName(x: number, y: number, z: number): string {
  for (const zDef of DE_ANCIENT_CALLOUT_ZONES) {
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
  return 'SANCTUARY';
}

export const DE_ANCIENT_NAV_GRAPH: Record<string, NavNode> = {
  anc_t_spawn: { id: 'anc_t_spawn', pos: { x: -35, y: 0, z: 0 }, neighbors: ['anc_t_north', 'anc_elbow', 'anc_t_south'], callout: 'T SPAWN', watchAngles: [Math.PI * 0.5] },
  anc_t_north: { id: 'anc_t_north', pos: { x: -24, y: 0, z: -24 }, neighbors: ['anc_t_spawn', 'anc_a_main'], callout: 'A MAIN', watchAngles: [Math.PI * 0.5] },
  anc_a_main: { id: 'anc_a_main', pos: { x: 0, y: 0, z: -24 }, neighbors: ['anc_t_north', 'anc_a_entry'], callout: 'A MAIN', isChoke: true, watchAngles: [Math.PI * 0.5] },
  anc_a_entry: { id: 'anc_a_entry', pos: { x: 13, y: TEMPLE_Y, z: -24 }, neighbors: ['anc_a_main', 'anc_a_site'], callout: 'BOMBSITE A', watchAngles: [Math.PI * 0.5] },
  anc_a_site: { id: 'anc_a_site', pos: { x: 25, y: TEMPLE_Y, z: -20 }, neighbors: ['anc_a_entry', 'anc_donut', 'anc_a_ct'], callout: 'BOMBSITE A', watchAngles: [-Math.PI * 0.5, 0] },
  anc_a_ct: { id: 'anc_a_ct', pos: { x: 34, y: 0, z: -6 }, neighbors: ['anc_a_site', 'anc_ct_spawn'], callout: 'CT SPAWN', watchAngles: [Math.PI] },
  anc_elbow: { id: 'anc_elbow', pos: { x: -20, y: 0, z: 0 }, neighbors: ['anc_t_spawn', 'anc_mid'], callout: 'MIDDLE', watchAngles: [Math.PI * 0.5] },
  anc_mid: { id: 'anc_mid', pos: { x: 0, y: 0, z: 0 }, neighbors: ['anc_elbow', 'anc_donut', 'anc_red_room', 'anc_cave'], callout: 'MIDDLE', isChoke: true, watchAngles: [Math.PI * 0.5] },
  anc_donut: { id: 'anc_donut', pos: { x: 16, y: 0, z: -7 }, neighbors: ['anc_mid', 'anc_a_site', 'anc_red_room'], callout: 'DONUT', isChoke: true, watchAngles: [-Math.PI * 0.5, Math.PI] },
  anc_red_room: { id: 'anc_red_room', pos: { x: 20, y: 0, z: 0 }, neighbors: ['anc_mid', 'anc_donut', 'anc_ct_spawn', 'anc_cave'], callout: 'MIDDLE', isChoke: true, watchAngles: [-Math.PI * 0.5] },
  anc_cave: { id: 'anc_cave', pos: { x: 12, y: 0, z: 14 }, neighbors: ['anc_mid', 'anc_red_room', 'anc_b_site'], callout: 'CAVE', isChoke: true, watchAngles: [0, Math.PI] },
  anc_t_south: { id: 'anc_t_south', pos: { x: -24, y: 0, z: 24 }, neighbors: ['anc_t_spawn', 'anc_b_ramp'], callout: 'B RAMP', watchAngles: [Math.PI * 0.5] },
  anc_b_ramp: { id: 'anc_b_ramp', pos: { x: 0, y: 0, z: 24 }, neighbors: ['anc_t_south', 'anc_b_site'], callout: 'B RAMP', isChoke: true, watchAngles: [Math.PI * 0.5] },
  anc_b_site: { id: 'anc_b_site', pos: { x: 21, y: 0, z: 22 }, neighbors: ['anc_b_ramp', 'anc_cave', 'anc_b_ct'], callout: 'BOMBSITE B', watchAngles: [-Math.PI * 0.5] },
  anc_b_ct: { id: 'anc_b_ct', pos: { x: 33, y: 0, z: 16 }, neighbors: ['anc_b_site', 'anc_ct_spawn'], callout: 'BOMBSITE B', watchAngles: [-Math.PI * 0.5] },
  anc_ct_spawn: { id: 'anc_ct_spawn', pos: { x: 35, y: 0, z: 0 }, neighbors: ['anc_a_ct', 'anc_red_room', 'anc_b_ct'], callout: 'CT SPAWN', watchAngles: [-Math.PI * 0.5] },
};

export const DE_ANCIENT_BOTS: TacticalBotConfig[] = [
  { id: 'anc-ct-1', name: 'Vanguard-Jaguar', team: 'Vanguard', waypoints: [{ x: 35, y: 0, z: 0 }, { x: 25, y: TEMPLE_Y, z: -20 }, { x: 13, y: TEMPLE_Y, z: -24 }] },
  { id: 'anc-ct-2', name: 'Vanguard-Obsidian', team: 'Vanguard', waypoints: [{ x: 34, y: 0, z: -4 }, { x: 16, y: 0, z: -7 }, { x: 0, y: 0, z: 0 }] },
  { id: 'anc-ct-3', name: 'Vanguard-Mayan', team: 'Vanguard', waypoints: [{ x: 34, y: 0, z: 4 }, { x: 21, y: 0, z: 22 }, { x: 0, y: 0, z: 24 }] },
  { id: 'anc-ct-4', name: 'Vanguard-Jade', team: 'Vanguard', waypoints: [{ x: 32, y: 0, z: 2 }, { x: 12, y: 0, z: 14 }, { x: 21, y: 0, z: 22 }] },
  { id: 'anc-ct-5', name: 'Vanguard-Tikal', team: 'Vanguard', waypoints: [{ x: 36, y: 0, z: -2 }, { x: 20, y: 0, z: 0 }, { x: 25, y: TEMPLE_Y, z: -20 }] },
  { id: 'anc-t-1', name: 'Syndicate-Kukulkan', team: 'Syndicate', waypoints: [{ x: -35, y: 0, z: 0 }, { x: 0, y: 0, z: -24 }, { x: 25, y: TEMPLE_Y, z: -20 }] },
  { id: 'anc-t-2', name: 'Syndicate-Cobra', team: 'Syndicate', waypoints: [{ x: -34, y: 0, z: 4 }, { x: 0, y: 0, z: 24 }, { x: 21, y: 0, z: 22 }] },
  { id: 'anc-t-3', name: 'Syndicate-Canopy', team: 'Syndicate', waypoints: [{ x: -34, y: 0, z: -4 }, { x: 0, y: 0, z: 0 }, { x: 16, y: 0, z: -7 }] },
  { id: 'anc-t-4', name: 'Syndicate-Serpent', team: 'Syndicate', waypoints: [{ x: -36, y: 0, z: 2 }, { x: 12, y: 0, z: 14 }, { x: 21, y: 0, z: 22 }] },
  { id: 'anc-t-5', name: 'Syndicate-Aztec', team: 'Syndicate', waypoints: [{ x: -33, y: 0, z: -2 }, { x: 13, y: TEMPLE_Y, z: -24 }, { x: 25, y: TEMPLE_Y, z: -20 }] },
];
