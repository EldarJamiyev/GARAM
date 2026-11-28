import type { SurfaceMaterialType } from './ProceduralAudio.js';

export interface WeaponAudioSet {
  shots: readonly string[];
  unsilencedShots?: readonly string[];
  distantShots?: readonly string[];
  draw: readonly string[];
  clipOut?: readonly string[];
  clipIn?: readonly string[];
  boltRack?: readonly string[];
  zoomIn?: readonly string[];
  zoomOut?: readonly string[];
  silencerOn?: readonly string[];
  silencerOff?: readonly string[];
  volume: number;
  unsilencedVolume?: number;
  distantVolume?: number;
  isShotgun?: boolean;
  isPistol?: boolean;
}

export const WEAPON_AUDIO_CATALOG: Record<string, WeaponAudioSet> = {
  'garam-47': {
    shots: [
      '/audio/weapons/ak47/ak47_01.wav',
      '/audio/weapons/ak47/ak47_02.wav',
      '/audio/weapons/ak47/ak47_03.wav',
      '/audio/weapons/ak47/ak47_04.wav',
    ],
    distantShots: ['/audio/weapons/ak47/ak47_distant.wav'],
    draw: ['/audio/weapons/ak47/ak47_draw.wav'],
    clipOut: ['/audio/weapons/ak47/ak47_clipout.wav'],
    clipIn: ['/audio/weapons/ak47/ak47_clipin.wav'],
    boltRack: ['/audio/weapons/ak47/ak47_boltpull.wav'],
    volume: 0.78,
    distantVolume: 0.65,
  },
  'vanguard-m4': {
    shots: [
      '/audio/weapons/m4a1/m4a1_01.wav',
      '/audio/weapons/m4a1/m4a1_02.wav',
      '/audio/weapons/m4a1/m4a1_03.wav',
      '/audio/weapons/m4a1/m4a1_04.wav',
    ],
    unsilencedShots: [
      '/audio/weapons/m4a1/m4a1_us_01.wav',
      '/audio/weapons/m4a1/m4a1_us_02.wav',
      '/audio/weapons/m4a1/m4a1_us_03.wav',
      '/audio/weapons/m4a1/m4a1_us_04.wav',
    ],
    distantShots: [
      '/audio/weapons/m4a1/m4a1_distant_01.wav',
      '/audio/weapons/m4a1/m4a1_us_distant.wav',
    ],
    draw: ['/audio/weapons/m4a1/m4a1_draw.wav'],
    clipOut: ['/audio/weapons/m4a1/m4a1_clipout.wav'],
    clipIn: ['/audio/weapons/m4a1/m4a1_clipin.wav'],
    boltRack: ['/audio/weapons/m4a1/m4a1_silencer_boltback.wav', '/audio/weapons/m4a1/m4a1_boltforward.wav'],
    silencerOn: ['/audio/weapons/m4a1/m4a1_silencer_on.wav'],
    silencerOff: ['/audio/weapons/m4a1/m4a1_silencer_off.wav'],
    volume: 0.68,
    unsilencedVolume: 0.78,
    distantVolume: 0.56,
  },
  m4a4: {
    shots: [
      '/audio/weapons/m4a1/m4a1_us_01.wav',
      '/audio/weapons/m4a1/m4a1_us_02.wav',
      '/audio/weapons/m4a1/m4a1_us_03.wav',
      '/audio/weapons/m4a1/m4a1_us_04.wav',
    ],
    distantShots: [
      '/audio/weapons/m4a1/m4a1_us_distant.wav',
      '/audio/weapons/m4a1/m4a1_us_distant_02.wav',
      '/audio/weapons/m4a1/m4a1_us_distant_03.wav',
    ],
    draw: ['/audio/weapons/m4a1/m4a1_draw.wav'],
    clipOut: ['/audio/weapons/m4a1/m4a1_clipout.wav'],
    clipIn: ['/audio/weapons/m4a1/m4a1_clipin.wav'],
    boltRack: ['/audio/weapons/m4a1/m4a1_boltback.wav', '/audio/weapons/m4a1/m4a1_boltforward.wav'],
    volume: 0.78,
    distantVolume: 0.65,
  },
  'clarion-famas': {
    shots: [
      '/audio/weapons/famas/famas_01.wav',
      '/audio/weapons/famas/famas_02.wav',
      '/audio/weapons/famas/famas_03.wav',
    ],
    distantShots: ['/audio/weapons/famas/famas_distant_01.wav'],
    draw: ['/audio/weapons/famas/famas_draw.wav'],
    clipOut: ['/audio/weapons/famas/famas_clipout.wav'],
    clipIn: ['/audio/weapons/famas/famas_clipin.wav'],
    boltRack: ['/audio/weapons/famas/famas_boltback.wav', '/audio/weapons/famas/famas_boltforward.wav'],
    volume: 0.76,
    distantVolume: 0.62,
  },
  'defender-galil': {
    shots: [
      '/audio/weapons/galilar/galil_01.wav',
      '/audio/weapons/galilar/galil_02.wav',
      '/audio/weapons/galilar/galil_03.wav',
      '/audio/weapons/galilar/galil_04.wav',
    ],
    distantShots: ['/audio/weapons/galilar/galil_distant.wav'],
    draw: ['/audio/weapons/galilar/galil_draw.wav'],
    clipOut: ['/audio/weapons/galilar/galil_clipout.wav'],
    clipIn: ['/audio/weapons/galilar/galil_clipin.wav'],
    boltRack: ['/audio/weapons/galilar/galil_boltback.wav', '/audio/weapons/galilar/galil_boltforward.wav'],
    volume: 0.76,
    distantVolume: 0.62,
  },
  'sovereign-awp': {
    shots: ['/audio/weapons/awp/awp_01.wav', '/audio/weapons/awp/awp_02.wav'],
    distantShots: ['/audio/weapons/awp/awp_distant.wav'],
    draw: ['/audio/weapons/awp/awp_draw.wav'],
    clipOut: ['/audio/weapons/awp/awp_clipout.wav'],
    clipIn: ['/audio/weapons/awp/awp_clipin.wav'],
    boltRack: ['/audio/weapons/awp/awp_boltback.wav', '/audio/weapons/awp/awp_boltforward.wav'],
    zoomIn: ['/audio/weapons/awp/zoom.wav'],
    zoomOut: ['/audio/weapons/awp/awp_zoom_out.wav'],
    volume: 0.90,
    distantVolume: 0.78,
  },
  'schmidt-scout': {
    shots: ['/audio/weapons/ssg08/ssg08_01.wav'],
    distantShots: ['/audio/weapons/ssg08/ssg08_distant.wav'],
    draw: ['/audio/weapons/ssg08/ssg08_draw.wav'],
    clipOut: ['/audio/weapons/ssg08/ssg08_clipout.wav'],
    clipIn: ['/audio/weapons/ssg08/ssg08_clipin.wav'],
    boltRack: ['/audio/weapons/ssg08/ssg08_boltback.wav', '/audio/weapons/ssg08/ssg08_boltforward.wav'],
    zoomIn: ['/audio/weapons/ssg08/ssg08_zoom_in.wav'],
    zoomOut: ['/audio/weapons/weapon_zoom_out_02.wav'],
    volume: 0.84,
    distantVolume: 0.72,
  },
  mp9: {
    shots: [
      '/audio/weapons/mp9/mp9_01.wav',
      '/audio/weapons/mp9/mp9_02.wav',
      '/audio/weapons/mp9/mp9_03.wav',
      '/audio/weapons/mp9/mp9_04.wav',
    ],
    distantShots: ['/audio/weapons/mp9/mp9-1-distant.wav'],
    draw: ['/audio/weapons/mp9/mp9_draw.wav'],
    clipOut: ['/audio/weapons/mp9/mp9_clipout.wav'],
    clipIn: ['/audio/weapons/mp9/mp9_clipin.wav'],
    boltRack: ['/audio/weapons/mp9/mp9_boltback.wav', '/audio/weapons/mp9/mp9_boltforward.wav'],
    volume: 0.72,
    distantVolume: 0.58,
  },
  'mp5-navy': {
    shots: ['/audio/weapons/mp5/mp5_01.wav'],
    draw: ['/audio/weapons/mp5/mp5_draw.wav'],
    clipOut: ['/audio/weapons/mp5/mp5_clipout.wav'],
    clipIn: ['/audio/weapons/mp5/mp5_clipin.wav'],
    boltRack: ['/audio/weapons/mp5/mp5_slideback.wav', '/audio/weapons/mp5/mp5_slideforward.wav'],
    volume: 0.70,
  },
  p90: {
    shots: ['/audio/weapons/p90/p90_01.wav', '/audio/weapons/p90/p90_02.wav'],
    distantShots: ['/audio/weapons/p90/p90-1-distant.wav'],
    draw: ['/audio/weapons/p90/p90_draw.wav'],
    clipOut: ['/audio/weapons/p90/p90_clipout.wav'],
    clipIn: ['/audio/weapons/p90/p90_clipin.wav'],
    boltRack: ['/audio/weapons/p90/p90_boltback.wav', '/audio/weapons/p90/p90_boltforward.wav'],
    volume: 0.74,
    distantVolume: 0.60,
  },
  'leone-m3': {
    shots: ['/audio/weapons/nova/nova-1.wav'],
    distantShots: ['/audio/weapons/nova/nova-1-distant.wav'],
    draw: ['/audio/weapons/nova/nova_draw.wav'],
    clipOut: ['/audio/weapons/nova/nova_insertshell_01.wav'],
    clipIn: [
      '/audio/weapons/nova/nova_insertshell_02.wav',
      '/audio/weapons/nova/nova_insertshell_03.wav',
      '/audio/weapons/nova/nova_insertshell_04.wav',
    ],
    boltRack: ['/audio/weapons/nova/nova_pump.wav'],
    volume: 0.86,
    distantVolume: 0.72,
    isShotgun: true,
  },
  xm1014: {
    shots: ['/audio/weapons/xm1014/xm1014-1.wav'],
    distantShots: ['/audio/weapons/xm1014/xm1014-1-distant.wav'],
    draw: ['/audio/weapons/xm1014/xm1014_draw.wav'],
    clipOut: ['/audio/weapons/xm1014/xm1014_insertshell_01.wav'],
    clipIn: [
      '/audio/weapons/xm1014/xm1014_insertshell_02.wav',
      '/audio/weapons/xm1014/xm1014_insertshell_03.wav',
    ],
    volume: 0.84,
    distantVolume: 0.70,
    isShotgun: true,
  },
  'desert-eagle': {
    shots: ['/audio/weapons/deagle/deagle_01.wav', '/audio/weapons/deagle/deagle_02.wav'],
    distantShots: ['/audio/weapons/deagle/deagle-1-distant.wav'],
    draw: ['/audio/weapons/deagle/de_draw.wav'],
    clipOut: ['/audio/weapons/deagle/de_clipout.wav'],
    clipIn: ['/audio/weapons/deagle/de_clipin.wav'],
    boltRack: ['/audio/weapons/deagle/de_slideback.wav', '/audio/weapons/deagle/de_slideforward.wav'],
    volume: 0.84,
    distantVolume: 0.72,
    isPistol: true,
  },
  'usp-s': {
    shots: [
      '/audio/weapons/usp/usp_01.wav',
      '/audio/weapons/usp/usp_02.wav',
      '/audio/weapons/usp/usp_03.wav',
    ],
    unsilencedShots: [
      '/audio/weapons/usp/usp_unsilenced_01.wav',
      '/audio/weapons/usp/usp_unsilenced_02.wav',
      '/audio/weapons/usp/usp_unsilenced_03.wav',
    ],
    distantShots: ['/audio/weapons/hkp2000/hkp2000-1-distant.wav'],
    draw: ['/audio/weapons/usp/usp_draw.wav'],
    clipOut: ['/audio/weapons/usp/usp_clipout.wav'],
    clipIn: ['/audio/weapons/usp/usp_clipin.wav'],
    boltRack: ['/audio/weapons/usp/usp_slideback.wav', '/audio/weapons/usp/usp_sliderelease.wav'],
    silencerOn: ['/audio/weapons/usp/usp_silencer_on.wav'],
    silencerOff: ['/audio/weapons/usp/usp_silencer_off.wav'],
    volume: 0.64,
    unsilencedVolume: 0.74,
    distantVolume: 0.54,
    isPistol: true,
  },
  'glock-18': {
    shots: ['/audio/weapons/glock18/glock_01.wav', '/audio/weapons/glock18/glock_02.wav'],
    distantShots: ['/audio/weapons/glock18/glock18-1-distant.wav'],
    draw: ['/audio/weapons/glock18/glock_draw.wav'],
    clipOut: ['/audio/weapons/glock18/glock_clipout.wav'],
    clipIn: ['/audio/weapons/glock18/glock_clipin.wav'],
    boltRack: [
      '/audio/weapons/glock18/glock_slideback.wav',
      '/audio/weapons/glock18/glock_sliderelease.wav',
    ],
    volume: 0.72,
    distantVolume: 0.56,
    isPistol: true,
  },
  'dual-elites': {
    shots: [
      '/audio/weapons/elite/elites_01.wav',
      '/audio/weapons/elite/elites_02.wav',
      '/audio/weapons/elite/elites_03.wav',
      '/audio/weapons/elite/elites_04.wav',
    ],
    distantShots: ['/audio/weapons/elite/elite-1-distant.wav'],
    draw: ['/audio/weapons/elite/elite_draw.wav'],
    clipOut: ['/audio/weapons/elite/elite_clipout.wav'],
    clipIn: ['/audio/weapons/elite/elite_leftclipin.wav', '/audio/weapons/elite/elite_rightclipin.wav'],
    boltRack: ['/audio/weapons/elite/elite_sliderelease.wav'],
    volume: 0.74,
    distantVolume: 0.58,
    isPistol: true,
  },
};

