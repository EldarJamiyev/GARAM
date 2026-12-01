export interface CsgoWeaponIconSpec {
  key: string;
  file: string;
  width: number;
  height: number;
  isKukriInline?: boolean;
}

const CSGO_ICON_BASE_PATH = '/csgo-icons/weapons';

const RAW_ICON_FILES: Record<string, { file: string; width: number; height: number }> = {
  // Rifles, Snipers & Machine Guns
  ak47: { file: 'ak47.svg', width: 678, height: 222 },
  aug: { file: 'aug.svg', width: 454, height: 222 },
  awp: { file: 'awp.svg', width: 696, height: 222 },
  famas: { file: 'famas.svg', width: 516, height: 222 },
  g3sg1: { file: 'g3sg1.svg', width: 665, height: 222 },
  galilar: { file: 'galilar.svg', width: 594, height: 222 },
  m249: { file: 'm249.svg', width: 659, height: 222 },
  m4a1: { file: 'm4a1.svg', width: 599, height: 222 },
  m4a1_silencer: { file: 'm4a1_silencer.svg', width: 660, height: 222 },
  m4a1_silencer_off: { file: 'm4a1_silencer_off.svg', width: 660, height: 222 },
  negev: { file: 'negev.svg', width: 680, height: 222 },
  scar20: { file: 'scar20.svg', width: 678, height: 222 },
  sg556: { file: 'sg556.svg', width: 592, height: 222 },
  ssg08: { file: 'ssg08.svg', width: 669, height: 222 },

  // SMGs
  bizon: { file: 'bizon.svg', width: 594, height: 222 },
  mac10: { file: 'mac10.svg', width: 318, height: 222 },
  mp5sd: { file: 'mp5sd.svg', width: 474, height: 222 },
  mp7: { file: 'mp7.svg', width: 332, height: 222 },
  mp9: { file: 'mp9.svg', width: 431, height: 222 },
  p90: { file: 'p90.svg', width: 445, height: 222 },
  ump45: { file: 'ump45.svg', width: 406, height: 222 },

  // Shotguns
  mag7: { file: 'mag7.svg', width: 445, height: 222 },
  nova: { file: 'nova.svg', width: 662, height: 222 },
  sawedoff: { file: 'sawedoff.svg', width: 593, height: 189 },
  xm1014: { file: 'xm1014.svg', width: 673, height: 222 },

  // Pistols
  cz75a: { file: 'cz75a.svg', width: 196, height: 171 },
  deagle: { file: 'deagle.svg', width: 262, height: 165 },
  elite: { file: 'elite.svg', width: 240, height: 156 },
  fiveseven: { file: 'fiveseven.svg', width: 204, height: 160 },
  glock: { file: 'glock.svg', width: 237, height: 164 },
  hkp2000: { file: 'hkp2000.svg', width: 198, height: 145 },
  p250: { file: 'p250.svg', width: 204, height: 150 },
  revolver: { file: 'revolver.svg', width: 266, height: 177 },
  tec9: { file: 'tec9.svg', width: 208, height: 171 },
  usp_silencer: { file: 'usp_silencer.svg', width: 316, height: 154 },
  usp_silencer_off: { file: 'usp_silencer_off.svg', width: 316, height: 154 },

  // Equipment, Bomb & Grenades
  taser: { file: 'taser.svg', width: 249, height: 179 },
  c4: { file: 'c4.svg', width: 256, height: 256 },
  flashbang: { file: 'flashbang.svg', width: 28.464, height: 33.622 },
  hegrenade: { file: 'hegrenade.svg', width: 14.98, height: 19.683 },
  smokegrenade: { file: 'smokegrenade.svg', width: 10.501, height: 24.026 },
  molotov: { file: 'molotov.svg', width: 100, height: 130 },
  incgrenade: { file: 'incgrenade.svg', width: 100, height: 130 },
  decoy: { file: 'decoy.svg', width: 108, height: 143 },
  inferno: { file: 'inferno.svg', width: 100, height: 130 },
  world: { file: 'world.svg', width: 52, height: 32 },
  trigger_hurt: { file: 'trigger_hurt.svg', width: 52, height: 32 },

  // Knives (all CS:GO / CS2 icon pack silhouettes)
  knife: { file: 'knife.svg', width: 437, height: 131 },
  knife_t: { file: 'knife_t.svg', width: 449, height: 118 },
  knife_bayonet: { file: 'knife_bayonet.svg', width: 445, height: 119 },
  knife_butterfly: { file: 'knife_butterfly.svg', width: 441, height: 114 },
  knife_canis: { file: 'knife_canis.svg', width: 434, height: 109 },
  knife_cord: { file: 'knife_cord.svg', width: 447, height: 89 },
  knife_css: { file: 'knife_css.svg', width: 442, height: 105 },
  knife_falchion: { file: 'knife_falchion.svg', width: 419, height: 123 },
  knife_flip: { file: 'knife_flip.svg', width: 431, height: 110 },
  knife_gut: { file: 'knife_gut.svg', width: 417, height: 116 },
  knife_gypsy_jackknife: { file: 'knife_gypsy_jackknife.svg', width: 426, height: 114 },
  knife_karambit: { file: 'knife_karambit.svg', width: 360, height: 150 },
  knife_m9_bayonet: { file: 'knife_m9_bayonet.svg', width: 446, height: 141 },
  knife_outdoor: { file: 'knife_outdoor.svg', width: 423, height: 116 },
  knife_push: { file: 'knife_push.svg', width: 400, height: 148 },
  knife_skeleton: { file: 'knife_skeleton.svg', width: 439, height: 127 },
  knife_stiletto: { file: 'knife_stiletto.svg', width: 422, height: 83 },
  knife_survival_bowie: { file: 'knife_survival_bowie.svg', width: 452, height: 112 },
  knife_tactical: { file: 'knife_tactical.svg', width: 437, height: 138 },
  knife_ursus: { file: 'knife_ursus.svg', width: 450, height: 106 },
  knife_widowmaker: { file: 'knife_widowmaker.svg', width: 367, height: 156 },
};

