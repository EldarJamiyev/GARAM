/**
 * Pure deterministic weapon action state helpers (ported from 3kh0/cs2go
 * packages/simulation/src/weapon-actions.ts & adapted to GARAM ZERO HOUR).
 *
 * Enforces frame-accurate magazine insertion markers (WPN_RELOAD_ADD_AMMO),
 * interruptible shell-by-shell shotgun reloads, AWP/SSG08 bolt lockout with
 * auto-rescope memory, silencer toggle transition markers, and CS2 knife swing timings.
 */

export const WPN_SILENCER_COMMIT_FRACTION = 0.68;
export const WPN_SILENCER_TOGGLE_DURATION_SEC = 1.9;
export const KNIFE_PRIMARY_COOLDOWN_MS = 400;
export const KNIFE_SECONDARY_COOLDOWN_MS = 1000;

/**
 * Normalized clip fraction at which ammo transfers from reserve into the magazine.
 * Switching away after this point preserves the newly loaded magazine.
 */
export const WEAPON_RELOAD_COMMIT_MARKER: Readonly<Record<string, number>> = {
  'garam-47': 0.54,
  'vanguard-m4': 0.56,
  m4a4: 0.56,
  'clarion-famas': 0.62,
  'defender-galil': 0.58,
  aug: 0.64,
  sg553: 0.60,
  'sovereign-awp': 0.62,
  'schmidt-scout': 0.62,
  scar20: 0.60,
  g3sg1: 0.60,
  'desert-eagle': 0.55,
  'usp-s': 0.56,
  'glock-18': 0.56,
  p250: 0.56,
  'five-seven': 0.58,
  'tec-9': 0.58,
  'cz75-auto': 0.62,
  'dual-elites': 0.64,
  'r8-revolver': 0.62,
  p2000: 0.56,
  mp9: 0.58,
  'mac-10': 0.58,
  'mp5-navy': 0.60,
  mp7: 0.60,
  ump45: 0.60,
  'pp-bizon': 0.60,
  p90: 0.65,
  m249: 0.72,
  negev: 0.72,
  'leone-m3': 0.52,
  xm1014: 0.52,
  nova: 0.52,
  mag7: 0.62,
  sawedoff: 0.52,
};

export function getWeaponReloadCommitMarker(weaponId: string): number {
  return WEAPON_RELOAD_COMMIT_MARKER[weaponId] ?? 0.60;
}

export interface SuppressorTransitionState {
  active: boolean;
  targetAttached: boolean;
  elapsedSec: number;
  durationSec: number;
  committed: boolean;
}

export function createSuppressorTransition(): SuppressorTransitionState {
  return {
    active: false,
    targetAttached: true,
    elapsedSec: 0,
    durationSec: WPN_SILENCER_TOGGLE_DURATION_SEC,
    committed: false,
  };
}

export function startSuppressorTransition(
  state: SuppressorTransitionState,
  currentlyAttached: boolean,
  durationSec = WPN_SILENCER_TOGGLE_DURATION_SEC
): void {
  state.active = true;
  state.targetAttached = !currentlyAttached;
  state.elapsedSec = 0;
  state.durationSec = Math.max(0.25, durationSec);
  state.committed = false;
}

export function stepSuppressorTransition(
  state: SuppressorTransitionState,
  dt: number
): { justCommitted: boolean; finished: boolean; attached: boolean } {
  if (!state.active) {
    return { justCommitted: false, finished: false, attached: state.targetAttached };
  }
  state.elapsedSec += Math.max(0, dt);
  const progress = Math.min(1, state.elapsedSec / Math.max(0.01, state.durationSec));
  let justCommitted = false;
  if (!state.committed && progress >= WPN_SILENCER_COMMIT_FRACTION) {
    state.committed = true;
    justCommitted = true;
  }
  let finished = false;
  if (progress >= 1) {
    state.active = false;
    finished = true;
  }
  return { justCommitted, finished, attached: state.targetAttached };
}