export const FOOTSTEP_AUDIO_POOLS: Record<SurfaceMaterialType, readonly string[]> = {
  CONCRETE: [
    '/audio/player/footsteps/concrete_ct_01.wav',
    '/audio/player/footsteps/concrete_ct_02.wav',
    '/audio/player/footsteps/concrete_ct_03.wav',
    '/audio/player/footsteps/concrete_ct_04.wav',
    '/audio/player/footsteps/concrete_ct_05.wav',
    '/audio/player/footsteps/concrete_ct_06.wav',
  ],
  DRYWALL: [
    '/audio/player/footsteps/sand_01.wav',
    '/audio/player/footsteps/sand_02.wav',
    '/audio/player/footsteps/sand_03.wav',
    '/audio/player/footsteps/sand_04.wav',
    '/audio/player/footsteps/sand_05.wav',
  ],
  DIRT: [
    '/audio/player/footsteps/dirt_01.wav',
    '/audio/player/footsteps/dirt_02.wav',
    '/audio/player/footsteps/dirt_03.wav',
    '/audio/player/footsteps/dirt_04.wav',
    '/audio/player/footsteps/dirt_05.wav',
  ],
  WOOD_THIN: [
    '/audio/player/footsteps/wood_01.wav',
    '/audio/player/footsteps/wood_02.wav',
    '/audio/player/footsteps/wood_03.wav',
    '/audio/player/footsteps/wood_04.wav',
    '/audio/player/footsteps/wood_05.wav',
  ],
  METAL_SHEET: [
    '/audio/player/footsteps/metal_solid_35.wav',
    '/audio/player/footsteps/metal_solid_36.wav',
    '/audio/player/footsteps/metal_solid_37.wav',
    '/audio/player/footsteps/metal_solid_38.wav',
    '/audio/player/footsteps/metal_solid_39.wav',
  ],
  VENT_DUCT: [
    '/audio/player/footsteps/metal_vent_01.wav',
    '/audio/player/footsteps/metal_vent_02.wav',
    '/audio/player/footsteps/metal_vent_03.wav',
    '/audio/player/footsteps/metal_vent_04.wav',
  ],
  GLASS: [
    '/audio/player/footsteps/glass_01.wav',
    '/audio/player/footsteps/glass_07.wav',
    '/audio/player/footsteps/glass_08.wav',
    '/audio/player/footsteps/glass_09.wav',
  ],
  TILE: [
    '/audio/player/footsteps/tile_01.wav',
    '/audio/player/footsteps/tile_02.wav',
    '/audio/player/footsteps/tile_03.wav',
    '/audio/player/footsteps/tile_04.wav',
  ],
  SNOW: [
    '/audio/player/footsteps/snow_01.wav',
    '/audio/player/footsteps/snow_02.wav',
    '/audio/player/footsteps/snow_03.wav',
    '/audio/player/footsteps/snow_04.wav',
  ],
  LADDER: [
    '/audio/player/footsteps/ladder_01.wav',
    '/audio/player/footsteps/ladder_02.wav',
    '/audio/player/footsteps/ladder_03.wav',
    '/audio/player/footsteps/ladder_04.wav',
  ],
};

