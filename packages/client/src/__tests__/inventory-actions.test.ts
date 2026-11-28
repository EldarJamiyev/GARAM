import { describe, it, expect, vi } from 'vitest';
import { InventoryManager } from '../combat/InventoryManager.js';
import { WEAPONS } from '@garam/shared';

describe('P1: InventoryManager mid-clip reload, shell-by-shell interrupt & bolt auto-rescope', () => {
  it('commits magazine ammo mid-reload at weapon marker so switching preserves ammo', () => {
    const inv = new InventoryManager();
    inv.buyWeapon('garam-47');
    const st = inv.getActiveSlotState();
    st.currentAmmo = 10;
    st.reserveAmmo = 60;

    expect(inv.startReload()).toBe(true);
    const reloadDur = WEAPONS['garam-47'].reloadTime;

    // Advance before 0.54 marker -> not committed yet
    const early = inv.update(reloadDur * 0.40);
    expect(early.reloadCommittedNow).toBe(false);
    expect(st.currentAmmo).toBe(10);

    // Cross 0.54 marker -> ammo committed even before reload ends!
    const commit = inv.update(reloadDur * 0.25);
    expect(commit.reloadCommittedNow).toBe(true);
    expect(st.currentAmmo).toBe(30);
    expect(st.reserveAmmo).toBe(40);

    // Quick switch cancels remaining reload animation cleanly while keeping 30 rounds
    inv.equipSlot(3);
    expect(inv.isReloading).toBe(false);
    inv.equipSlot(1);
    expect(inv.getActiveSlotState().currentAmmo).toBe(30);
  });

  it('reloads leone-m3 shell-by-shell and allows firing to interrupt mid-reload', () => {
    const inv = new InventoryManager();
    inv.buyWeapon('leone-m3');
    const st = inv.getActiveSlotState();
    st.currentAmmo = 2;
    st.reserveAmmo = 16;

    expect(inv.startReload()).toBe(true);
    const shellTime = WEAPONS['leone-m3'].shellInsertTimeSec ?? 0.42;

    inv.update(shellTime + 0.02);
    expect(st.currentAmmo).toBe(3);
    expect(inv.isReloading).toBe(true);

    // Firing interrupts shell-by-shell reload and fires the newly inserted shell
    expect(inv.canFire(1000, true).canFire).toBe(true);
    inv.onFireExecuted(1000);
    expect(inv.isReloading).toBe(false);
    expect(st.currentAmmo).toBe(2);
  });

  it('tracks bolt cycle lockout and readyToRescope on AWP, and commits silencer toggle at 0.68', () => {
    const inv = new InventoryManager();
    const silencerCb = vi.fn();
    inv.onSilencerCommitted = silencerCb;

    inv.buyWeapon('sovereign-awp');
    inv.onFireExecuted(1000);
    expect(inv.boltCycleRemaining).toBeGreaterThan(1.0);
    inv.pendingRescopeStage = 1;

    const mid = inv.update(0.5);
    expect(mid.readyToRescope).toBe(false);

    const done = inv.update(1.2);
    expect(done.readyToRescope).toBe(true);
    expect(inv.boltCycleRemaining).toBe(0);

    inv.buyWeapon('usp-s');
    expect(inv.isSilencerAttached('usp-s')).toBe(true);
    expect(inv.beginSuppressorToggle('usp-s')).toBe(true);
    inv.update(1.4); // > 0.68 * 1.9s = 1.292s
    expect(silencerCb).toHaveBeenCalledWith('usp-s', false);
    expect(inv.isSilencerAttached('usp-s')).toBe(false);
  });
});
