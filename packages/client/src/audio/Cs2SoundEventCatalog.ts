/**
 * Canonical Valve `schalkburger/cs2-sounds` event index paired with GARAM's local
 * `.mp3` / `.ogg` (and surface fallback) clips in `packages/client/public/audio/`
 * and `packages/assets/public/audio/` (`/cs2go-assets/audio/`).
 */

export type Cs2SoundCategory = 'weapon' | 'c4' | 'footstep' | 'grenade' | 'radio_ui';

export interface Cs2SoundEventEntry {
  readonly eventId: string;
  readonly category: Cs2SoundCategory;
  readonly clips: readonly string[];
  readonly spatial: boolean;
  readonly protectedVoice?: boolean;
}

export const CS2_SOUND_EVENT_CATALOG = {
  weapon: {
    fire: {
      ak47: ['/audio/ak47_shot.mp3', '/cs2go-assets/audio/ak47-1.ogg'],
      m4a1_s: ['/audio/m4_suppressed.mp3', '/cs2go-assets/audio/m4a1-1.ogg'],
      m4a4: ['/audio/m4a4_shot.mp3', '/cs2go-assets/audio/m4a1-1-single.ogg'],
      awp: ['/audio/awp_shot.mp3', '/cs2go-assets/audio/awp1.ogg'],
      deagle: ['/audio/deagle_shot.mp3', '/cs2go-assets/audio/deagle-1.ogg'],
      glock18: ['/audio/glock18_shot.mp3', '/cs2go-assets/audio/glock18-1.ogg'],
      usps: ['/audio/usps_shot.mp3'],
      mp9: ['/audio/mp9_shot.mp3', '/cs2go-assets/audio/mp9-1.ogg'],
    },
    reload: {
      ak47: [
        '/cs2go-assets/audio/ak47_clipout.ogg',
        '/cs2go-assets/audio/ak47_clipin.ogg',
        '/cs2go-assets/audio/ak47_boltpull.ogg',
      ],
      m4a1_s: [
        '/cs2go-assets/audio/m4a1_clipout.ogg',
        '/cs2go-assets/audio/m4a1_clipin.ogg',
        '/cs2go-assets/audio/m4a1_silencer_boltback.ogg',
      ],
      awp: [
        '/cs2go-assets/audio/awp_clipout.ogg',
        '/cs2go-assets/audio/awp_clipin.ogg',
        '/cs2go-assets/audio/awp_boltback.ogg',
      ],
      deagle: ['/cs2go-assets/audio/de_clipout.ogg', '/cs2go-assets/audio/de_clipin.ogg'],
      glock18: ['/cs2go-assets/audio/glock_clipout.ogg', '/cs2go-assets/audio/glock_clipin.ogg'],
    },
    dryfire: {
      rifle: ['/audio/low_ammo_click.mp3', '/audio/weapons/clipempty_rifle.wav'],
      pistol: ['/audio/low_ammo_click.mp3', '/audio/weapons/clipempty_pistol.wav'],
    },
  },
  c4: {
    plant: ['/audio/cs2go/bomb-plant.ogg', '/audio/cs2go/bomb-initiate.ogg'],
    beep_a: ['/audio/cs2go/bomb-beep.ogg', '/audio/c4_beep.mp3'],
    beep_b: ['/audio/cs2go/bomb-beep-fast.ogg', '/audio/c4_beep.mp3'],
    defuse: ['/audio/cs2go/bomb-defuse-start.ogg', '/audio/cs2go/bomb-defuse.ogg'],
    explode: ['/audio/cs2go/bomb-explode.ogg'],
  },
  footsteps: {
    concrete: [
      '/audio/cs2go/step-concrete-1.ogg',
      '/audio/cs2go/step-concrete-2.ogg',
      '/audio/cs2go/step-concrete-3.ogg',
      '/audio/cs2go/step-concrete-4.ogg',
    ],
    sand: [
      '/audio/cs2go/step-sand-1.ogg',
      '/audio/cs2go/step-sand-2.ogg',
      '/audio/cs2go/step-sand-3.ogg',
      '/audio/cs2go/step-sand-4.ogg',
    ],
    wood: [
      '/audio/player/footsteps/wood_01.wav',
      '/audio/player/footsteps/wood_02.wav',
      '/audio/cs2go/map-break-wood.ogg',
    ],
    metal: [
      '/audio/player/footsteps/metal_solid_35.wav',
      '/audio/player/footsteps/metal_solid_36.wav',
      '/audio/cs2go/map-break-metal.ogg',
    ],
    vent: [
      '/audio/player/footsteps/metal_vent_01.wav',
      '/audio/player/footsteps/metal_vent_02.wav',
    ],
    water: [
      '/audio/player/footsteps/water_wade_01.wav',
      '/audio/player/footsteps/puddle_01.wav',
    ],
  },
  grenades: {
    flash: [
      '/cs2go-assets/audio/utility-flash-draw.ogg',
      '/cs2go-assets/audio/utility-flash-pin.ogg',
      '/cs2go-assets/audio/utility-flash-throw.ogg',
      '/cs2go-assets/audio/utility-flash-bounce.ogg',
      '/cs2go-assets/audio/utility-flash-explode.ogg',
    ],
    smoke: [
      '/cs2go-assets/audio/utility-smoke-draw.ogg',
      '/cs2go-assets/audio/utility-smoke-pin.ogg',
      '/cs2go-assets/audio/utility-smoke-throw.ogg',
      '/cs2go-assets/audio/utility-smoke-bounce.ogg',
      '/cs2go-assets/audio/utility-smoke-explode.ogg',
    ],
    he: [
      '/cs2go-assets/audio/utility-he-draw.ogg',
      '/cs2go-assets/audio/utility-he-pin.ogg',
      '/cs2go-assets/audio/utility-he-throw.ogg',
      '/cs2go-assets/audio/utility-he-bounce.ogg',
      '/cs2go-assets/audio/utility-he-explode.ogg',
    ],
    molotov: [
      '/cs2go-assets/audio/utility-molotov-draw.ogg',
      '/cs2go-assets/audio/utility-molotov-pin.ogg',
      '/cs2go-assets/audio/utility-molotov-throw.ogg',
      '/cs2go-assets/audio/utility-molotov-bounce.ogg',
      '/cs2go-assets/audio/utility-molotov-explode.ogg',
    ],
  },
  radio_ui: {
    radio: ['/audio/cs2go/ui-radio.ogg', '/audio/cs2go/ui-go.ogg'],
    ui_click: ['/audio/cs2go/ui-confirm.ogg', '/audio/cs2go/ui-change.ogg'],
    ui_buy: ['/audio/cs2go/ui-buy-hover.ogg', '/audio/cs2go/ui-buy-select.ogg'],
    ui_menu: [
      '/audio/cs2go/ui-play.ogg',
      '/audio/cs2go/ui-settings.ogg',
      '/audio/cs2go/ui-inventory.ogg',
      '/audio/cs2go/ui-quit.ogg',
    ],
  },
} as const;

