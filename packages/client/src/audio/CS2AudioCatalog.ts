import type { SurfaceMaterialType } from './ProceduralAudio.js';

export interface WeaponAudioSet {
  shots: readonly string[];
  unsilencedShots?: readonly string[];
  distantShots?: readonly string[];
  draw: readonly string[];
  clipOut?: readonly string[];
  clipIn?: readonly string[];
  clipHit?: readonly string[];
  boltRack?: readonly string[];
  zoomIn?: readonly string[];
  zoomOut?: readonly string[];
  silencerOn?: readonly string[];
  silencerOff?: readonly string[];
  silencerScrew?: readonly string[];
  inspectFx?: readonly string[];
  specialFx?: readonly string[];
  volume: number;
  unsilencedVolume?: number;
  distantVolume?: number;
  isShotgun?: boolean;
  isPistol?: boolean;
}

export interface KnifeAudioFamilySet {
  deploy: readonly string[];
  inspect: readonly string[];
  attack: readonly string[];
}

function pList(prefix: string, files: readonly string[]): readonly string[] {
  return files.map((f) => `${prefix}/${f}`);
}

export const WEAPON_AUDIO_CATALOG: Record<string, WeaponAudioSet> = {
  // ─── Rifles, Snipers & LMGs (13) ──────────────────────────────────────
  'garam-47': {
    shots: pList('/audio/weapons/ak47', ['ak47_01.wav', 'ak47_02.wav', 'ak47_03.wav', 'ak47_04.wav', 'ak47-1.wav']),
    distantShots: ['/audio/weapons/ak47/ak47_distant.wav'],
    draw: ['/audio/weapons/ak47/ak47_draw.wav'],
    clipOut: ['/audio/weapons/ak47/ak47_clipout.wav'],
    clipIn: ['/audio/weapons/ak47/ak47_clipin.wav'],
    boltRack: ['/audio/weapons/ak47/ak47_boltpull.wav'],
    volume: 0.78,
    distantVolume: 0.65,
  },
  'vanguard-m4': {
    shots: pList('/audio/weapons/m4a1', ['m4a1_01.wav', 'm4a1_02.wav', 'm4a1_03.wav', 'm4a1_04.wav', 'm4a1_silencer_01.wav']),
    unsilencedShots: pList('/audio/weapons/m4a1', ['m4a1_us_01.wav', 'm4a1_us_02.wav', 'm4a1_us_03.wav', 'm4a1_us_04.wav']),
    distantShots: ['/audio/weapons/m4a1/m4a1_distant_01.wav', '/audio/weapons/m4a1/m4a1_us_distant.wav'],
    draw: ['/audio/weapons/m4a1/m4a1_draw.wav'],
    clipOut: ['/audio/weapons/m4a1/m4a1_clipout.wav'],
    clipIn: ['/audio/weapons/m4a1/m4a1_clipin.wav'],
    clipHit: ['/audio/weapons/m4a1/m4a1_cliphit.wav'],
    boltRack: [
      '/audio/weapons/m4a1/m4a1_silencer_boltback.wav',
      '/audio/weapons/m4a1/m4a1_silencer_boltforward.wav',
      '/audio/weapons/m4a1/m4a1_boltforward.wav',
    ],
    silencerOn: ['/audio/weapons/m4a1/m4a1_silencer_on.wav', '/audio/weapons/m4a1/m4a1_silencer_screw_on_start.wav'],
    silencerOff: ['/audio/weapons/m4a1/m4a1_silencer_off.wav', '/audio/weapons/m4a1/m4a1_silencer_screw_off_end.wav'],
    silencerScrew: pList('/audio/weapons/m4a1', [
      'm4a1_silencer_screw_1.wav',
      'm4a1_silencer_screw_2.wav',
      'm4a1_silencer_screw_3.wav',
      'm4a1_silencer_screw_4.wav',
      'm4a1_silencer_screw_5.wav',
    ]),
    volume: 0.68,
    unsilencedVolume: 0.78,
    distantVolume: 0.56,
  },
  m4a4: {
    shots: pList('/audio/weapons/m4a1', ['m4a1_us_01.wav', 'm4a1_us_02.wav', 'm4a1_us_03.wav', 'm4a1_us_04.wav']),
    distantShots: pList('/audio/weapons/m4a1', ['m4a1_us_distant.wav', 'm4a1_us_distant_02.wav', 'm4a1_us_distant_03.wav']),
    draw: ['/audio/weapons/m4a1/m4a1_draw.wav'],
    clipOut: ['/audio/weapons/m4a1/m4a1_clipout.wav'],
    clipIn: ['/audio/weapons/m4a1/m4a1_clipin.wav'],
    clipHit: ['/audio/weapons/m4a1/m4a1_cliphit.wav'],
    boltRack: ['/audio/weapons/m4a1/m4a1_boltback.wav', '/audio/weapons/m4a1/m4a1_boltforward.wav'],
    volume: 0.78,
    distantVolume: 0.65,
  },
  'clarion-famas': {
    shots: pList('/audio/weapons/famas', ['famas_01.wav', 'famas_02.wav', 'famas_03.wav']),
    distantShots: ['/audio/weapons/famas/famas_distant_01.wav'],
    draw: ['/audio/weapons/famas/famas_draw.wav'],
    clipOut: ['/audio/weapons/famas/famas_clipout.wav'],
    clipIn: ['/audio/weapons/famas/famas_clipin.wav'],
    clipHit: ['/audio/weapons/famas/famas_cliphit.wav'],
    boltRack: ['/audio/weapons/famas/famas_boltback.wav', '/audio/weapons/famas/famas_boltforward.wav'],
    specialFx: ['/audio/weapons/famas/famas_mech.wav'],
    volume: 0.76,
    distantVolume: 0.62,
  },
  'defender-galil': {
    shots: pList('/audio/weapons/galilar', ['galil_01.wav', 'galil_02.wav', 'galil_03.wav', 'galil_04.wav']),
    distantShots: ['/audio/weapons/galilar/galil_distant.wav'],
    draw: ['/audio/weapons/galilar/galil_draw.wav'],
    clipOut: ['/audio/weapons/galilar/galil_clipout.wav'],
    clipIn: ['/audio/weapons/galilar/galil_clipin.wav'],
    boltRack: ['/audio/weapons/galilar/galil_boltback.wav', '/audio/weapons/galilar/galil_boltforward.wav'],
    volume: 0.76,
    distantVolume: 0.62,
  },
  aug: {
    shots: pList('/audio/weapons/aug', ['aug_01.wav', 'aug_02.wav', 'aug_03.wav', 'aug_04.wav']),
    distantShots: ['/audio/weapons/aug/aug_distant.wav'],
    draw: ['/audio/weapons/aug/aug_draw.wav'],
    clipOut: ['/audio/weapons/aug/aug_clipout.wav'],
    clipIn: ['/audio/weapons/aug/aug_clipin.wav'],
    clipHit: ['/audio/weapons/aug/aug_cliphit.wav'],
    boltRack: ['/audio/weapons/aug/aug_boltpull.wav', '/audio/weapons/aug/aug_boltrelease.wav'],
    zoomIn: ['/audio/weapons/aug/aug_zoom_in.wav'],
    zoomOut: ['/audio/weapons/aug/aug_zoom_out.wav'],
    volume: 0.77,
    distantVolume: 0.63,
  },
  sg553: {
    shots: pList('/audio/weapons/sg556', ['sg556_01.wav', 'sg556_02.wav', 'sg556_03.wav', 'sg556_04.wav']),
    distantShots: ['/audio/weapons/sg556/sg556_distant.wav'],
    draw: ['/audio/weapons/sg556/sg556_draw.wav'],
    clipOut: ['/audio/weapons/sg556/sg556_clipout.wav'],
    clipIn: ['/audio/weapons/sg556/sg556_clipin.wav'],
    clipHit: ['/audio/weapons/sg556/sg556_cliphit.wav'],
    boltRack: ['/audio/weapons/sg556/sg556_boltback.wav', '/audio/weapons/sg556/sg556_boltforward.wav'],
    zoomIn: ['/audio/weapons/sg556/sg556_zoom_in.wav'],
    zoomOut: ['/audio/weapons/sg556/sg556_zoom_out.wav'],
    volume: 0.78,
    distantVolume: 0.64,
  },
  'sovereign-awp': {
    shots: ['/audio/weapons/awp/awp_01.wav', '/audio/weapons/awp/awp_02.wav'],
    distantShots: ['/audio/weapons/awp/awp_distant.wav'],
    draw: ['/audio/weapons/awp/awp_draw.wav'],
    clipOut: ['/audio/weapons/awp/awp_clipout.wav'],
    clipIn: ['/audio/weapons/awp/awp_clipin.wav'],
    clipHit: ['/audio/weapons/awp/awp_cliphit.wav'],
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
    clipHit: ['/audio/weapons/ssg08/ssg08_cliphit.wav'],
    boltRack: ['/audio/weapons/ssg08/ssg08_boltback.wav', '/audio/weapons/ssg08/ssg08_boltforward.wav'],
    zoomIn: ['/audio/weapons/ssg08/ssg08_zoom_in.wav'],
    zoomOut: ['/audio/weapons/weapon_zoom_out_02.wav', '/audio/weapons/weapon_zoom_out_03.wav'],
    volume: 0.84,
    distantVolume: 0.72,
  },
  scar20: {
    shots: pList('/audio/weapons/scar20', ['scar20_01.wav', 'scar20_02.wav', 'scar20_03.wav']),
    distantShots: pList('/audio/weapons/scar20', ['scar20_distant_01.wav', 'scar20_distant_02.wav', 'scar20_distant_03.wav']),
    draw: ['/audio/weapons/scar20/scar20_draw.wav'],
    clipOut: ['/audio/weapons/scar20/scar20_clipout.wav'],
    clipIn: ['/audio/weapons/scar20/scar20_clipin.wav'],
    clipHit: ['/audio/weapons/scar20/scar20_cliptouch.wav'],
    boltRack: ['/audio/weapons/scar20/scar20_boltback.wav', '/audio/weapons/scar20/scar20_boltforward.wav'],
    zoomIn: ['/audio/weapons/scar20/scar20_zoom_in.wav'],
    zoomOut: ['/audio/weapons/weapon_zoom_out_02.wav'],
    volume: 0.84,
    distantVolume: 0.72,
  },
  g3sg1: {
    shots: pList('/audio/weapons/g3sg1', ['g3sg1_01.wav', 'g3sg1_02.wav', 'g3sg1_03.wav']),
    distantShots: pList('/audio/weapons/g3sg1', ['g3sg1_distant_01.wav', 'g3sg1_distant_02.wav', 'g3sg1_distant_03.wav']),
    draw: ['/audio/weapons/g3sg1/g3sg1_draw.wav'],
    clipOut: ['/audio/weapons/g3sg1/g3sg1_clipout.wav'],
    clipIn: ['/audio/weapons/g3sg1/g3sg1_clipin.wav'],
    boltRack: ['/audio/weapons/g3sg1/g3sg1_slideback.wav', '/audio/weapons/g3sg1/g3sg1_slideforward.wav'],
    zoomIn: ['/audio/weapons/g3sg1/g3sg1_zoom_in.wav', '/audio/weapons/g3sg1/zoom.wav'],
    zoomOut: ['/audio/weapons/weapon_zoom_out_03.wav'],
    volume: 0.84,
    distantVolume: 0.72,
  },
  m249: {
    shots: ['/audio/weapons/m249/m249-1.wav'],
    distantShots: ['/audio/weapons/m249/m249-1-distant.wav'],
    draw: ['/audio/weapons/m249/m249_draw.wav'],
    clipOut: ['/audio/weapons/m249/m249_boxout.wav', '/audio/weapons/m249/m249_coverup.wav'],
    clipIn: ['/audio/weapons/m249/m249_boxin.wav', '/audio/weapons/m249/m249_chain.wav'],
    boltRack: ['/audio/weapons/m249/m249_coverdown.wav', '/audio/weapons/m249/m249_pump.wav'],
    volume: 0.82,
    distantVolume: 0.70,
  },
  negev: {
    shots: pList('/audio/weapons/negev', ['negev_01.wav', 'negev_02.wav', 'negev_clean_01.wav', 'negev_clean_02.wav']),
    distantShots: ['/audio/weapons/negev/negev-1-distant.wav'],
    draw: ['/audio/weapons/negev/negev_draw.wav'],
    clipOut: ['/audio/weapons/negev/negev_boxout.wav', '/audio/weapons/negev/negev_coverup.wav'],
    clipIn: ['/audio/weapons/negev/negev_boxin.wav', '/audio/weapons/negev/negev_chain.wav'],
    boltRack: ['/audio/weapons/negev/negev_coverdown.wav', '/audio/weapons/negev/negev_pump.wav'],
    volume: 0.80,
    distantVolume: 0.68,
  },

  // ─── SMGs (7) ─────────────────────────────────────────────────────────
  mp9: {
    shots: pList('/audio/weapons/mp9', ['mp9_01.wav', 'mp9_02.wav', 'mp9_03.wav', 'mp9_04.wav']),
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
    clipOut: ['/audio/weapons/p90/p90_clipout.wav', '/audio/weapons/p90/p90_cliprelease.wav'],
    clipIn: ['/audio/weapons/p90/p90_clipin.wav'],
    clipHit: ['/audio/weapons/p90/p90_cliphit.wav'],
    boltRack: ['/audio/weapons/p90/p90_boltback.wav', '/audio/weapons/p90/p90_boltforward.wav'],
    volume: 0.74,
    distantVolume: 0.60,
  },
  mac10: {
    shots: ['/audio/weapons/mac10/mac10_01.wav', '/audio/weapons/mac10/mac10_02.wav'],
    distantShots: ['/audio/weapons/mac10/mac10-1-distant.wav'],
    draw: ['/audio/weapons/mac10/mac10_draw.wav'],
    clipOut: ['/audio/weapons/mac10/mac10_clipout.wav'],
    clipIn: ['/audio/weapons/mac10/mac10_clipin.wav'],
    boltRack: ['/audio/weapons/mac10/mac10_boltback.wav', '/audio/weapons/mac10/mac10_boltforward.wav'],
    volume: 0.73,
    distantVolume: 0.59,
  },
  mp7: {
    shots: pList('/audio/weapons/mp7', ['mp7_01.wav', 'mp7_02.wav', 'mp7_03.wav', 'mp7_04.wav']),
    distantShots: ['/audio/weapons/mp7/mp7-1-distant.wav'],
    draw: ['/audio/weapons/mp7/mp7_draw.wav'],
    clipOut: ['/audio/weapons/mp7/mp7_clipout.wav'],
    clipIn: ['/audio/weapons/mp7/mp7_clipin.wav'],
    boltRack: ['/audio/weapons/mp7/mp7_slideback.wav', '/audio/weapons/mp7/mp7_slideforward.wav'],
    volume: 0.73,
    distantVolume: 0.59,
  },
  ump45: {
    shots: ['/audio/weapons/ump45/ump45_02.wav'],
    distantShots: ['/audio/weapons/ump45/ump45-1-distant.wav'],
    draw: ['/audio/weapons/ump45/ump45_draw.wav'],
    clipOut: ['/audio/weapons/ump45/ump45_clipout.wav'],
    clipIn: ['/audio/weapons/ump45/ump45_clipin.wav'],
    boltRack: ['/audio/weapons/ump45/ump45_boltback.wav', '/audio/weapons/ump45/ump45_boltforward.wav'],
    volume: 0.75,
    distantVolume: 0.61,
  },
  'pp-bizon': {
    shots: ['/audio/weapons/bizon/bizon_01.wav', '/audio/weapons/bizon/bizon_02.wav'],
    distantShots: ['/audio/weapons/bizon/bizon-1-distant.wav'],
    draw: ['/audio/weapons/bizon/bizon_draw.wav'],
    clipOut: ['/audio/weapons/bizon/bizon_clipout.wav'],
    clipIn: ['/audio/weapons/bizon/bizon_clipin.wav'],
    boltRack: ['/audio/weapons/bizon/bizon_boltback.wav', '/audio/weapons/bizon/bizon_boltforward.wav'],
    volume: 0.72,
    distantVolume: 0.58,
  },

  // ─── Shotguns (4) ─────────────────────────────────────────────────────
  'leone-m3': {
    shots: ['/audio/weapons/nova/nova-1.wav'],
    distantShots: ['/audio/weapons/nova/nova-1-distant.wav'],
    draw: ['/audio/weapons/nova/nova_draw.wav'],
    clipOut: ['/audio/weapons/nova/nova_insertshell_01.wav'],
    clipIn: pList('/audio/weapons/nova', ['nova_insertshell_02.wav', 'nova_insertshell_03.wav', 'nova_insertshell_04.wav']),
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
    clipIn: ['/audio/weapons/xm1014/xm1014_insertshell_02.wav', '/audio/weapons/xm1014/xm1014_insertshell_03.wav'],
    volume: 0.84,
    distantVolume: 0.70,
    isShotgun: true,
  },
  mag7: {
    shots: ['/audio/weapons/mag7/mag7_01.wav', '/audio/weapons/mag7/mag7_02.wav'],
    distantShots: ['/audio/weapons/mag7/mag7_distant_01.wav', '/audio/weapons/mag7/mag7_distant_02.wav'],
    draw: ['/audio/weapons/mag7/mag7_draw.wav'],
    clipOut: ['/audio/weapons/mag7/mag7_clipout.wav'],
    clipIn: ['/audio/weapons/mag7/mag7_clipin.wav', '/audio/weapons/mag7/mag7_insertshell.wav'],
    boltRack: ['/audio/weapons/mag7/mag7_pump_back.wav', '/audio/weapons/mag7/mag7_pump_forward.wav'],
    volume: 0.86,
    distantVolume: 0.72,
    isShotgun: true,
  },
  sawedoff: {
    shots: ['/audio/weapons/sawedoff/sawedoff-1.wav'],
    distantShots: ['/audio/weapons/sawedoff/sawedoff-1-distant.wav'],
    draw: ['/audio/weapons/sawedoff/sawedoff_draw.wav'],
    clipOut: ['/audio/weapons/sawedoff/sawedoff_insertshell_01.wav'],
    clipIn: ['/audio/weapons/sawedoff/sawedoff_insertshell_02.wav', '/audio/weapons/sawedoff/sawedoff_insertshell_03.wav'],
    boltRack: ['/audio/weapons/sawedoff/sawedoff_pump.wav'],
    volume: 0.88,
    distantVolume: 0.74,
    isShotgun: true,
  },

  // ─── Pistols (10) ─────────────────────────────────────────────────────
  'desert-eagle': {
    shots: ['/audio/weapons/deagle/deagle_01.wav', '/audio/weapons/deagle/deagle_02.wav'],
    distantShots: ['/audio/weapons/deagle/deagle-1-distant.wav'],
    draw: ['/audio/weapons/deagle/de_draw.wav'],
    clipOut: ['/audio/weapons/deagle/de_clipout.wav'],
    clipIn: ['/audio/weapons/deagle/de_clipin.wav'],
    boltRack: ['/audio/weapons/deagle/de_slideback.wav', '/audio/weapons/deagle/de_slideforward.wav'],
    inspectFx: pList('/audio/weapons/deagle', [
      'deagle_special_lookat_f009.wav',
      'deagle_special_lookat_f036.wav',
      'deagle_special_lookat_f057.wav',
      'deagle_special_lookat_f081.wav',
      'deagle_special_lookat_f111.wav',
      'deagle_special_lookat_f133.wav',
      'deagle_special_lookat_f166.wav',
      'deagle_special_lookat_f193.wav',
      'deagle_special_lookat_f228.wav',
    ]),
    volume: 0.84,
    distantVolume: 0.72,
    isPistol: true,
  },
  'usp-s': {
    shots: pList('/audio/weapons/usp', ['usp_01.wav', 'usp_02.wav', 'usp_03.wav']),
    unsilencedShots: pList('/audio/weapons/usp', ['usp_unsilenced_01.wav', 'usp_unsilenced_02.wav', 'usp_unsilenced_03.wav']),
    distantShots: ['/audio/weapons/hkp2000/hkp2000-1-distant.wav'],
    draw: ['/audio/weapons/usp/usp_draw.wav'],
    clipOut: ['/audio/weapons/usp/usp_clipout.wav'],
    clipIn: ['/audio/weapons/usp/usp_clipin.wav'],
    boltRack: ['/audio/weapons/usp/usp_slideback.wav', '/audio/weapons/usp/usp_slideback2.wav', '/audio/weapons/usp/usp_sliderelease.wav'],
    silencerOn: ['/audio/weapons/usp/usp_silencer_on.wav', '/audio/weapons/usp/usp_silencer_screw_on_start.wav'],
    silencerOff: ['/audio/weapons/usp/usp_silencer_off.wav', '/audio/weapons/usp/usp_silencer_screw_off_end.wav'],
    silencerScrew: pList('/audio/weapons/usp', [
      'usp_silencer_screw1.wav',
      'usp_silencer_screw2.wav',
      'usp_silencer_screw3.wav',
      'usp_silencer_screw4.wav',
      'usp_silencer_screw5.wav',
    ]),
    volume: 0.64,
    unsilencedVolume: 0.74,
    distantVolume: 0.54,
    isPistol: true,
  },
  p2000: {
    shots: pList('/audio/weapons/hkp2000', ['hkp2000_01.wav', 'hkp2000_02.wav', 'hkp2000_03.wav']),
    distantShots: ['/audio/weapons/hkp2000/hkp2000-1-distant.wav'],
    draw: ['/audio/weapons/hkp2000/hkp2000_draw.wav'],
    clipOut: ['/audio/weapons/hkp2000/hkp2000_clipout.wav'],
    clipIn: ['/audio/weapons/hkp2000/hkp2000_clipin.wav'],
    boltRack: ['/audio/weapons/hkp2000/hkp2000_slideback.wav', '/audio/weapons/hkp2000/hkp2000_sliderelease.wav'],
    volume: 0.74,
    distantVolume: 0.58,
    isPistol: true,
  },
  'glock-18': {
    shots: ['/audio/weapons/glock18/glock_01.wav', '/audio/weapons/glock18/glock_02.wav'],
    distantShots: ['/audio/weapons/glock18/glock18-1-distant.wav'],
    draw: ['/audio/weapons/glock18/glock_draw.wav'],
    clipOut: ['/audio/weapons/glock18/glock_clipout.wav'],
    clipIn: ['/audio/weapons/glock18/glock_clipin.wav'],
    boltRack: ['/audio/weapons/glock18/glock_slideback.wav', '/audio/weapons/glock18/glock_sliderelease.wav'],
    specialFx: pList('/audio/weapons/glock18', [
      'glock_element_click_01.wav',
      'glock_element_click_02.wav',
      'glock_element_crb_01.wav',
      'glock_element_crb_02.wav',
    ]),
    volume: 0.72,
    distantVolume: 0.56,
    isPistol: true,
  },
  'dual-elites': {
    shots: pList('/audio/weapons/elite', ['elites_01.wav', 'elites_02.wav', 'elites_03.wav', 'elites_04.wav']),
    distantShots: ['/audio/weapons/elite/elite-1-distant.wav'],
    draw: ['/audio/weapons/elite/elite_draw.wav'],
    clipOut: ['/audio/weapons/elite/elite_reloadstart.wav', '/audio/weapons/elite/elite_clipout.wav'],
    clipIn: ['/audio/weapons/elite/elite_leftclipin.wav', '/audio/weapons/elite/elite_rightclipin.wav'],
    boltRack: ['/audio/weapons/elite/elite_sliderelease.wav'],
    inspectFx: ['/audio/weapons/elite/elite_taunt_tap.wav'],
    volume: 0.74,
    distantVolume: 0.58,
    isPistol: true,
  },
  p250: {
    shots: ['/audio/weapons/p250/p250_01.wav'],
    distantShots: ['/audio/weapons/p250/p250_distant_01.wav'],
    draw: ['/audio/weapons/p250/p250_draw.wav'],
    clipOut: ['/audio/weapons/p250/p250_clipout.wav'],
    clipIn: ['/audio/weapons/p250/p250_clipin.wav'],
    boltRack: ['/audio/weapons/p250/p250_slideback.wav', '/audio/weapons/p250/p250_sliderelease.wav'],
    volume: 0.75,
    distantVolume: 0.60,
    isPistol: true,
  },
  fiveseven: {
    shots: ['/audio/weapons/fiveseven/fiveseven_01.wav'],
    distantShots: ['/audio/weapons/fiveseven/fiveseven-1-distant.wav'],
    draw: ['/audio/weapons/fiveseven/fiveseven_draw.wav'],
    clipOut: ['/audio/weapons/fiveseven/fiveseven_clipout.wav'],
    clipIn: ['/audio/weapons/fiveseven/fiveseven_clipin.wav'],
    boltRack: ['/audio/weapons/fiveseven/fiveseven_slideback.wav', '/audio/weapons/fiveseven/fiveseven_sliderelease.wav'],
    volume: 0.74,
    distantVolume: 0.59,
    isPistol: true,
  },
  tec9: {
    shots: ['/audio/weapons/tec9/tec9_02.wav'],
    distantShots: ['/audio/weapons/tec9/tec9_distant_01.wav'],
    draw: ['/audio/weapons/tec9/tec9_draw.wav'],
    clipOut: ['/audio/weapons/tec9/tec9_clipout.wav'],
    clipIn: ['/audio/weapons/tec9/tec9_clipin.wav'],
    boltRack: ['/audio/weapons/tec9/tec9_boltpull.wav', '/audio/weapons/tec9/tec9_boltrelease.wav'],
    volume: 0.75,
    distantVolume: 0.60,
    isPistol: true,
  },
  cz75a: {
    shots: pList('/audio/weapons/cz75a', ['cz75_01.wav', 'cz75_02.wav', 'cz75_03.wav']),
    distantShots: ['/audio/weapons/cz75a/cz75a-1-distant.wav'],
    draw: ['/audio/weapons/p250/p250_draw.wav'],
    clipOut: ['/audio/weapons/p250/p250_clipout.wav'],
    clipIn: ['/audio/weapons/p250/p250_clipin.wav'],
    boltRack: ['/audio/weapons/p250/p250_slideback.wav', '/audio/weapons/p250/p250_sliderelease.wav'],
    volume: 0.74,
    distantVolume: 0.58,
    isPistol: true,
  },
  'r8-revolver': {
    shots: ['/audio/weapons/revolver/revolver-1_01.wav'],
    distantShots: ['/audio/weapons/revolver/revolver-1_distant.wav'],
    draw: ['/audio/weapons/revolver/revolver_draw.wav'],
    clipOut: ['/audio/weapons/revolver/revolver_sideback.wav', '/audio/weapons/revolver/revolver_clipout.wav'],
    clipIn: ['/audio/weapons/revolver/revolver_clipin.wav', '/audio/weapons/revolver/revolver_siderelease.wav'],
    boltRack: ['/audio/weapons/revolver/revolver_hammer.wav', '/audio/weapons/revolver/revolver_prepare.wav'],
    volume: 0.88,
    distantVolume: 0.76,
    isPistol: true,
  },

  // ─── Tactical Equipment (Zeus x27) ────────────────────────────────────
  'zeus-x27': {
    shots: ['/audio/weapons/taser/taser_shoot.wav'],
    draw: ['/audio/weapons/taser/taser_draw.wav'],
    specialFx: ['/audio/weapons/taser/taser_hit.wav', '/audio/weapons/taser/taser_shoot_birthday.wav'],
    volume: 0.88,
    isPistol: true,
  },
};