export const TACTICAL_AUDIO_POOLS = {
  knifeDeploy: ['/audio/weapons/knife/knife_deploy1.wav'],
  knifeSlash: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_slash2.wav'],
  knifeStab: ['/audio/weapons/knife/knife_stab.wav'],
  knifeHitFlesh: [
    '/audio/weapons/knife/knife_hit1.wav',
    '/audio/weapons/knife/knife_hit2.wav',
    '/audio/weapons/knife/knife_hit3.wav',
    '/audio/weapons/knife/knife_hit4.wav',
  ],
  knifeHitWall: ['/audio/weapons/knife/knife_hitwall1.wav'],

  heDetonate: [
    '/audio/weapons/hegrenade/hegrenade_detonate_02.wav',
    '/audio/weapons/hegrenade/hegrenade_detonate_03.wav',
  ],
  heDistant: [
    '/audio/weapons/hegrenade/hegrenade_distant_detonate_01.wav',
    '/audio/weapons/hegrenade/hegrenade_distant_detonate_02.wav',
  ],
  heBounce: ['/audio/weapons/hegrenade/he_bounce-1.wav'],
  flashDetonate: [
    '/audio/weapons/flashbang/flashbang_explode1.wav',
    '/audio/weapons/flashbang/flashbang_explode2.wav',
  ],
  flashBounce: ['/audio/weapons/flashbang/grenade_hit1.wav'],
  flashRing: ['/audio/weapons/flashbang/explosion_ring.wav'],
  smokeDeploy: ['/audio/weapons/smokegrenade/smoke_emit.wav'],
  smokeBounce: ['/audio/weapons/smokegrenade/grenade_hit1.wav'],
  molotovDetonate: [
    '/audio/weapons/molotov/molotov_detonate_1.wav',
    '/audio/weapons/molotov/molotov_detonate_2.wav',
    '/audio/weapons/molotov/molotov_detonate_3.wav',
  ],
  molotovSmash: [
    '/audio/weapons/molotov/molotov_smash_01.wav',
    '/audio/weapons/molotov/molotov_smash_02.wav',
  ],
  grenadeThrow: ['/audio/weapons/hegrenade/grenade_throw.wav'],
  grenadePinPull: ['/audio/weapons/hegrenade/pinpull.wav'],

  c4Beep: ['/audio/weapons/c4/c4_beep2.wav'],
  c4BeepUrgent: ['/audio/weapons/c4/c4_beep2_10sec.wav'],
  c4Plant: ['/audio/weapons/c4/c4_plant.wav'],
  c4DisarmStart: ['/audio/weapons/c4/c4_disarmstart.wav'],
  c4DisarmFinish: ['/audio/weapons/c4/c4_disarmfinish.wav'],
  c4Explode: ['/audio/weapons/c4/c4_explode1.wav'],

  headshotArmor: ['/audio/player/headshot_armor_01.wav', '/audio/player/headshot_armor_e1.wav'],
  headshotNoArmor: [
    '/audio/player/headshot_noarmor_01.wav',
    '/audio/player/headshot_noarmor_02.wav',
    '/audio/player/headshot_noarmor_03.wav',
  ],
  bodyHitKevlar: [
    '/audio/player/kevlar_01.wav',
    '/audio/player/kevlar_02.wav',
    '/audio/player/kevlar_03.wav',
    '/audio/player/kevlar_04.wav',
  ],
  bodyHitFlesh: [
    '/audio/player/player_damagebody_01.wav',
    '/audio/player/player_damagebody_02.wav',
    '/audio/player/player_damagebody_03.wav',
    '/audio/player/player_damagebody_04.wav',
  ],
  killConfirm: ['/audio/player/bodyshot_kill_01.wav', '/audio/player/kill_doof_01.wav'],
  shellClink: ['/audio/player/pl_shell1.wav', '/audio/player/pl_shell2.wav', '/audio/player/pl_shell3.wav'],
  shotgunShellClink: [
    '/audio/weapons/fx/tink/shotgun_shell1.wav',
    '/audio/weapons/fx/tink/shotgun_shell2.wav',
    '/audio/weapons/fx/tink/shotgun_shell3.wav',
  ],
  dryFireRifle: ['/audio/weapons/clipempty_rifle.wav'],
  dryFirePistol: ['/audio/weapons/clipempty_pistol.wav'],
  lowAmmo: ['/audio/weapons/lowammo_01.wav'],
  ricochet: [
    '/audio/weapons/fx/rics/bullet_ric_01.wav',
    '/audio/weapons/fx/rics/bullet_ric_02.wav',
    '/audio/weapons/fx/rics/bullet_ric_03.wav',
    '/audio/weapons/fx/rics/bullet_ric_04.wav',
  ],
  bulletWhiz: [
    '/audio/weapons/fx/nearmiss/bulletby_supersonic_crack_01.wav',
    '/audio/weapons/fx/nearmiss/bulletby_supersonic_crack_02.wav',
    '/audio/weapons/fx/nearmiss/bulletby_supersonic_crack_03.wav',
    '/audio/weapons/fx/nearmiss/bulletby_supersonic_crack_04.wav',
  ],
  spray: [
    '/audio/player/halloween/spray_01.wav',
    '/audio/player/halloween/spray_02.wav',
    '/audio/player/halloween/spray_03.wav',
    '/audio/player/halloween/spray_04.wav',
  ],
  weaponPickup: ['/audio/weapons/movement1.wav', '/audio/weapons/movement2.wav'],
} as const;

