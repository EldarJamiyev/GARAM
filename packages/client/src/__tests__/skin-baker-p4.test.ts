import { describe, it, expect, beforeEach } from 'vitest';
import {
  SkinBaker,
  parkMillerStream,
  wearConditionLabel,
  sanitizeSkinSelection,
  SKIN_RARITY_COLORS,
} from '../render/SkinBaker.js';
import { SettingsStore } from '../core/SettingsStore.js';

describe('P4: SkinBaker (WGSL / WebGL2 Procedural Fallback, Wear Float & Pattern Seed)', () => {
  beforeEach(() => {
    // Ensure deterministic cache testing
  });

  it('evaluates Park-Miller pattern RNG & CS2 wear condition tiers accurately', () => {
    const a = parkMillerStream(42);
    const b = parkMillerStream(42);
    const c = parkMillerStream(99);
    expect(a()).toBeCloseTo(b(), 8);
    expect(a()).not.toBeCloseTo(c(), 4);

    expect(wearConditionLabel(0.02)).toBe('Factory New');
    expect(wearConditionLabel(0.11)).toBe('Minimal Wear');
    expect(wearConditionLabel(0.24)).toBe('Field-Tested');
    expect(wearConditionLabel(0.41)).toBe('Well-Worn');
    expect(wearConditionLabel(0.75)).toBe('Battle-Scarred');

    expect(sanitizeSkinSelection({ id: '30_1462', wear: 2.5, seed: 9999 })).toEqual({
      id: '30_1462',
      wear: 1,
      seed: 1000,
    });
    expect(SKIN_RARITY_COLORS.Covert).toBe('#eb4b4b');
  });

  it('bakes finishes cleanly in WebGL2 / Node fallback mode & persists equippedSkins in SettingsStore', async () => {
    const baker = SkinBaker.getInstance();
    const fnResult = await baker.bakeFinish({ id: 'garam_crimson_asiimov', wear: 0.03, seed: 321 });
    const bsResult = await baker.bakeFinish({ id: 'garam_crimson_asiimov', wear: 0.78, seed: 321 });

    expect(fnResult.condition).toBe('Factory New');
    expect(bsResult.condition).toBe('Battle-Scarred');
    expect(bsResult.roughnessScalar).toBeGreaterThan(fnResult.roughnessScalar);
    expect(bsResult.metalnessScalar).toBeLessThan(fnResult.metalnessScalar);
    expect(fnResult.backend).toBe('webgl2-procedural');

    const store = SettingsStore.getInstance();
    store.update('equippedSkins', { 'garam-47': { id: '30_1462', wear: 0.05, seed: 512 } });
    expect(store.settings.equippedSkins['garam-47']?.seed).toBe(512);
  });
});