const ID_TO_ICON_KEY: Record<string, string> = {
  // GARAM Firearm IDs (all 34) + aliases
  'garam-47': 'ak47',
  'ak-47': 'ak47',
  ak47: 'ak47',
  'vanguard-m4': 'm4a1_silencer',
  'm4a1-s': 'm4a1_silencer',
  m4a1s: 'm4a1_silencer',
  'm4a1-s-off': 'm4a1_silencer_off',
  m4a4: 'm4a1',
  'clarion-famas': 'famas',
  famas: 'famas',
  'defender-galil': 'galilar',
  'galil-ar': 'galilar',
  galilar: 'galilar',
  aug: 'aug',
  sg553: 'sg556',
  'sg-553': 'sg556',
  sg556: 'sg556',
  'schmidt-scout': 'ssg08',
  'ssg-08': 'ssg08',
  ssg08: 'ssg08',
  'sovereign-awp': 'awp',
  awp: 'awp',
  scar20: 'scar20',
  'scar-20': 'scar20',
  g3sg1: 'g3sg1',
  m249: 'm249',
  negev: 'negev',
  mp9: 'mp9',
  'mp5-navy': 'mp5sd',
  'mp5-sd': 'mp5sd',
  mp5sd: 'mp5sd',
  p90: 'p90',
  mac10: 'mac10',
  'mac-10': 'mac10',
  mp7: 'mp7',
  ump45: 'ump45',
  'ump-45': 'ump45',
  'pp-bizon': 'bizon',
  bizon: 'bizon',
  'leone-m3': 'nova',
  nova: 'nova',
  xm1014: 'xm1014',
  mag7: 'mag7',
  'mag-7': 'mag7',
  sawedoff: 'sawedoff',
  'sawed-off': 'sawedoff',
  'usp-s': 'usp_silencer',
  usp: 'usp_silencer',
  'usp-s-off': 'usp_silencer_off',
  'glock-18': 'glock',
  glock18: 'glock',
  glock: 'glock',
  p2000: 'hkp2000',
  hkp2000: 'hkp2000',
  p250: 'p250',
  'dual-elites': 'elite',
  dual_berettas: 'elite',
  elite: 'elite',
  fiveseven: 'fiveseven',
  'five-seven': 'fiveseven',
  tec9: 'tec9',
  'tec-9': 'tec9',
  cz75a: 'cz75a',
  'cz75-auto': 'cz75a',
  'desert-eagle': 'deagle',
  deagle: 'deagle',
  'r8-revolver': 'revolver',
  revolver: 'revolver',

  // Equipment, Bomb & Grenades
  'zeus-x27': 'taser',
  zeus: 'taser',
  taser: 'taser',
  c4: 'c4',
  'pulse-core': 'c4',
  flashbang: 'flashbang',
  flash: 'flashbang',
  'smoke-grenade': 'smokegrenade',
  smoke: 'smokegrenade',
  smokegrenade: 'smokegrenade',
  'he-grenade': 'hegrenade',
  he: 'hegrenade',
  hegrenade: 'hegrenade',
  molotov: 'molotov',
  incendiary: 'incgrenade',
  incgrenade: 'incgrenade',
  decoy: 'decoy',
  inferno: 'inferno',
  world: 'world',
  trigger_hurt: 'trigger_hurt',

  // All 22 Kutuza Knife IDs + common aliases
  karambit: 'knife_karambit',
  'garam-karambit': 'knife_karambit',
  butterfly: 'knife_butterfly',
  'butterfly-knife': 'knife_butterfly',
  m9_bayonet: 'knife_m9_bayonet',
  'm9-bayonet': 'knife_m9_bayonet',
  bayonet: 'knife_bayonet',
  talon: 'knife_widowmaker',
  'talon-knife': 'knife_widowmaker',
  widowmaker: 'knife_widowmaker',
  skeleton: 'knife_skeleton',
  'skeleton-knife': 'knife_skeleton',
  stiletto: 'knife_stiletto',
  'stiletto-knife': 'knife_stiletto',
  ursus: 'knife_ursus',
  'ursus-knife': 'knife_ursus',
  bowie: 'knife_survival_bowie',
  'bowie-knife': 'knife_survival_bowie',
  falchion: 'knife_falchion',
  'falchion-knife': 'knife_falchion',
  flip: 'knife_flip',
  'flip-knife': 'knife_flip',
  gut: 'knife_gut',
  'gut-knife': 'knife_gut',
  classic: 'knife_css',
  'classic-knife': 'knife_css',
  navaja: 'knife_gypsy_jackknife',
  'navaja-knife': 'knife_gypsy_jackknife',
  nomad: 'knife_outdoor',
  'nomad-knife': 'knife_outdoor',
  paracord: 'knife_cord',
  'paracord-knife': 'knife_cord',
  shadow_daggers: 'knife_push',
  'shadow-daggers': 'knife_push',
  survival: 'knife_canis',
  'survival-knife': 'knife_canis',
  tactical: 'knife_tactical',
  huntsman: 'knife_tactical',
  'huntsman-knife': 'knife_tactical',
  ct_default: 'knife',
  default_ct: 'knife',
  t_default: 'knife_t',
  default_t: 'knife_t',
  knife: 'knife',
};

