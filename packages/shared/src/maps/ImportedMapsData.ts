import type { AABBCollider, MapBounds } from '../physics/KinematicPlayerController.js';
import type { CalloutZone, MapBlockCollider, TacticalBotConfig } from './CsOfficeData.js';
import type { NavNode } from './TacticalNavGraph.js';

function makeNavGraph(
  prefix: string,
  ct: { x: number; y: number; z: number },
  mid: { x: number; y: number; z: number },
  t: { x: number; y: number; z: number }
): Record<string, NavNode> {
  const ctMid = { x: (ct.x + mid.x) * 0.5, y: (ct.y + mid.y) * 0.5, z: (ct.z + mid.z) * 0.5 };
  const tMid = { x: (t.x + mid.x) * 0.5, y: (t.y + mid.y) * 0.5, z: (t.z + mid.z) * 0.5 };
  return {
    [`${prefix}_ct`]: { id: `${prefix}_ct`, pos: ct, callout: 'CT SPAWN', neighbors: [`${prefix}_ct_mid`] },
    [`${prefix}_ct_mid`]: { id: `${prefix}_ct_mid`, pos: ctMid, callout: 'CT LANE', neighbors: [`${prefix}_ct`, `${prefix}_mid`] },
    [`${prefix}_mid`]: { id: `${prefix}_mid`, pos: mid, callout: 'MID SECTOR', neighbors: [`${prefix}_ct_mid`, `${prefix}_t_mid`] },
    [`${prefix}_t_mid`]: { id: `${prefix}_t_mid`, pos: tMid, callout: 'T LANE', neighbors: [`${prefix}_mid`, `${prefix}_t`] },
    [`${prefix}_t`]: { id: `${prefix}_t`, pos: t, callout: 'T SPAWN', neighbors: [`${prefix}_t_mid`] },
  };
}

function makeBots(
  prefix: string,
  ct: { x: number; y: number; z: number },
  mid: { x: number; y: number; z: number },
  t: { x: number; y: number; z: number }
): TacticalBotConfig[] {
  const ctNames = ['GIGN-Steel', 'SAS-Falcon', 'FBI-Ash', 'ST6-Riptide'];
  const tNames = ['Phoenix-Zed', 'Leet-Tariq', 'Balkan-Drago', 'Sabre-Kovacs', 'Rezan-Volk'];
  const ctOffsets: Array<[number, number]> = [[-2.8, 0], [2.8, 0], [0, 2.8], [-2.8, 2.8]];
  const tOffsets: Array<[number, number]> = [[-2.8, 0], [2.8, 0], [0, -2.8], [-2.8, -2.8], [2.8, -2.8]];
  const bots: TacticalBotConfig[] = [];
  ctNames.forEach((name, i) => {
    const [ox, oz] = ctOffsets[i];
    bots.push({
      id: `${prefix}_ct_${i}`,
      name,
      team: 'Vanguard',
      waypoints: [{ x: ct.x + ox, y: ct.y, z: ct.z + oz }, { ...mid }, { ...t }],
    });
  });
  tNames.forEach((name, i) => {
    const [ox, oz] = tOffsets[i];
    bots.push({
      id: `${prefix}_t_${i}`,
      name,
      team: 'Syndicate',
      waypoints: [{ x: t.x + ox, y: t.y, z: t.z + oz }, { ...mid }, { ...ct }],
    });
  });
  return bots;
}

function makeSpawnSafetySlabs(
  prefix: string,
  ct: { x: number; y: number; z: number },
  t: { x: number; y: number; z: number },
  floorY: number
): MapBlockCollider[] {
  return [
    {
      id: `${prefix}_ct_init_floor`,
      minX: ct.x - 16,
      maxX: ct.x + 16,
      minY: ct.y - 0.5,
      maxY: ct.y - 0.04,
      minZ: ct.z - 16,
      maxZ: ct.z + 16,
      material: 'CONCRETE',
    },
    {
      id: `${prefix}_t_init_floor`,
      minX: t.x - 16,
      maxX: t.x + 16,
      minY: t.y - 0.5,
      maxY: t.y - 0.04,
      minZ: t.z - 16,
      maxZ: t.z + 16,
      material: 'CONCRETE',
    },
    {
      id: `${prefix}_global_safety_floor`,
      minX: -120,
      maxX: 120,
      minY: floorY - 0.5,
      maxY: floorY,
      minZ: -120,
      maxZ: 120,
      material: 'CONCRETE',
    },
  ];
}

