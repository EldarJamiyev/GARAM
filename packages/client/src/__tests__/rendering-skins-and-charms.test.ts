import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { sanitizeSkinSelection, sanitizeNameTag } from '../render/SkinBaker.js';
import { applyPlayerContrastBoost } from '../render/OperatorRig.js';
import {
  createCharmPendulumState,
  stepWeaponCharmPendulum,
} from '../viewmodel/WeaponCharmPendulum.js';
import {
  isLowerRadarDeck,
  computeRadarAltitudeChevron,
} from '../ui/RadarRenderer.js';

describe('CS2 Rendering Contrast, 5-Slot Free Stickers, Name Tags, Charms & Multi-Deck Radar', () => {
  it('sanitizes 5-slot free-placement stickers, scrape wear, and 20-char custom Name Tags', () => {
    expect(sanitizeNameTag('  SOVEREIGN_AWP_CLUTCH_999  ')).toBe('SOVEREIGN_AWP_CLUTCH');

    const sel = sanitizeSkinSelection({
      id: 'garam_crimson_asiimov',
      wear: 0.12,
      seed: 441,
      nameTag: 'ACE MACHINE 1V5',
      stickers: [
        { slot: 0, stickerId: 'navi_holo', u: 0.22, v: 0.48, rotationDeg: -15, scale: 1.1, scrape: 0.25 },
        { slot: 0, stickerId: 'duplicate_slot', u: 0.5, v: 0.5, rotationDeg: 0, scrape: 0 },
        { slot: 4, stickerId: 'faze_foil', u: 1.4, v: -0.3, rotationDeg: 240, scale: 3.0, scrape: 1.5 },
      ],
    });

    expect(sel.nameTag).toBe('ACE MACHINE 1V5');
    expect(sel.stickers?.length).toBe(2);
    expect(sel.stickers?.[0]).toMatchObject({ slot: 0, stickerId: 'navi_holo', scrape: 0.25 });
    expect(sel.stickers?.[1]).toMatchObject({
      slot: 4,
      stickerId: 'faze_foil',
      u: 1,
      v: 0,
      rotationDeg: 180,
      scale: 1.6,
      scrape: 1,
    });
  });

  it('swings weapon charm pendulum on viewmodel impulse and settles to rest cleanly', () => {
    const st = createCharmPendulumState();
    stepWeaponCharmPendulum(st, 0.016, 1.8, 0.2, -1.2);
    expect(Math.hypot(st.angleX, st.angleZ)).toBeGreaterThan(0.001);

    for (let i = 0; i < 180; i++) {
      stepWeaponCharmPendulum(st, 0.016, 0, 0, 0);
    }
    expect(Math.abs(st.angleX)).toBeLessThan(0.01);
    expect(Math.abs(st.angleZ)).toBeLessThan(0.01);
  });

  it('attaches deterministic CS2 player contrast boost shader hook', () => {
    const mat = new THREE.MeshStandardMaterial();
    applyPlayerContrastBoost(mat, true);
    expect(mat.customProgramCacheKey()).toBe('cs2_contrast_1');
    const mockShader = { fragmentShader: 'void main() {\n#include <opaque_fragment>\n}' } as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer);
    expect(mockShader.fragmentShader).toContain('cs2Rim');

    applyPlayerContrastBoost(mat, false);
    expect(mat.customProgramCacheKey()).toBe('cs2_contrast_0');
    mat.dispose();
  });

  it('switches multi-layer radar decks and computes CS2 elevation chevrons', () => {
    expect(isLowerRadarDeck('de_nuke', -4.5)).toBe(true);
    expect(isLowerRadarDeck('de_nuke', 0.0)).toBe(false);
    expect(isLowerRadarDeck('de_vertigo', 248.0)).toBe(true);
    expect(isLowerRadarDeck('de_anubis', -1.8)).toBe(true);
    expect(isLowerRadarDeck('de_anubis', 0.0)).toBe(false);

    expect(computeRadarAltitudeChevron(4.2, 0.0)).toBe('up');
    expect(computeRadarAltitudeChevron(-3.5, 0.0)).toBe('down');
    expect(computeRadarAltitudeChevron(1.0, 0.0)).toBe('level');
  });
});
