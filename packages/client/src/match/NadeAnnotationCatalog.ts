import * as THREE from 'three';
import csgoGrenadesRaw from '../../../../third_party/csgo-grenades/csgo_grenades.json';

/**
 * Upstream lineup dataset sourced from `third_party/csgo-grenades/csgo_grenades.json`
 * (sapphyrus/csgo-grenades, MIT License — see `third_party/csgo-grenades/LICENSE`).
 */
export interface NadeLineupAnnotation {
  id: string;
  mapId: string;
  title: string;
  utilityType: 'smoke-grenade' | 'flashbang' | 'molotov' | 'he-grenade';
  throwMode: 'long' | 'medium' | 'jumpthrow';
  standPos: { x: number; y: number; z: number };
  aimYaw: number;
  aimPitch: number;
  landingPos: { x: number; y: number; z: number };
}

export type NadeAccuracyGrade = 'EXACT' | 'CLOSE' | 'MISS';

export const PRO_NADE_LINEUPS: readonly NadeLineupAnnotation[] = [
  {
    id: 'dust2_t_xbox_smoke',
    mapId: 'de_dust2',
    title: 'Xbox Smoke (T-Spawn)',
    utilityType: 'smoke-grenade',
    throwMode: 'jumpthrow',
    standPos: { x: -4.2, y: 0.0, z: 30.5 },
    aimYaw: 0.08,
    aimPitch: 0.44,
    landingPos: { x: -3.5, y: 0.2, z: -2.0 },
  },
  {
    id: 'dust2_long_cross_smoke',
    mapId: 'de_dust2',
    title: 'Long Cross Smoke (Long Corner)',
    utilityType: 'smoke-grenade',
    throwMode: 'long',
    standPos: { x: 18.0, y: 0.0, z: 4.5 },
    aimYaw: 0.24,
    aimPitch: 0.36,
    landingPos: { x: 12.2, y: 0.2, z: -18.5 },
  },
  {
    id: 'dust2_b_doors_smoke',
    mapId: 'de_dust2',
    title: 'B Doors Smoke (Upper Tunnels)',
    utilityType: 'smoke-grenade',
    throwMode: 'long',
    standPos: { x: -16.5, y: 0.0, z: -2.0 },
    aimYaw: -0.18,
    aimPitch: 0.38,
    landingPos: { x: -13.0, y: 0.2, z: -19.5 },
  },
  {
    id: 'mirage_window_smoke',
    mapId: 'de_mirage',
    title: 'Mid Window Smoke (T-Spawn Bin)',
    utilityType: 'smoke-grenade',
    throwMode: 'jumpthrow',
    standPos: { x: 12.0, y: 0.0, z: 24.0 },
    aimYaw: 0.35,
    aimPitch: 0.47,
    landingPos: { x: -4.0, y: 2.1, z: -6.0 },
  },
  {
    id: 'anubis_mid_smoke',
    mapId: 'de_anubis',
    title: 'Mid Bridge Doors Smoke',
    utilityType: 'smoke-grenade',
    throwMode: 'long',
    standPos: { x: 0.0, y: 0.0, z: 22.0 },
    aimYaw: 0.02,
    aimPitch: 0.39,
    landingPos: { x: 0.0, y: 0.5, z: -3.5 },
  },
  {
    id: 'ancient_donut_smoke',
    mapId: 'de_ancient',
    title: 'Mid Donut Smoke',
    utilityType: 'smoke-grenade',
    throwMode: 'long',
    standPos: { x: 2.5, y: 0.0, z: 20.0 },
    aimYaw: -0.12,
    aimPitch: 0.41,
    landingPos: { x: 6.5, y: 0.4, z: -4.0 },
  },
];

interface RawCsgoGrenadeEntry {
  id: string;
  map: string;
  name: string;
  description?: string;
  grenade: string;
  throwType: string;
  x: string;
  y: string;
  z: string;
  pitch: string;
  yaw: string;
}

const SOURCE_INCHES_TO_METERS = 0.0254;

function mapUpstreamUtilityType(grenade: string): NadeLineupAnnotation['utilityType'] {
  switch (grenade) {
    case 'weapon_flashbang':
      return 'flashbang';
    case 'weapon_molotov':
    case 'weapon_incgrenade':
      return 'molotov';
    case 'weapon_hegrenade':
      return 'he-grenade';
    case 'weapon_smokegrenade':
    default:
      return 'smoke-grenade';
  }
}

function mapUpstreamThrowMode(throwType: string): NadeLineupAnnotation['throwMode'] {
  switch (throwType.toUpperCase()) {
    case 'RUN':
      return 'long';
    case 'JUMP':
      return 'jumpthrow';
    case 'NORMAL':
    default:
      return 'medium';
  }
}

