import { describe, it, expect } from 'vitest';
import {
  WEAPON_RELOAD_COMMIT_MARKER,
  WPN_SILENCER_COMMIT_FRACTION,
  KNIFE_PRIMARY_COOLDOWN_MS,
  KNIFE_SECONDARY_COOLDOWN_MS,
  getWeaponReloadCommitMarker,
  createSuppressorTransition,
  startSuppressorTransition,
  stepSuppressorTransition,
} from '../simulation/WeaponActionState.js';
import { WEAPONS } from '../constants/weapons.js';

describe('P1: Deterministic WeaponActionState helpers', () => {
  it('provides mid-clip reload commit markers strictly between 0.45 and 0.80', () => {
    expect(WEAPON_RELOAD_COMMIT_MARKER['garam-47']).toBe(0.54);
    expect(WEAPON_RELOAD_COMMIT_MARKER['vanguard-m4']).toBe(0.56);
    expect(WEAPON_RELOAD_COMMIT_MARKER['sovereign-awp']).toBe(0.62);
    expect(getWeaponReloadCommitMarker('unknown-weapon')).toBe(0.60);
    for (const marker of Object.values(WEAPON_RELOAD_COMMIT_MARKER)) {
      expect(marker).toBeGreaterThanOrEqual(0.45);
      expect(marker).toBeLessThanOrEqual(0.80);
    }
  });

  it('commits suppressor toggle exactly when crossing WPN_SILENCER_COMMIT_FRACTION (0.68)', () => {
    const state = createSuppressorTransition();
    startSuppressorTransition(state, true, 1.0); // detaching (1.0s)
    expect(state.active).toBe(true);
    expect(state.targetAttached).toBe(false);

    const early = stepSuppressorTransition(state, 0.50);
    expect(early.justCommitted).toBe(false);
    expect(early.finished).toBe(false);
    expect(state.committed).toBe(false);

    const commitStep = stepSuppressorTransition(state, WPN_SILENCER_COMMIT_FRACTION - 0.50 + 0.02);
    expect(commitStep.justCommitted).toBe(true);
    expect(commitStep.attached).toBe(false);
    expect(commitStep.finished).toBe(false);

    const finishStep = stepSuppressorTransition(state, 0.50);
    expect(finishStep.justCommitted).toBe(false);
    expect(finishStep.finished).toBe(true);
    expect(state.active).toBe(false);
  });

  it('matches CS2 knife cooldown timings and shell-by-shell shotgun config', () => {
    expect(KNIFE_PRIMARY_COOLDOWN_MS).toBe(400);
    expect(KNIFE_SECONDARY_COOLDOWN_MS).toBe(1000);
    expect(WEAPONS['leone-m3'].shellByShellReload).toBe(true);
    expect(WEAPONS['xm1014'].shellByShellReload).toBe(true);
    expect(WEAPONS['sawedoff'].shellByShellReload).toBe(true);
    expect(WEAPONS['garam-47'].shellByShellReload).not.toBe(true);
  });
});
