import { describe, it, expect } from 'vitest';
import { InventoryManager, ZEUS_RECHARGE_DURATION_SEC } from '../combat/InventoryManager.js';

describe('CS2 Rechargeable Zeus x27 & Slot 3 Melee Co-Existence', () => {
  it('retains Knife alongside Zeus x27 on Slot 3 and recharges Zeus after 30.0s', () => {
    const inv = new InventoryManager();
    inv.buyWeapon('zeus-x27');

    expect(inv.hasZeus).toBe(true);
    expect(inv.zeusCharged).toBe(true);
    expect(inv.activeSlot).toBe(3);
    expect(inv.getActiveWeapon().id).toBe('zeus-x27');

    // Pressing [3] while holding Zeus cycles back to Knife
    expect(inv.selectOrCycleMeleeSlot()).toBe(true);
    expect(inv.getActiveWeapon().id).toBe('garam-karambit');

    // Pressing [3] again cycles back to charged Zeus x27
    expect(inv.selectOrCycleMeleeSlot()).toBe(true);
    expect(inv.getActiveWeapon().id).toBe('zeus-x27');

    // Firing Zeus x27 discharges it, starts 30.0s recharge timer, and swaps Slot 3 to Knife
    inv.onFireExecuted(1000);
    expect(inv.zeusCharged).toBe(false);
    expect(inv.zeusRechargeRemaining).toBeCloseTo(ZEUS_RECHARGE_DURATION_SEC, 3);
    expect(inv.getActiveWeapon().id).toBe('garam-karambit');

    // Cannot cycle back to Zeus while recharging
    expect(inv.selectOrCycleMeleeSlot()).toBe(false);

    // Advance 29.5s -> still recharging
    const mid = inv.update(29.5);
    expect(mid.zeusRechargedNow).toBe(false);
    expect(inv.zeusCharged).toBe(false);

    // Advance final 0.6s -> Zeus recharges!
    const done = inv.update(0.6);
    expect(done.zeusRechargedNow).toBe(true);
    expect(inv.zeusCharged).toBe(true);

    // Pressing [3] now equips recharged Zeus x27 again
    expect(inv.selectOrCycleMeleeSlot()).toBe(true);
    expect(inv.getActiveWeapon().id).toBe('zeus-x27');
  });
});