function escapeAttr(val: string): string {
  return val.replace(/[&<>'"]/g, (ch) =>
    ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    })[ch] ?? ch
  );
}

export function resolveCsgoWeaponIconSpec(id: string): CsgoWeaponIconSpec | null {
  const norm = (id || '').trim().toLowerCase();
  if (!norm) return null;

  if (norm === 'kukri' || norm === 'kukri-knife' || norm === 'knife_kukri') {
    return {
      key: 'knife_kukri',
      file: 'knife_survival_bowie.svg',
      width: 430,
      height: 128,
      isKukriInline: true,
    };
  }

  const mappedKey = ID_TO_ICON_KEY[norm] ?? norm;
  const raw = RAW_ICON_FILES[mappedKey];
  if (!raw) return null;

  return {
    key: mappedKey,
    file: raw.file,
    width: raw.width,
    height: raw.height,
  };
}

export function hasCsgoWeaponIcon(id: string): boolean {
  return resolveCsgoWeaponIconSpec(id) !== null;
}

export function getCsgoWeaponIconUrl(id: string): string | null {
  const spec = resolveCsgoWeaponIconSpec(id);
  if (!spec || spec.isKukriInline) return null;
  return `${CSGO_ICON_BASE_PATH}/${spec.file}`;
}

export function renderCsgoWeaponIconHtml(
  id: string,
  extraClass = '',
  title?: string
): string {
  const spec = resolveCsgoWeaponIconSpec(id);
  if (!spec) return '';

  const cls = extraClass ? `csgo-weapon-icon ${extraClass}` : 'csgo-weapon-icon';
  const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';

  if (spec.isKukriInline) {
    return (
      `<svg class="${cls} csgo-weapon-kukri" viewBox="0 0 430 128" data-weapon-icon="knife_kukri" fill="currentColor" aria-hidden="true">` +
      `<path d="M18 76c20-16 42-22 68-22 14 0 26 4 36 8l12 4v18c-16-2-28 2-46 11-18 8-40 15-64 11l-6-30zm116-12c38-6 78-4 118 4 46 9 94 2 154-28-22 34-62 56-108 62-48 6-98-4-164-20V64z"/>` +
      `</svg>`
    );
  }

  const url = `${CSGO_ICON_BASE_PATH}/${spec.file}`;
  const ratio = (spec.width / spec.height).toFixed(4);
  return (
    `<span class="${cls}" data-weapon-icon="${escapeAttr(spec.key)}" data-icon-src="${url}"` +
    `${titleAttr} style="--csgo-icon:url('${url}');--csgo-aspect:${spec.width} / ${spec.height};--csgo-ratio:${ratio};" aria-hidden="true"></span>`
  );
}

export function getAllMappedCsgoIconSpecs(): readonly CsgoWeaponIconSpec[] {
  return Object.entries(RAW_ICON_FILES).map(([key, spec]) => ({
    key,
    file: spec.file,
    width: spec.width,
    height: spec.height,
  }));
}