// ---------------------------------------------------------------------------
// CS_ASSAULT (cs_assault_with_real_light.glb)
// World bounds: X [-35.4..35.4], Y [-8.14..6.97], Z [-38.3..38.3]
// Main courtyard & warehouse ground floor at Y = -6.97
// ---------------------------------------------------------------------------
export const CS_ASSAULT_BOUNDS: MapBounds = {
  minX: -36,
  maxX: 36,
  minZ: -39,
  maxZ: 39,
  floorY: null,
};

export const CS_ASSAULT_SPAWN_POINTS = {
  VANGUARD_CT: { x: -28.0, y: -6.92, z: -16.0 },
  OBSIDIAN_T: { x: -18.0, y: -6.92, z: 24.0 },
};

export const CS_ASSAULT_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: { minX: -35, maxX: -12, minZ: -36, maxZ: -10 },
  SYNDICATE_BUY_ZONE: { minX: -28, maxX: 0, minZ: 14, maxZ: 38 },
};

export const CS_ASSAULT_BOMBSITES = {
  A: { center: { x: -17.0, y: -6.92, z: -5.0 }, radius: 5.0 },
  B: { center: { x: -18.0, y: -6.92, z: 20.0 }, radius: 5.0 },
};

export const CS_ASSAULT_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'CT COURTYARD', minX: -36, maxX: 36, minZ: -39, maxZ: -12 },
  { name: 'WAREHOUSE MAIN', minX: -36, maxX: 36, minZ: -12, maxZ: 20 },
  { name: 'T HOSTAGE ROOM', minX: -36, maxX: 36, minZ: 20, maxZ: 39 },
];

export function getAssaultCalloutName(x: number, z: number): string {
  for (const zone of CS_ASSAULT_CALLOUT_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) return zone.name;
  }
  return 'ASSAULT SECTOR';
}

export const CS_ASSAULT_BLOCKS: MapBlockCollider[] = makeSpawnSafetySlabs(
  'assault',
  CS_ASSAULT_SPAWN_POINTS.VANGUARD_CT,
  CS_ASSAULT_SPAWN_POINTS.OBSIDIAN_T,
  -6.97
);
export const CS_ASSAULT_COLLIDERS: AABBCollider[] = CS_ASSAULT_BLOCKS;
export const CS_ASSAULT_NAV_GRAPH = makeNavGraph(
  'assault',
  CS_ASSAULT_SPAWN_POINTS.VANGUARD_CT,
  { x: -17.0, y: -6.92, z: -5.0 },
  CS_ASSAULT_SPAWN_POINTS.OBSIDIAN_T
);
export const CS_ASSAULT_BOTS = makeBots(
  'cs_assault',
  CS_ASSAULT_SPAWN_POINTS.VANGUARD_CT,
  { x: -17.0, y: -6.92, z: -5.0 },
  CS_ASSAULT_SPAWN_POINTS.OBSIDIAN_T
);

// ---------------------------------------------------------------------------
// CS_ITALY (cs_italy_with_real_light.glb)
// World bounds: X [-38.4..27.0], Y [26.68..44.08], Z [-26.2..92.7]
// Walkable streets & market at Y = 28.6..32.5
// ---------------------------------------------------------------------------
export const CS_ITALY_BOUNDS: MapBounds = {
  minX: -39,
  maxX: 28,
  minZ: -27,
  maxZ: 93,
  floorY: null,
};

export const CS_ITALY_SPAWN_POINTS = {
  VANGUARD_CT: { x: -14.0, y: 32.30, z: -12.0 },
  OBSIDIAN_T: { x: -14.0, y: 31.56, z: 86.0 },
};

export const CS_ITALY_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: { minX: -24, maxX: 12, minZ: -26, maxZ: -2 },
  SYNDICATE_BUY_ZONE: { minX: -28, maxX: 8, minZ: 72, maxZ: 92 },
};

export const CS_ITALY_BOMBSITES = {
  A: { center: { x: -22.0, y: 32.48, z: 24.0 }, radius: 5.0 },
  B: { center: { x: -30.0, y: 28.70, z: 24.0 }, radius: 5.0 },
};

export const CS_ITALY_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'CT BRIDGE', minX: -39, maxX: 28, minZ: -27, maxZ: 5 },
  { name: 'MARKET SQUARE', minX: -39, maxX: 28, minZ: 5, maxZ: 55 },
  { name: 'T APARTMENTS', minX: -39, maxX: 28, minZ: 55, maxZ: 93 },
];