export function convertSourceGrenadeEntry(entry: RawCsgoGrenadeEntry): NadeLineupAnnotation {
  const sx = Number(entry.x) || 0;
  const sy = Number(entry.y) || 0;
  const sz = Number(entry.z) || 0;
  const pitchDeg = Number(entry.pitch) || 0;
  const yawDeg = Number(entry.yaw) || 0;

  // Source (x, y, z) inches -> GARAM (x*0.0254, z*0.0254, -y*0.0254) meters
  const standPos = {
    x: Number((sx * SOURCE_INCHES_TO_METERS).toFixed(3)),
    y: Number((sz * SOURCE_INCHES_TO_METERS).toFixed(3)),
    z: Number((-sy * SOURCE_INCHES_TO_METERS).toFixed(3)),
  };

  const aimPitch = Number(((-pitchDeg * Math.PI) / 180).toFixed(4));
  const aimYaw = Number((((yawDeg - 90) * Math.PI) / 180).toFixed(4));
  const throwMode = mapUpstreamThrowMode(entry.throwType);
  const approxDist = throwMode === 'medium' ? 16 : 24;
  const dirX = -Math.sin(aimYaw) * Math.cos(aimPitch);
  const dirZ = -Math.cos(aimYaw) * Math.cos(aimPitch);

  return {
    id: `csgo_grenades_${entry.id}_${entry.map}`,
    mapId: entry.map,
    title: entry.name,
    utilityType: mapUpstreamUtilityType(entry.grenade),
    throwMode,
    standPos,
    aimYaw,
    aimPitch,
    landingPos: {
      x: Number((standPos.x + dirX * approxDist).toFixed(3)),
      y: Number(Math.max(0.2, standPos.y).toFixed(3)),
      z: Number((standPos.z + dirZ * approxDist).toFixed(3)),
    },
  };
}

export const UPSTREAM_CSGO_GRENADES: readonly NadeLineupAnnotation[] = (
  (csgoGrenadesRaw as { csgo_grenades: RawCsgoGrenadeEntry[] }).csgo_grenades ?? []
).map(convertSourceGrenadeEntry);

export function getLineupsForMap(mapId: string): NadeLineupAnnotation[] {
  return [
    ...PRO_NADE_LINEUPS.filter((l) => l.mapId === mapId),
    ...UPSTREAM_CSGO_GRENADES.filter((l) => l.mapId === mapId),
  ];
}

export function gradeNadeLandingAccuracy(
  actualLanding: { x: number; y: number; z: number },
  targetLanding: { x: number; y: number; z: number }
): { grade: NadeAccuracyGrade; errorMeters: number } {
  const err = Math.hypot(
    actualLanding.x - targetLanding.x,
    actualLanding.y - targetLanding.y,
    actualLanding.z - targetLanding.z
  );
  const rounded = Number(err.toFixed(2));
  if (err <= 1.25) return { grade: 'EXACT', errorMeters: rounded };
  if (err <= 3.0) return { grade: 'CLOSE', errorMeters: rounded };
  return { grade: 'MISS', errorMeters: rounded };
}

export class NadeAnnotationRenderer {
  private group = new THREE.Group();
  private ringGeo = new THREE.RingGeometry(0.45, 0.58, 28);
  private reticleGeo = new THREE.RingGeometry(0.18, 0.24, 20);
  private ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  private reticleMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });

  constructor(private worldScene: THREE.Scene) {
    this.group.name = 'cs2_nade_annotations';
    this.group.visible = false;
    this.group.userData.ignoreBulletRaycast = true;
    this.worldScene.add(this.group);
  }

  public setMap(mapId: string, visible: boolean): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.group.visible = visible;
    if (!visible) return;

    const lineups = getLineupsForMap(mapId);
    for (const lineup of lineups) {
      const stand = new THREE.Mesh(this.ringGeo, this.ringMat);
      stand.rotation.x = -Math.PI / 2;
      stand.position.set(lineup.standPos.x, lineup.standPos.y + 0.05, lineup.standPos.z);
      stand.userData.lineupId = lineup.id;
      this.group.add(stand);

      const dirX = -Math.sin(lineup.aimYaw) * Math.cos(lineup.aimPitch);
      const dirY = Math.sin(lineup.aimPitch);
      const dirZ = -Math.cos(lineup.aimYaw) * Math.cos(lineup.aimPitch);
      const reticle = new THREE.Mesh(this.reticleGeo, this.reticleMat);
      reticle.position.set(
        lineup.standPos.x + dirX * 4.5,
        lineup.standPos.y + 1.65 + dirY * 4.5,
        lineup.standPos.z + dirZ * 4.5
      );
      reticle.lookAt(lineup.standPos.x, lineup.standPos.y + 1.65, lineup.standPos.z);
      this.group.add(reticle);
    }
  }

  public dispose(): void {
    this.worldScene.remove(this.group);
    this.ringGeo.dispose();
    this.reticleGeo.dispose();
    this.ringMat.dispose();
    this.reticleMat.dispose();
  }
}