/**
 * Lightweight core clips prefetched at startup (~18 tiny .wavs, <1.5 MB total) so the
 * very first footsteps, shots, hits, and combat cues are instant without eagerly
 * downloading all 1,106 audio files (141 MB).
 */
export const CORE_PREFETCH_AUDIO_PATHS: readonly string[] = [
  '/audio/player/footsteps/concrete_ct_01.wav',
  '/audio/player/footsteps/concrete_ct_02.wav',
  '/audio/player/footsteps/concrete_ct_03.wav',
  '/audio/player/headshot_armor_01.wav',
  '/audio/player/kevlar_01.wav',
  '/audio/player/kevlar_02.wav',
  '/audio/player/pl_shell1.wav',
  '/audio/player/pl_shell2.wav',
  '/audio/weapons/knife/knife_deploy1.wav',
  '/audio/weapons/knife/knife_slash1.wav',
  '/audio/weapons/c4/c4_beep2.wav',
  '/audio/weapons/clipempty_rifle.wav',
  '/audio/weapons/clipempty_pistol.wav',
  '/audio/weapons/lowammo_01.wav',
  '/audio/weapons/hegrenade/hegrenade_detonate_02.wav',
  '/audio/weapons/flashbang/flashbang_explode1.wav',
  '/audio/weapons/smokegrenade/smoke_emit.wav',
  '/audio/weapons/molotov/molotov_detonate_1.wav',
];