export function getItalyCalloutName(x: number, z: number): string {
  for (const zone of CS_ITALY_CALLOUT_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) return zone.name;
  }
  return 'ITALY SECTOR';
}

export const CS_ITALY_BLOCKS: MapBlockCollider[] = makeSpawnSafetySlabs(
  'italy',
  CS_ITALY_SPAWN_POINTS.VANGUARD_CT,
  CS_ITALY_SPAWN_POINTS.OBSIDIAN_T,
  28.6
);
export const CS_ITALY_COLLIDERS: AABBCollider[] = CS_ITALY_BLOCKS;
export const CS_ITALY_NAV_GRAPH = makeNavGraph(
  'italy',
  CS_ITALY_SPAWN_POINTS.VANGUARD_CT,
  { x: -22.0, y: 32.48, z: 24.0 },
  CS_ITALY_SPAWN_POINTS.OBSIDIAN_T
);
export const CS_ITALY_BOTS = makeBots(
  'cs_italy',
  CS_ITALY_SPAWN_POINTS.VANGUARD_CT,
  { x: -22.0, y: 32.48, z: 24.0 },
  CS_ITALY_SPAWN_POINTS.OBSIDIAN_T
);

// ---------------------------------------------------------------------------
// CS_OFFICE (cs_office_with_real_light.glb)
// World bounds: X [-66.6..63.8], Y [-24.14..-5.04], Z [-58.0..44.6]
// Courtyard ground at Y = -14.8, interior office at Y = -10.33
// ---------------------------------------------------------------------------
export const CS_OFFICE_GLB_BOUNDS: MapBounds = {
  minX: -67,
  maxX: 64,
  minZ: -58,
  maxZ: 45,
  floorY: null,
};

export const CS_OFFICE_GLB_SPAWN_POINTS = {
  VANGUARD_CT: { x: -32.0, y: -14.75, z: -36.0 },
  OBSIDIAN_T: { x: 30.0, y: -14.75, z: 22.0 },
};

export const CS_OFFICE_GLB_SPAWN_ZONES = {
  VANGUARD_BUY_ZONE: { minX: -46, maxX: -12, minZ: -56, maxZ: -24 },
  SYNDICATE_BUY_ZONE: { minX: 14, maxX: 44, minZ: 12, maxZ: 42 },
};

export const CS_OFFICE_GLB_BOMBSITES = {
  A: { center: { x: 1.0, y: -10.28, z: -16.0 }, radius: 5.0 },
  B: { center: { x: 1.0, y: -10.28, z: -2.0 }, radius: 5.0 },
};

export const CS_OFFICE_GLB_CALLOUT_ZONES: CalloutZone[] = [
  { name: 'SNOWY COURTYARD', minX: -67, maxX: 64, minZ: -58, maxZ: -25 },
  { name: 'MAIN OFFICE', minX: -67, maxX: 64, minZ: -25, maxZ: 15 },
  { name: 'GARAGE & PROJECTOR', minX: -67, maxX: 64, minZ: 15, maxZ: 45 },
];

export function getOfficeGlbCalloutName(x: number, z: number): string {
  for (const zone of CS_OFFICE_GLB_CALLOUT_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) return zone.name;
  }
  return 'OFFICE SECTOR';
}

export const CS_OFFICE_GLB_BLOCKS: MapBlockCollider[] = makeSpawnSafetySlabs(
  'office_glb',
  CS_OFFICE_GLB_SPAWN_POINTS.VANGUARD_CT,
  CS_OFFICE_GLB_SPAWN_POINTS.OBSIDIAN_T,
  -14.8
);
export const CS_OFFICE_GLB_COLLIDERS: AABBCollider[] = CS_OFFICE_GLB_BLOCKS;
export const CS_OFFICE_GLB_NAV_GRAPH = makeNavGraph(
  'office_glb',
  CS_OFFICE_GLB_SPAWN_POINTS.VANGUARD_CT,
  { x: 1.0, y: -10.28, z: -16.0 },
  CS_OFFICE_GLB_SPAWN_POINTS.OBSIDIAN_T
);
export const CS_OFFICE_GLB_BOTS = makeBots(
  'cs_office',
  CS_OFFICE_GLB_SPAWN_POINTS.VANGUARD_CT,
  { x: 1.0, y: -10.28, z: -16.0 },
  CS_OFFICE_GLB_SPAWN_POINTS.OBSIDIAN_T
);