export const CS2_CANONICAL_SOUND_EVENTS: Record<string, Cs2SoundEventEntry> = {
  'Weapon_AK47.Single': {
    eventId: 'Weapon_AK47.Single',
    category: 'weapon',
    clips: CS2_SOUND_EVENT_CATALOG.weapon.fire.ak47,
    spatial: true,
  },
  'Weapon_M4A1.Silenced': {
    eventId: 'Weapon_M4A1.Silenced',
    category: 'weapon',
    clips: CS2_SOUND_EVENT_CATALOG.weapon.fire.m4a1_s,
    spatial: true,
  },
  'Weapon_AWP.Single': {
    eventId: 'Weapon_AWP.Single',
    category: 'weapon',
    clips: CS2_SOUND_EVENT_CATALOG.weapon.fire.awp,
    spatial: true,
  },
  'Weapon_DEagle.Single': {
    eventId: 'Weapon_DEagle.Single',
    category: 'weapon',
    clips: CS2_SOUND_EVENT_CATALOG.weapon.fire.deagle,
    spatial: true,
  },
  'Weapon_AK47.Reload': {
    eventId: 'Weapon_AK47.Reload',
    category: 'weapon',
    clips: CS2_SOUND_EVENT_CATALOG.weapon.reload.ak47,
    spatial: true,
  },
  'Weapon_Rifle.DryFire': {
    eventId: 'Weapon_Rifle.DryFire',
    category: 'weapon',
    clips: CS2_SOUND_EVENT_CATALOG.weapon.dryfire.rifle,
    spatial: false,
  },
  'C4.Plant': {
    eventId: 'C4.Plant',
    category: 'c4',
    clips: CS2_SOUND_EVENT_CATALOG.c4.plant,
    spatial: true,
    protectedVoice: true,
  },
  'C4.BeepA': {
    eventId: 'C4.BeepA',
    category: 'c4',
    clips: CS2_SOUND_EVENT_CATALOG.c4.beep_a,
    spatial: true,
    protectedVoice: true,
  },
  'C4.BeepB': {
    eventId: 'C4.BeepB',
    category: 'c4',
    clips: CS2_SOUND_EVENT_CATALOG.c4.beep_b,
    spatial: true,
    protectedVoice: true,
  },
  'C4.Defuse': {
    eventId: 'C4.Defuse',
    category: 'c4',
    clips: CS2_SOUND_EVENT_CATALOG.c4.defuse,
    spatial: true,
    protectedVoice: true,
  },
  'C4.Explode': {
    eventId: 'C4.Explode',
    category: 'c4',
    clips: CS2_SOUND_EVENT_CATALOG.c4.explode,
    spatial: true,
    protectedVoice: true,
  },
  'Step.Concrete': {
    eventId: 'Step.Concrete',
    category: 'footstep',
    clips: CS2_SOUND_EVENT_CATALOG.footsteps.concrete,
    spatial: true,
  },
  'Step.Sand': {
    eventId: 'Step.Sand',
    category: 'footstep',
    clips: CS2_SOUND_EVENT_CATALOG.footsteps.sand,
    spatial: true,
  },
  'Step.Wood': {
    eventId: 'Step.Wood',
    category: 'footstep',
    clips: CS2_SOUND_EVENT_CATALOG.footsteps.wood,
    spatial: true,
  },
  'Step.Metal': {
    eventId: 'Step.Metal',
    category: 'footstep',
    clips: CS2_SOUND_EVENT_CATALOG.footsteps.metal,
    spatial: true,
  },
  'Step.Vent': {
    eventId: 'Step.Vent',
    category: 'footstep',
    clips: CS2_SOUND_EVENT_CATALOG.footsteps.vent,
    spatial: true,
  },
  'Step.Water': {
    eventId: 'Step.Water',
    category: 'footstep',
    clips: CS2_SOUND_EVENT_CATALOG.footsteps.water,
    spatial: true,
  },
  'Flashbang.Explode': {
    eventId: 'Flashbang.Explode',
    category: 'grenade',
    clips: CS2_SOUND_EVENT_CATALOG.grenades.flash,
    spatial: true,
  },
  'SmokeGrenade.Emit': {
    eventId: 'SmokeGrenade.Emit',
    category: 'grenade',
    clips: CS2_SOUND_EVENT_CATALOG.grenades.smoke,
    spatial: true,
  },
  'HEGrenade.Detonate': {
    eventId: 'HEGrenade.Detonate',
    category: 'grenade',
    clips: CS2_SOUND_EVENT_CATALOG.grenades.he,
    spatial: true,
  },
  'Molotov.Detonate': {
    eventId: 'Molotov.Detonate',
    category: 'grenade',
    clips: CS2_SOUND_EVENT_CATALOG.grenades.molotov,
    spatial: true,
  },
  'UI.Radio': {
    eventId: 'UI.Radio',
    category: 'radio_ui',
    clips: CS2_SOUND_EVENT_CATALOG.radio_ui.radio,
    spatial: false,
  },
  'UI.BuySelect': {
    eventId: 'UI.BuySelect',
    category: 'radio_ui',
    clips: CS2_SOUND_EVENT_CATALOG.radio_ui.ui_buy,
    spatial: false,
  },
};

export function resolveCs2SoundEvent(eventId: string): Cs2SoundEventEntry | undefined {
  return CS2_CANONICAL_SOUND_EVENTS[eventId];
}