export function getWeaponPreloadPaths(weaponId: string): string[] {
  const set = WEAPON_AUDIO_CATALOG[weaponId];
  if (!set) return [];
  const urls: string[] = [];
  if (set.shots[0]) urls.push(set.shots[0]);
  if (set.shots[1]) urls.push(set.shots[1]);
  if (set.unsilencedShots?.[0]) urls.push(set.unsilencedShots[0]);
  if (set.distantShots?.[0]) urls.push(set.distantShots[0]);
  if (set.draw[0]) urls.push(set.draw[0]);
  if (set.clipOut?.[0]) urls.push(set.clipOut[0]);
  if (set.clipIn?.[0]) urls.push(set.clipIn[0]);
  if (set.boltRack?.[0]) urls.push(set.boltRack[0]);
  if (set.zoomIn?.[0]) urls.push(set.zoomIn[0]);
  return urls;
}

/**
 * Returns every unique audio path referenced across the catalog (used by Vitest integrity checks).
 */
export function getAllCatalogAudioPaths(): string[] {
  const set = new Set<string>();
  for (const w of Object.values(WEAPON_AUDIO_CATALOG)) {
    for (const arr of [
      w.shots,
      w.unsilencedShots,
      w.distantShots,
      w.draw,
      w.clipOut,
      w.clipIn,
      w.boltRack,
      w.zoomIn,
      w.zoomOut,
      w.silencerOn,
      w.silencerOff,
    ]) {
      if (arr) {
        for (const p of arr) set.add(p);
      }
    }
  }
  for (const pool of Object.values(FOOTSTEP_AUDIO_POOLS)) {
    for (const p of pool) set.add(p);
  }
  for (const pool of Object.values(TACTICAL_AUDIO_POOLS)) {
    for (const p of pool) set.add(p);
  }
  for (const p of CORE_PREFETCH_AUDIO_PATHS) {
    set.add(p);
  }
  return Array.from(set);
}