/**
 * All 9 CS2 Knife audio families covering Butterfly, Bowie, Falchion, Navaja (Gypsy),
 * Shadow Daggers (Push), Stiletto, Ursus, Talon (Widow), and Default/Karambit.
 */
export const KNIFE_AUDIO_FAMILIES: Record<string, KnifeAudioFamilySet> = {
  default: {
    deploy: ['/audio/weapons/knife/knife_deploy1.wav'],
    inspect: ['/audio/weapons/knife/knife_deploy1.wav'],
    attack: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_slash2.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
  butterfly: {
    deploy: ['/audio/weapons/bknife/bknife_draw01.wav', '/audio/weapons/bknife/bknife_draw02.wav'],
    inspect: pList('/audio/weapons/bknife', [
      'bknife_look01_a.wav',
      'bknife_look01_b.wav',
      'bknife_look02_a.wav',
      'bknife_look02_b.wav',
      'bknife_look03_a.wav',
      'bknife_look03_b.wav',
    ]),
    attack: ['/audio/weapons/bknife/bknife_backstab01.wav', '/audio/weapons/bknife/bknife_backstab02.wav'],
  },
  bowie: {
    deploy: ['/audio/weapons/knife_bowie/knife_bowie_draw.wav'],
    inspect: ['/audio/weapons/knife_bowie/knife_bowie_inspect_start.wav', '/audio/weapons/knife_bowie/knife_bowie_inspect_end.wav'],
    attack: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
  falchion: {
    deploy: ['/audio/weapons/knife_falchion/knife_falchion_draw.wav'],
    inspect: pList('/audio/weapons/knife_falchion', ['knife_falchion_inspect.wav', 'knife_falchion_catch.wav', 'knife_falchion_idle.wav']),
    attack: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
  gypsy: {
    deploy: ['/audio/weapons/knife_gypsy/gypsy_draw_01.wav'],
    inspect: ['/audio/weapons/knife_gypsy/gypsy_draw_01.wav'],
    attack: ['/audio/weapons/knife/knife_slash2.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
  push: {
    deploy: ['/audio/weapons/knife_push/knife_push_draw.wav'],
    inspect: ['/audio/weapons/knife_push/knife_push_lookat_start.wav', '/audio/weapons/knife_push/knife_push_lookat_end.wav'],
    attack: pList('/audio/weapons/knife_push', [
      'knife_push_attack1_heavy_01.wav',
      'knife_push_attack1_heavy_02.wav',
      'knife_push_attack1_heavy_03.wav',
      'knife_push_attack1_heavy_04.wav',
    ]),
  },
  stiletto: {
    deploy: ['/audio/weapons/knife_stilleto/stilletto_draw_01.wav'],
    inspect: pList('/audio/weapons/knife_stilleto', ['stilletto_flip_01.wav', 'stilletto_flip_02.wav', 'stilletto_flip_03.wav', 'stilletto_flip_04.wav']),
    attack: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
  ursus: {
    deploy: ['/audio/weapons/knife_ursus/ursus_catch_01.wav'],
    inspect: pList('/audio/weapons/knife_ursus', ['ursus_flip_01.wav', 'ursus_flip_02.wav', 'ursus_flip_03.wav', 'ursus_flip_04.wav', 'ursus_flip_05.wav']),
    attack: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
  widow: {
    deploy: ['/audio/weapons/knife_widow/widow_deploy_01.wav'],
    inspect: pList('/audio/weapons/knife_widow', [
      'widow_lookat2_start.wav',
      'widow_lookat2_loop_02.wav',
      'widow_lookat2_loop_03.wav',
      'widow_lookat2_loop_04.wav',
      'widow_lookat2_loop_05.wav',
      'widow_lookat2_end.wav',
    ]),
    attack: ['/audio/weapons/knife/knife_slash2.wav', '/audio/weapons/knife/knife_stab.wav'],
  },
};

export const FOOTSTEP_AUDIO_POOLS: Record<SurfaceMaterialType, readonly string[]> = {
  CONCRETE: pList('/audio/player/footsteps', [
    'concrete_ct_01.wav', 'concrete_ct_02.wav', 'concrete_ct_03.wav', 'concrete_ct_04.wav',
    'concrete_ct_05.wav', 'concrete_ct_06.wav', 'concrete_ct_07.wav', 'concrete_ct_08.wav',
    'concrete_ct_09.wav', 'concrete_ct_10.wav', 'concrete_ct_11.wav', 'concrete_ct_12.wav',
    'concrete_ct_13.wav', 'concrete_ct_14.wav', 'concrete_ct_15.wav', 'concrete_ct_16.wav',
    'concrete_ct_17.wav',
  ]),
  DRYWALL: pList('/audio/player/footsteps', [
    'sand_01.wav', 'sand_02.wav', 'sand_03.wav', 'sand_04.wav', 'sand_05.wav', 'sand_06.wav',
    'sand_07.wav', 'sand_08.wav', 'sand_09.wav', 'sand_10.wav', 'sand_11.wav', 'sand_12.wav',
  ]),
  DIRT: pList('/audio/player/footsteps', [
    'dirt_01.wav', 'dirt_02.wav', 'dirt_03.wav', 'dirt_04.wav', 'dirt_05.wav', 'dirt_06.wav',
    'dirt_07.wav', 'dirt_08.wav', 'dirt_09.wav', 'dirt_10.wav', 'dirt_11.wav', 'dirt_12.wav',
    'dirt_13.wav', 'dirt_14.wav',
  ]),
  WOOD_THIN: pList('/audio/player/footsteps', [
    'wood_01.wav', 'wood_02.wav', 'wood_03.wav', 'wood_04.wav', 'wood_05.wav', 'wood_06.wav',
    'wood_07.wav', 'wood_08.wav', 'wood_09.wav', 'wood_10.wav', 'wood_11.wav', 'wood_12.wav',
    'wood_13.wav', 'wood_14.wav', 'wood_15.wav',
  ]),
  METAL_SHEET: pList('/audio/player/footsteps', [
    'metal_solid_35.wav', 'metal_solid_36.wav', 'metal_solid_37.wav', 'metal_solid_38.wav',
    'metal_solid_39.wav', 'metal_solid_40.wav', 'metal_solid_41.wav', 'metal_solid_42.wav',
    'metal_solid_43.wav', 'metal_solid_44.wav', 'metal_solid_45.wav', 'metal_solid_46.wav',
    'metal_solid_47.wav', 'metal_solid_48.wav', 'metal_solid_49.wav', 'metal_solid_50.wav',
  ]),
  VENT_DUCT: pList('/audio/player/footsteps', [
    'metal_vent_01.wav', 'metal_vent_02.wav', 'metal_vent_03.wav',
    'metal_vent_04.wav', 'metal_vent_05.wav', 'metal_vent_06.wav',
  ]),
  GLASS: pList('/audio/player/footsteps', [
    'glass_01.wav', 'glass_07.wav', 'glass_08.wav', 'glass_09.wav',
    'glass_10.wav', 'glass_11.wav', 'glass_12.wav', 'glass_13.wav',
  ]),
  TILE: pList('/audio/player/footsteps', [
    'tile_01.wav', 'tile_02.wav', 'tile_03.wav', 'tile_04.wav', 'tile_05.wav', 'tile_06.wav',
    'tile_07.wav', 'tile_08.wav', 'tile_09.wav', 'tile_10.wav', 'tile_11.wav', 'tile_12.wav',
    'tile_13.wav', 'tile_14.wav',
  ]),
  SNOW: pList('/audio/player/footsteps', [
    'snow_01.wav', 'snow_02.wav', 'snow_03.wav', 'snow_04.wav', 'snow_05.wav', 'snow_06.wav',
    'snow_07.wav', 'snow_08.wav', 'snow_09.wav', 'snow_10.wav', 'snow_11.wav',
  ]),
  LADDER: pList('/audio/player/footsteps', [
    'ladder_01.wav', 'ladder_02.wav', 'ladder_03.wav', 'ladder_04.wav', 'ladder_05.wav',
    'ladder_06.wav', 'ladder_08.wav', 'ladder_09.wav', 'ladder_10.wav', 'ladder_11.wav',
    'ladder_12.wav',
  ]),
};

/**
 * Extended CS2 environmental surface, gear foley, and landing pools (100% of player/footsteps/*).
 */
export const EXTENDED_FOOTSTEP_POOLS = {
  bassLayer: pList('/audio/player/footsteps', [
    'bass_01.wav', 'bass_02.wav', 'bass_03.wav', 'bass_04.wav', 'bass_05.wav',
    'bass_06.wav', 'bass_07.wav', 'bass_08.wav', 'bass_09.wav', 'bass_10.wav',
  ]),
  suitCT: pList('/audio/player/footsteps', [
    'suit_ct_01.wav', 'suit_ct_02.wav', 'suit_ct_03.wav', 'suit_ct_04.wav', 'suit_ct_05.wav',
    'suit_ct_06.wav', 'suit_ct_07.wav', 'suit_ct_08.wav', 'suit_ct_09.wav', 'suit_ct_11.wav',
  ]),
  suitT: pList('/audio/player/footsteps', [
    'suit_t_01.wav', 'suit_t_02.wav', 'suit_t_03.wav', 'suit_t_04.wav', 'suit_t_05.wav', 'suit_t_06.wav',
    'suit_t_07.wav', 'suit_t_08.wav', 'suit_t_09.wav', 'suit_t_10.wav', 'suit_t_11.wav', 'suit_t_12.wav',
  ]),
  carpet: pList('/audio/player/footsteps', [
    'carpet_01.wav', 'carpet_03.wav', 'carpet_04.wav', 'carpet_05.wav', 'carpet_08.wav', 'carpet_09.wav',
    'carpet_11.wav', 'carpet_14.wav', 'carpet_15.wav', 'carpet_16.wav', 'carpet_17.wav', 'carpet_18.wav',
    'carpet_19.wav', 'carpet_20.wav',
  ]),
  grass: pList('/audio/player/footsteps', [
    'grass_01.wav', 'grass_02.wav', 'grass_03.wav', 'grass_04.wav', 'grass_05.wav', 'grass_06.wav',
    'grass_07.wav', 'grass_08.wav', 'grass_09.wav', 'grass_10.wav', 'grass_11.wav', 'grass_12.wav',
    'grass_13.wav',
  ]),
  gravel: pList('/audio/player/footsteps', [
    'gravel_01.wav', 'gravel_02.wav', 'gravel_03.wav', 'gravel_04.wav', 'gravel_05.wav',
    'gravel_06.wav', 'gravel_07.wav', 'gravel_08.wav', 'gravel_09.wav', 'gravel_10.wav',
  ]),
  ladderWood: pList('/audio/player/footsteps', [
    'ladder_wood_01.wav', 'ladder_wood_02.wav', 'ladder_wood_03.wav', 'ladder_wood_04.wav', 'ladder_wood_05.wav',
    'ladder_wood_06.wav', 'ladder_wood_07.wav', 'ladder_wood_08.wav', 'ladder_wood_09.wav', 'ladder_wood_10.wav',
    'ladder_wood_11.wav', 'ladder_wood_12.wav', 'ladder_wood_13.wav', 'ladder_wood_14.wav',
  ]),
  metalAuto: pList('/audio/player/footsteps', [
    'metal_auto_01.wav', 'metal_auto_02.wav', 'metal_auto_03.wav', 'metal_auto_04.wav', 'metal_auto_05.wav', 'metal_auto_06.wav',
  ]),
  metalChainlink: pList('/audio/player/footsteps', [
    'metal_chainlink_01.wav', 'metal_chainlink_02.wav', 'metal_chainlink_03.wav', 'metal_chainlink_04.wav',
    'metal_chainlink_05.wav', 'metal_chainlink_06.wav', 'metal_chainlink_07.wav', 'metal_chainlink_09.wav',
  ]),
  metalGrate: pList('/audio/player/footsteps', [
    'metal_grate_01.wav', 'metal_grate_02.wav', 'metal_grate_03.wav', 'metal_grate_04.wav', 'metal_grate_05.wav',
    'metal_grate_06.wav', 'metal_grate_07.wav', 'metal_grate_08.wav', 'metal_grate_09.wav', 'metal_grate_10.wav',
    'metal_grate_11.wav', 'metal_grate_12.wav', 'metal_grate_13.wav', 'metal_grate_14.wav', 'metal_grate_15.wav',
  ]),
  mud: pList('/audio/player/footsteps', [
    'mud_01.wav', 'mud_02.wav', 'mud_03.wav', 'mud_04.wav', 'mud_05.wav',
    'mud_06.wav', 'mud_07.wav', 'mud_08.wav', 'mud_09.wav',
  ]),
  plasticBarrel: pList('/audio/player/footsteps', [
    'plastic_barrel_01.wav', 'plastic_barrel_02.wav', 'plastic_barrel_03.wav', 'plastic_barrel_04.wav', 'plastic_barrel_05.wav',
  ]),
  puddle: pList('/audio/player/footsteps', [
    'puddle_01.wav', 'puddle_02.wav', 'puddle_03.wav', 'puddle_04.wav', 'puddle_05.wav',
    'puddle_06.wav', 'puddle_07.wav', 'puddle_08.wav', 'puddle_09.wav',
    'puddle_small_01.wav', 'puddle_small_02.wav', 'puddle_small_03.wav', 'puddle_small_04.wav',
    'puddle_small_05.wav', 'puddle_small_06.wav', 'puddle_small_07.wav',
  ]),
  rubber: pList('/audio/player/footsteps', [
    'rubber_03.wav', 'rubber_04.wav', 'rubber_05.wav', 'rubber_06.wav',
    'rubber_07.wav', 'rubber_08.wav', 'rubber_11.wav', 'rubber_12.wav',
  ]),
  waterEntry: pList('/audio/player/footsteps', [
    'water_entry_01.wav', 'water_entry_02.wav', 'water_entry_03.wav', 'water_entry_04.wav', 'water_entry_06.wav',
  ]),
  waterExit: pList('/audio/player/footsteps', [
    'water_exit_01.wav', 'water_exit_02.wav', 'water_exit_03.wav', 'water_exit_04.wav', 'water_exit_05.wav', 'water_exit_06.wav',
  ]),
  waterWade: pList('/audio/player/footsteps', [
    'water_wade_01.wav', 'water_wade_02.wav', 'water_wade_03.wav', 'water_wade_04.wav', 'water_wade_05.wav', 'water_wade_06.wav',
  ]),
  wet: pList('/audio/player/footsteps', [
    'wet_01.wav', 'wet_02.wav', 'wet_03.wav', 'wet_04.wav', 'wet_05.wav', 'wet_06.wav',
  ]),
  jumpLaunch: ['/audio/player/footsteps/jump_launch_01.wav'],
} as const;

export const LANDING_AUDIO_POOLS: Record<SurfaceMaterialType, readonly string[]> = {
  CONCRETE: ['/audio/player/footsteps/land_concrete_01.wav', '/audio/player/land.wav', '/audio/player/land2.wav', '/audio/player/land3.wav', '/audio/player/land4.wav'],
  DRYWALL: pList('/audio/player/footsteps', ['land_sand_01.wav', 'land_sand_02.wav', 'land_sand_03.wav', 'land_sand_04.wav', 'land_sand_05.wav', 'land_sand_06.wav']),
  DIRT: pList('/audio/player/footsteps', [
    'land_dirt_01.wav', 'land_dirt_02.wav', 'land_dirt_03.wav', 'land_dirt_04.wav', 'land_dirt_05.wav',
    'land_grass_01.wav', 'land_grass_02.wav', 'land_grass_03.wav', 'land_grass_04.wav', 'land_grass_05.wav',
    'land_gravel_01.wav', 'land_gravel_02.wav', 'land_gravel_03.wav', 'land_gravel_04.wav', 'land_gravel_05.wav',
    'land_mud_01.wav', 'land_mud_02.wav', 'land_mud_03.wav', 'land_mud_04.wav', 'land_mud_05.wav',
  ]),
  WOOD_THIN: pList('/audio/player/footsteps', [
    'land_cardboard_01.wav', 'land_cardboard_02.wav', 'land_cardboard_03.wav',
    'land_basket_01.wav', 'land_basket_02.wav', 'land_basket_03.wav',
    'land_carpet_01.wav', 'land_carpet_02.wav', 'land_carpet_03.wav', 'land_carpet_04.wav', 'land_carpet_05.wav',
    'land_body_01.wav', 'land_body_02.wav', 'land_body_03.wav', 'land_body_04.wav', 'land_body_05.wav', 'land_body_06.wav',
  ]),
  METAL_SHEET: pList('/audio/player/footsteps', [
    'land_metal_solid_01.wav', 'land_metal_solid_02.wav', 'land_metal_solid_03.wav', 'land_metal_solid_04.wav', 'land_metal_solid_05.wav', 'land_metal_solid_06.wav',
    'land_metal_grate_01.wav', 'land_metal_grate_02.wav', 'land_metal_grate_03.wav', 'land_metal_grate_04.wav', 'land_metal_grate_05.wav', 'land_metal_grate_06.wav',
    'land_metal_barrel_01.wav', 'land_metal_barrel_02.wav', 'land_metal_barrel_03.wav', 'land_metal_barrel_04.wav',
    'land_auto_01.wav', 'land_auto_02.wav', 'land_auto_03.wav', 'land_auto_04.wav', 'land_auto_05.wav',
  ]),
  VENT_DUCT: pList('/audio/player/footsteps', [
    'land_metal_vent_01.wav', 'land_metal_vent_02.wav', 'land_metal_vent_03.wav', 'land_metal_vent_04.wav', 'land_metal_vent_05.wav', 'land_metal_vent_06.wav',
  ]),
  GLASS: pList('/audio/player/footsteps', ['land_glass_01.wav', 'land_glass_02.wav', 'land_glass_03.wav', 'land_glass_04.wav', 'land_glass_05.wav']),
  TILE: pList('/audio/player/footsteps', [
    'land_tile_01.wav', 'land_tile_02.wav', 'land_tile_03.wav', 'land_tile_04.wav', 'land_tile_05.wav',
    'land_plastic_milkcrates_01.wav', 'land_plastic_milkcrates_02.wav', 'land_plastic_milkcrates_03.wav', 'land_plastic_milkcrates_04.wav',
    'land_rubber_01.wav', 'land_rubber_02.wav', 'land_rubber_03.wav', 'land_rubber_04.wav', 'land_rubber_05.wav', 'land_rubber_06.wav',
  ]),
  SNOW: pList('/audio/player/footsteps', ['land_snow_01.wav', 'land_snow_02.wav', 'land_snow_03.wav', 'land_snow_04.wav', 'land_snow_05.wav', 'land_snow_06.wav']),
  LADDER: ['/audio/player/footsteps/land_metal_grate_01.wav'],
};

export const TACTICAL_AUDIO_POOLS = {
  // Knives
  knifeDeploy: ['/audio/weapons/knife/knife_deploy1.wav'],
  knifeSlash: ['/audio/weapons/knife/knife_slash1.wav', '/audio/weapons/knife/knife_slash2.wav'],
  knifeStab: ['/audio/weapons/knife/knife_stab.wav'],
  knifeHitFlesh: pList('/audio/weapons/knife', [
    'knife_hit1.wav', 'knife_hit2.wav', 'knife_hit3.wav', 'knife_hit4.wav',
    'knife_hit_01.wav', 'knife_hit_02.wav', 'knife_hit_03.wav', 'knife_hit_04.wav', 'knife_hit_05.wav',
  ]),
  knifeHitWall: ['/audio/weapons/knife/knife_hitwall1.wav'],

  // HE Grenade
  heDraw: ['/audio/weapons/hegrenade/he_draw.wav'],
  heDetonate: ['/audio/weapons/hegrenade/hegrenade_detonate_02.wav', '/audio/weapons/hegrenade/hegrenade_detonate_03.wav'],
  heDistant: pList('/audio/weapons/hegrenade', ['hegrenade_distant_detonate_01.wav', 'hegrenade_distant_detonate_02.wav', 'hegrenade_distant_detonate_03.wav']),
  heBounce: ['/audio/weapons/hegrenade/he_bounce-1.wav'],

  // Flashbang
  flashDraw: ['/audio/weapons/flashbang/flashbang_draw.wav'],
  flashDetonate: ['/audio/weapons/flashbang/flashbang_explode1.wav', '/audio/weapons/flashbang/flashbang_explode2.wav'],
  flashDistant: ['/audio/weapons/flashbang/flashbang_explode1_distant.wav', '/audio/weapons/flashbang/flashbang_explode2_distant.wav'],
  flashBounce: ['/audio/weapons/flashbang/grenade_hit1.wav'],
  flashRing: ['/audio/weapons/flashbang/explosion_ring.wav', '/audio/weapons/flashbang/explosion_ring_loop.wav'],

  // Smoke Grenade
  smokeDraw: ['/audio/weapons/smokegrenade/smokegrenade_draw.wav'],
  smokeDeploy: ['/audio/weapons/smokegrenade/smoke_emit.wav'],
  smokeClear: ['/audio/weapons/smokegrenade/smoke_clear.wav'],
  smokeDistant: ['/audio/weapons/smokegrenade/sg_explode_distant.wav'],
  smokeBounce: ['/audio/weapons/smokegrenade/grenade_hit1.wav', '/audio/weapons/smokegrenade/can_01.wav', '/audio/weapons/smokegrenade/can_02.wav'],

  // Molotov
  molotovDraw: ['/audio/weapons/molotov/molotov_draw.wav'],
  molotovDetonate: pList('/audio/weapons/molotov', ['molotov_detonate_1.wav', 'molotov_detonate_2.wav', 'molotov_detonate_3.wav', 'molotov_detonate_air_01.wav']),
  molotovDistant: pList('/audio/weapons/molotov', ['molotov_detonate_1_distant.wav', 'molotov_detonate_2_distant.wav', 'molotov_detonate_3_distant.wav']),
  molotovSmash: pList('/audio/weapons/molotov', ['molotov_smash_01.wav', 'molotov_smash_02.wav', 'molotov_smash_03.wav', 'molotov_smash_04.wav']),
  molotovIgnite: pList('/audio/weapons/molotov', ['fire_ignite_1.wav', 'fire_ignite_2.wav', 'fire_ignite_4.wav', 'fire_ignite_5.wav']),
  molotovLoop: ['/audio/weapons/molotov/fire_loop_1.wav', '/audio/weapons/molotov/fire_idle_loop_1.wav', '/audio/weapons/molotov/fire_loop_fadeout_01.wav'],
  molotovExtinguish: ['/audio/weapons/molotov/molotov_extinguish.wav'],

  // Incendiary Grenade (CT)
  incDraw: ['/audio/weapons/incgrenade/inc_grenade_draw.wav'],
  incThrow: ['/audio/weapons/incgrenade/inc_grenade_throw.wav'],
  incBounce: ['/audio/weapons/incgrenade/inc_bounce.wav', '/audio/weapons/incgrenade/inc_grenade_bounce_m.wav'],
  incDetonate: pList('/audio/weapons/incgrenade', ['inc_grenade_detonate_1.wav', 'inc_grenade_detonate_2.wav', 'inc_grenade_detonate_3.wav', 'inc_grenade_detonate_air_01.wav', 'inc_grenade_pop_03.wav']),
  incDistant: pList('/audio/weapons/incgrenade', ['inc_grenade_detonate_1_distant.wav', 'inc_grenade_detonate_2_distant.wav', 'inc_grenade_detonate_3_distant.wav']),

  // Decoy Grenade
  decoyDraw: ['/audio/weapons/decoy/decoy_draw.wav'],
  decoyThrow: ['/audio/weapons/decoy/grenade_throw.wav'],

  // Shared Grenade Handling
  grenadeThrow: [
    '/audio/weapons/hegrenade/grenade_throw.wav',
    '/audio/weapons/flashbang/grenade_throw.wav',
    '/audio/weapons/smokegrenade/grenade_throw.wav',
    '/audio/weapons/molotov/grenade_throw.wav',
  ],
  grenadePinPull: [
    '/audio/weapons/hegrenade/pinpull.wav',
    '/audio/weapons/flashbang/pinpull.wav',
    '/audio/weapons/smokegrenade/pinpull.wav',
    '/audio/weapons/incgrenade/pinpull.wav',
    '/audio/weapons/decoy/pinpull.wav',
  ],
  grenadePinPullStart: [
    '/audio/weapons/hegrenade/pinpull_start.wav',
    '/audio/weapons/flashbang/pinpull_start.wav',
    '/audio/weapons/smokegrenade/pinpull_start.wav',
    '/audio/weapons/incgrenade/pinpull_start.wav',
    '/audio/weapons/decoy/pinpull_start.wav',
  ],

  // C4 & Defuse
  c4Draw: ['/audio/weapons/c4/c4_draw.wav', '/audio/weapons/c4/c4_initiate.wav', '/audio/weapons/c4/c4_click.wav'],
  c4KeyPress: pList('/audio/weapons/c4', ['key_press1.wav', 'key_press2.wav', 'key_press3.wav', 'key_press4.wav', 'key_press5.wav', 'key_press6.wav', 'key_press7.wav']),
  c4Beep: ['/audio/weapons/c4/c4_beep2.wav', '/audio/weapons/c4/c4_beep3.wav'],
  c4BeepUrgent: ['/audio/weapons/c4/c4_beep2_10sec.wav', '/audio/weapons/c4/c4_beep3_10sec.wav'],
  c4Plant: ['/audio/weapons/c4/c4_plant.wav', '/audio/weapons/c4/c4_plant_quiet.wav'],
  c4DisarmStart: ['/audio/weapons/c4/c4_disarmstart.wav'],
  c4DisarmFinish: ['/audio/weapons/c4/c4_disarmfinish.wav'],
  c4Explode: ['/audio/weapons/c4/c4_explode1.wav'],
  c4Debris: ['/audio/weapons/c4/c4_exp_deb1.wav', '/audio/weapons/c4/c4_exp_deb2.wav', '/audio/weapons/debris1.wav', '/audio/weapons/debris2.wav'],

  // Combat Impact & Hit Feedback
  headshotArmor: ['/audio/player/headshot_armor_01.wav', '/audio/player/headshot_armor_e1.wav', '/audio/player/headshot_armor_flesh.wav'],
  headshotNoArmor: pList('/audio/player', [
    'headshot_noarmor_01.wav', 'headshot_noarmor_02.wav', 'headshot_noarmor_03.wav', 'headshot_noarmor_04.wav', 'headshot_noarmor_05.wav',
  ]),
  bodyHitKevlar: pList('/audio/player', [
    'kevlar_01.wav', 'kevlar_02.wav', 'kevlar_03.wav', 'kevlar_04.wav',
    'kevlar_05.wav', 'kevlar_06.wav', 'kevlar_07.wav', 'kevlar_08.wav',
    'kevlar1.wav', 'kevlar2.wav', 'kevlar3.wav', 'kevlar4.wav', 'kevlar5.wav',
  ]),
  bodyHitFlesh: pList('/audio/player', [
    'player_damagebody_01.wav', 'player_damagebody_02.wav', 'player_damagebody_03.wav', 'player_damagebody_04.wav',
    'player_damagebody_05.wav', 'player_damagebody_06.wav', 'player_damagebody_07.wav', 'player_damagebody_08.wav',
  ]),
  killConfirm: ['/audio/player/bodyshot_kill_01.wav', '/audio/player/kill_doof_01.wav'],
  burnDamage: pList('/audio/player', ['burn_damage1.wav', 'burn_damage2.wav', 'burn_damage3.wav', 'burn_damage4.wav', 'burn_damage5.wav']),
  painMale: pList('/audio/player', ['damage1.wav', 'damage2.wav', 'damage3.wav']),
  painFemale: pList('/audio/player', ['damage_fem_01.wav', 'damage_fem_02.wav', 'damage_fem_03.wav', 'damage_fem_04.wav', 'damage_fem_05.wav', 'damage_fem_06.wav']),
  deathMale: pList('/audio/player', ['death1.wav', 'death2.wav', 'death3.wav', 'death4.wav', 'death5.wav', 'death6.wav']),
  deathFemale: pList('/audio/player', [
    'death_fem_01.wav', 'death_fem_02.wav', 'death_fem_03.wav', 'death_fem_04.wav',
    'death_fem_05.wav', 'death_fem_06.wav', 'death_fem_07.wav', 'death_fem_08.wav',
  ]),
  deathTaserMale: pList('/audio/player', [
    'death_taser_m_01.wav', 'death_taser_m_02.wav', 'death_taser_m_03.wav',
    'death_taser_m_04.wav', 'death_taser_m_05.wav', 'death_taser_m_06.wav',
  ]),
  deathTaserFemale: pList('/audio/player', [
    'death_taser_fem_01.wav', 'death_taser_fem_02.wav', 'death_taser_fem_03.wav',
    'death_taser_fem_04.wav', 'death_taser_fem_05.wav',
  ]),
  effortMale: pList('/audio/player', [
    'effort_m_01.wav', 'effort_m_02.wav', 'effort_m_03.wav', 'effort_m_05.wav', 'effort_m_06.wav', 'effort_m_07.wav',
    'effort_m_08.wav', 'effort_m_09.wav', 'effort_m_10.wav', 'effort_m_11.wav', 'effort_m_12.wav', 'effort_m_13.wav',
  ]),
  effortFemale: pList('/audio/player', [
    'effort_f_01.wav', 'effort_f_02.wav', 'effort_f_03.wav', 'effort_f_04.wav',
    'effort_f_05.wav', 'effort_f_06.wav', 'effort_f_07.wav', 'effort_f_08.wav',
  ]),
  respawn: ['/audio/player/pl_respawn.wav'],
  playerPing: ['/audio/player/playerping.wav'],
  tauntClap: ['/audio/player/taunt_clap_01.wav'],
  geiger: ['/audio/player/geiger1.wav', '/audio/player/geiger2.wav', '/audio/player/geiger3.wav'],
  waterWadeLegacy: ['/audio/player/pl_wade1.wav', '/audio/player/pl_wade2.wav', '/audio/player/water/pl_wade1.wav', '/audio/player/water/pl_wade2.wav'],

  // Shells, Ammo, Weapon Handling & Ballistic Flybys
  shellClink: ['/audio/player/pl_shell1.wav', '/audio/player/pl_shell2.wav', '/audio/player/pl_shell3.wav'],
  shotgunShellClink: ['/audio/weapons/fx/tink/shotgun_shell1.wav', '/audio/weapons/fx/tink/shotgun_shell2.wav', '/audio/weapons/fx/tink/shotgun_shell3.wav'],
  dryFireRifle: ['/audio/weapons/clipempty_rifle.wav'],
  dryFirePistol: ['/audio/weapons/clipempty_pistol.wav'],
  lowAmmo: ['/audio/weapons/lowammo_01.wav'],
  fireModeSwitch: ['/audio/weapons/auto_semiauto_switch_01.wav', '/audio/weapons/auto_semiauto_switch_02.wav', '/audio/weapons/auto_semiauto_switch_03.wav'],
  partyHorn: ['/audio/weapons/party_horn_01.wav'],
  weaponPickup: ['/audio/weapons/movement1.wav', '/audio/weapons/movement2.wav', '/audio/weapons/movement3.wav'],
  ricochet: pList('/audio/weapons/fx/rics', [
    'bullet_ric_01.wav', 'bullet_ric_02.wav', 'bullet_ric_03.wav', 'bullet_ric_04.wav',
    'bullet_ric_05.wav', 'bullet_ric_06.wav', 'legacy_ric_conc-1.wav', 'legacy_ric_conc-2.wav',
    'ric3.wav', 'ric4.wav', 'ric5.wav',
  ]),
  bulletWhiz: pList('/audio/weapons/fx/nearmiss', [
    'bulletby_supersonic_crack_01.wav', 'bulletby_supersonic_crack_02.wav', 'bulletby_supersonic_crack_03.wav',
    'bulletby_supersonic_crack_04.wav', 'bulletby_supersonic_crack_05.wav', 'bulletby_supersonic_crack_06.wav',
    'bulletby_supersonic_crack_07.wav',
    'bulletby_supersonic_tail_01.wav', 'bulletby_supersonic_tail_02.wav', 'bulletby_supersonic_tail_03.wav',
    'bulletby_supersonic_tail_04.wav', 'bulletby_supersonic_tail_05.wav', 'bulletby_supersonic_tail_06.wav',
    'bulletby_supersonic_tail_07.wav', 'bulletby_supersonic_tail_08.wav', 'bulletby_supersonic_tail_09.wav',
    'bulletby_subsonic_01.wav', 'bulletby_subsonic_02.wav', 'bulletby_subsonic_03.wav', 'bulletby_subsonic_04.wav',
    'bulletby_subsonic_05.wav', 'bulletby_subsonic_06.wav', 'bulletby_subsonic_07.wav',
    'bulletltor01.wav', 'bulletltor06.wav', 'bulletltor07.wav', 'bulletltor08.wav',
    'bulletltor09.wav', 'bulletltor10.wav', 'bulletltor11.wav', 'bulletltor13.wav', 'bulletltor14.wav',
  ]),

  // Spray, Seasonal & Ambient Props
  spray: pList('/audio/player/halloween', ['spray_01.wav', 'spray_02.wav', 'spray_03.wav', 'spray_04.wav']),
  sprayShake: pList('/audio/player/halloween', ['shake_01.wav', 'shake_02.wav', 'shake_03.wav', 'shake_04.wav']),
  halloweenFx: pList('/audio/player/halloween', [
    'ghost_impact_c_01.wav', 'ghost_impact_c_02.wav', 'ghost_impact_c_03.wav', 'ghost_impact_c_04.wav',
    'ghost_swish_c_03.wav', 'ghost_swish_c_04.wav', 'ghostmode_loop.wav', 'ghostmode_on.wav',
    'swish_01.wav', 'swish_02.wav',
  ]),
  winterFx: pList('/audio/player/winter', [
    'snowball_equip_01.wav', 'snowball_equip_02.wav', 'snowball_equip_03.wav',
    'snowball_hit_01.wav', 'snowball_hit_02.wav', 'snowball_hit_03.wav', 'snowball_hit_04.wav',
    'snowball_pickup_01.wav', 'snowball_pickup_02.wav', 'snowball_pickup_03.wav',
    'snowball_throw_02.wav', 'snowball_throw_03.wav', 'snowball_throw_04.wav',
  ]),

  // Legacy Studio MP3 Fallbacks (root /audio/*.mp3)
  legacyStudioMp3: [
    '/audio/ak47_shot.mp3',
    '/audio/awp_shot.mp3',
    '/audio/c4_beep.mp3',
    '/audio/deagle_shot.mp3',
    '/audio/glock18_shot.mp3',
    '/audio/headshot_dink.mp3',
    '/audio/knife_draw.mp3',
    '/audio/low_ammo_click.mp3',
    '/audio/m4_suppressed.mp3',
    '/audio/m4a4_shot.mp3',
    '/audio/mp9_shot.mp3',
    '/audio/usps_shot.mp3',
  ],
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
 * Returns every unique audio path referenced across the catalog (used by Vitest 100% coverage checks).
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
      w.clipHit,
      w.boltRack,
      w.zoomIn,
      w.zoomOut,
      w.silencerOn,
      w.silencerOff,
      w.silencerScrew,
      w.inspectFx,
      w.specialFx,
    ]) {
      if (arr) {
        for (const p of arr) set.add(p);
      }
    }
  }
  for (const k of Object.values(KNIFE_AUDIO_FAMILIES)) {
    for (const arr of [k.deploy, k.inspect, k.attack]) {
      for (const p of arr) set.add(p);
    }
  }
  for (const pool of Object.values(FOOTSTEP_AUDIO_POOLS)) {
    for (const p of pool) set.add(p);
  }
  for (const pool of Object.values(EXTENDED_FOOTSTEP_POOLS)) {
    for (const p of pool) set.add(p);
  }
  for (const pool of Object.values(LANDING_AUDIO_POOLS)) {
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
