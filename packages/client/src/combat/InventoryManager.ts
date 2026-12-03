import {
  WEAPONS,
  WeaponDef,
  getWeaponReloadCommitMarker,
  createSuppressorTransition,
  startSuppressorTransition,
  stepSuppressorTransition,
  WeaponAccuracyState,
  createWeaponAccuracyState,
} from '@garam/shared';
import { settingsStore } from '../core/SettingsStore.js';

export interface WeaponSlotState {
  weaponId: string;
  currentAmmo: number;
  reserveAmmo: number;
  accuracy?: WeaponAccuracyState;
}

export type SlotNumber = 1 | 2 | 3 | 4 | 5;

export const ZEUS_RECHARGE_DURATION_SEC = 30.0;

export class InventoryManager {
  // Slots:
  // 1: Primary (Rifle/Sniper)
  // 2: Secondary (Pistol)
  // 3: Melee (Knife + rechargeable Zeus x27 toggle)
  // 4: Utility (Grenades)
  // 5: Bomb (Pulse Core C4)
  public slots: Record<SlotNumber, WeaponSlotState | null> = {
    1: { weaponId: 'garam-47', currentAmmo: 30, reserveAmmo: 90 },
    2: { weaponId: 'desert-eagle', currentAmmo: 7, reserveAmmo: 35 },
    3: { weaponId: 'garam-karambit', currentAmmo: 1, reserveAmmo: 0 },
    4: null, // Must be bought or picked up!
    5: null, // Assigned to Syndicate carrier
  };

  public activeSlot: SlotNumber = 1;
  public previousSlot: SlotNumber = 2;

  // CS2 Rechargeable Zeus x27 state (co-exists with Knife in Slot 3; recharges in 30.0s)
  public hasZeus = false;
  public zeusCharged = false;
  public zeusRechargeRemaining = 0;
  public knifeWeaponId = 'garam-karambit';

  // Timers
  public isReloading = false;
  public reloadRemaining = 0;
  public reloadDuration = 0;
  public reloadCommittedThisCycle = false;

  public boltCycleRemaining = 0;
  public isSemiTriggerReleased = true;
  public pendingRescopeStage: 0 | 1 | 2 = 0;
  public suppressorTransition = createSuppressorTransition();

  public onReloadCancelled?: () => void;
  public onSilencerCommitted?: (weaponId: string, attached: boolean) => void;

  // CS 1.6 weapon secondary mode & utility cycling state
  public burstModeWeapons = new Set<string>();
  public detachedSilencers = new Set<string>();
  private readonly utilityCycleOrder = [
    'smoke-grenade',
    'flashbang',
    'he-grenade',
    'molotov',
    'incendiary',
    'decoy',
    'healthshot',
  ] as const;

  // Cached sandbox override merge (0 allocations per 128Hz tick)
  private cachedOverrideId = '';
  private cachedOverrideRef: Partial<WeaponDef> | undefined = undefined;
  private cachedWeaponDef: WeaponDef | null = null;

  public isSilencerAttached(weaponId: string): boolean {
    return !this.detachedSilencers.has(weaponId);
  }

  public toggleSilencer(weaponId: string): boolean {
    if (this.detachedSilencers.has(weaponId)) {
      this.detachedSilencers.delete(weaponId);
      return true;
    }
    this.detachedSilencers.add(weaponId);
    return false;
  }

  public toggleBurstMode(weaponId: string): boolean {
    if (this.burstModeWeapons.has(weaponId)) {
      this.burstModeWeapons.delete(weaponId);
      return false;
    }
    this.burstModeWeapons.add(weaponId);
    return true;
  }

  /** CS 1.6 [4] key cycling across all owned grenades in EconomyManager */
  public cycleOwnedUtility(owned: Record<string, number>, infinite: boolean): boolean {
    const currentId = this.slots[4]?.weaponId;
    const startIdx = currentId
      ? this.utilityCycleOrder.indexOf(currentId as (typeof this.utilityCycleOrder)[number])
      : -1;
    for (let offset = 1; offset <= this.utilityCycleOrder.length; offset++) {
      const candidate = this.utilityCycleOrder[(startIdx + offset) % this.utilityCycleOrder.length];
      if (infinite || (owned[candidate] || 0) > 0) {
        this.slots[4] = { weaponId: candidate, currentAmmo: 1, reserveAmmo: 0 };
        this.equipSlot(4, true);
        return true;
      }
    }
    return false;
  }

  constructor() {
    // Default loadout
  }

  public getActiveWeapon(): WeaponDef {
    const slotState = this.slots[this.activeSlot];
    const baseDef = (slotState && WEAPONS[slotState.weaponId])
      ? WEAPONS[slotState.weaponId]
      : WEAPONS['garam-karambit'];

    // In offline mode, overlay user sandbox overrides without mutating immutable WEAPONS singleton
    if (settingsStore.settings.gameMode === 'offline') {
      const override = settingsStore.sandboxWeaponOverrides[baseDef.id];
      if (override) {
        if (this.cachedOverrideId !== baseDef.id || this.cachedOverrideRef !== override || !this.cachedWeaponDef) {
          this.cachedOverrideId = baseDef.id;
          this.cachedOverrideRef = override;
          this.cachedWeaponDef = { ...baseDef, ...override };
        }
        return this.cachedWeaponDef;
      }
    }
    return baseDef;
  }

  public getActiveSlotState(): WeaponSlotState {
    let slotState = this.slots[this.activeSlot];
    if (!slotState) {
      this.activeSlot = 3;
      slotState = this.slots[3]!;
    }
    return slotState;
  }

  public getActiveSlotAccuracy(): WeaponAccuracyState {
    const st = this.getActiveSlotState();
    if (!st.accuracy) {
      st.accuracy = createWeaponAccuracyState();
    }
    return st.accuracy;
  }

  public hasSlot(slot: SlotNumber): boolean {
    return this.slots[slot] !== null;
  }

  public equipSlot(slot: SlotNumber, force = false): boolean {
    if ((slot === this.activeSlot && !force) || !this.slots[slot]) return false;

    this.previousSlot = this.activeSlot;
    this.activeSlot = slot;
    this.cancelReload();
    this.boltCycleRemaining = 0;
    this.pendingRescopeStage = 0;
    this.suppressorTransition.active = false;
    this.isSemiTriggerReleased = true;
    return true;
  }

  public beginSuppressorToggle(weaponId: string): boolean {
    if (this.suppressorTransition.active) return false;
    const currentlyAttached = this.isSilencerAttached(weaponId);
    startSuppressorTransition(this.suppressorTransition, currentlyAttached);
    return true;
  }

  public quickSwitch(): boolean {
    if (this.slots[this.previousSlot] && this.previousSlot !== this.activeSlot) {
      return this.equipSlot(this.previousSlot);
    }
    if (this.activeSlot === 1 && this.slots[2]) return this.equipSlot(2);
    if (this.slots[1]) return this.equipSlot(1);
    if (this.slots[3]) return this.equipSlot(3);
    return false;
  }

  public cycleNext(): boolean {
    const order: SlotNumber[] = [1, 2, 3, 4, 5];
    const currentIndex = order.indexOf(this.activeSlot);
    for (let i = 1; i < order.length; i++) {
      const nextSlot = order[(currentIndex + i) % order.length];
      if (this.slots[nextSlot]) {
        return this.equipSlot(nextSlot);
      }
    }
    return false;
  }

  public cyclePrev(): boolean {
    const order: SlotNumber[] = [1, 2, 3, 4, 5];
    const currentIndex = order.indexOf(this.activeSlot);
    for (let i = 1; i < order.length; i++) {
      const prevSlot = order[(currentIndex - i + order.length) % order.length];
      if (this.slots[prevSlot]) {
        return this.equipSlot(prevSlot);
      }
    }
    return false;
  }

  public buyWeapon(weaponId: string): void {
    const def = WEAPONS[weaponId];
    if (!def) return;

    if (def.id === 'zeus-x27') {
      this.hasZeus = true;
      this.zeusCharged = true;
      this.zeusRechargeRemaining = 0;
      this.slots[3] = { weaponId: 'zeus-x27', currentAmmo: 1, reserveAmmo: 0 };
      this.equipSlot(3, true);
      return;
    }

    const slot = def.slot as SlotNumber;
    this.slots[slot] = {
      weaponId: def.id,
      currentAmmo: def.magCapacity,
      reserveAmmo: def.reserveAmmo,
    };
    this.equipSlot(slot);
  }

  /**
   * CS2 Slot 3 toggle: equips Knife first, or cycles between Knife and charged Zeus x27 when owned.
   */
  public selectOrCycleMeleeSlot(): boolean {
    if (this.activeSlot !== 3) {
      if (!this.slots[3]) {
        this.slots[3] = { weaponId: this.knifeWeaponId, currentAmmo: 1, reserveAmmo: 0 };
      }
      return this.equipSlot(3, true);
    }
    if (this.hasZeus && this.zeusCharged) {
      const holdingZeus = this.slots[3]?.weaponId === 'zeus-x27';
      this.slots[3] = holdingZeus
        ? { weaponId: this.knifeWeaponId, currentAmmo: 1, reserveAmmo: 0 }
        : { weaponId: 'zeus-x27', currentAmmo: 1, reserveAmmo: 0 };
      return this.equipSlot(3, true);
    }
    if (this.slots[3]?.weaponId === 'zeus-x27' && !this.zeusCharged) {
      this.slots[3] = { weaponId: this.knifeWeaponId, currentAmmo: 1, reserveAmmo: 0 };
      return this.equipSlot(3, true);
    }
    return false;
  }

  public addUtility(utilityId: string): void {
    this.slots[4] = {
      weaponId: utilityId,
      currentAmmo: 1,
      reserveAmmo: 0,
    };
  }

  public consumeUtility(): boolean {
    if (this.slots[4]) {
      this.slots[4] = null;
      // Switch back to primary or secondary
      if (this.slots[1]) {
        this.equipSlot(1);
      } else if (this.slots[2]) {
        this.equipSlot(2);
      } else {
        this.equipSlot(3);
      }
      return true;
    }
    return false;
  }

  public setBombCarrier(isCarrier: boolean): void {
    if (isCarrier) {
      this.slots[5] = {
        weaponId: 'pulse-core',
        currentAmmo: 1,
        reserveAmmo: 0,
      };
    } else {
      this.slots[5] = null;
      if (this.activeSlot === 5) {
        this.equipSlot(1);
      }
    }
  }

  public canFire(now: number, isMouseDown: boolean): { canFire: boolean; reason?: string } {
    const weapon = this.getActiveWeapon();
    const state = this.getActiveSlotState();

    if (this.isReloading) {
      if (weapon.shellByShellReload && state.currentAmmo > 0) {
        this.cancelReload();
      } else {
        return { canFire: false, reason: 'reloading' };
      }
    }

    if (this.boltCycleRemaining > 0) {
      return { canFire: false, reason: 'bolt_cycle' };
    }

    if (this.suppressorTransition.active) {
      return { canFire: false, reason: 'suppressor_transition' };
    }

    if (weapon.category !== 'melee' && state.currentAmmo <= 0) {
      return { canFire: false, reason: 'out_of_ammo' };
    }

    if (weapon.fireMode === 'semi' && !this.isSemiTriggerReleased) {
      return { canFire: false, reason: 'semi_held' };
    }

    void now;
    void isMouseDown;
    return { canFire: true };
  }

  public onFireExecuted(now: number): void {
    const weapon = this.getActiveWeapon();
    const state = this.getActiveSlotState();

    if (weapon.category !== 'melee') {
      state.currentAmmo = Math.max(0, state.currentAmmo - 1);
    }

    if (weapon.id === 'zeus-x27' && state.currentAmmo <= 0) {
      this.zeusCharged = false;
      this.zeusRechargeRemaining = ZEUS_RECHARGE_DURATION_SEC;
      this.slots[3] = { weaponId: this.knifeWeaponId, currentAmmo: 1, reserveAmmo: 0 };
    }

    if (weapon.fireMode === 'semi') {
      this.isSemiTriggerReleased = false;
    }

    if (weapon.fireMode === 'bolt') {
      this.boltCycleRemaining = 60 / weapon.fireRateRpm; // Driven authoritatively by weapon fireRateRpm
    }
  }

  public onMouseUp(): void {
    this.isSemiTriggerReleased = true;
  }

  public startReload(): boolean {
    const weapon = this.getActiveWeapon();
    const state = this.getActiveSlotState();

    if (weapon.category === 'melee') return false;
    if (this.isReloading) return false;
    if (state.currentAmmo >= weapon.magCapacity) return false;
    if (state.reserveAmmo <= 0) return false;

    this.isReloading = true;
    this.reloadCommittedThisCycle = false;
    this.pendingRescopeStage = 0;
    this.reloadDuration = weapon.shellByShellReload ? (weapon.shellInsertTimeSec ?? 0.42) : weapon.reloadTime;
    this.reloadRemaining = this.reloadDuration;
    return true;
  }

  public cancelReload(): void {
    if (this.isReloading) {
      this.isReloading = false;
      this.reloadRemaining = 0;
      this.reloadDuration = 0;
      this.reloadCommittedThisCycle = false;
      if (this.onReloadCancelled) {
        this.onReloadCancelled();
      }
    }
  }

  public update(dt: number): {
    reloadCompleted: boolean;
    reloadCommittedNow: boolean;
    readyToRescope: boolean;
    zeusRechargedNow: boolean;
  } {
    let reloadCompleted = false;
    let reloadCommittedNow = false;
    let readyToRescope = false;
    let zeusRechargedNow = false;

    if (this.hasZeus && !this.zeusCharged && this.zeusRechargeRemaining > 0) {
      this.zeusRechargeRemaining = Math.max(0, this.zeusRechargeRemaining - dt);
      if (this.zeusRechargeRemaining === 0) {
        this.zeusCharged = true;
        zeusRechargedNow = true;
      }
    }

    const wasBolting = this.boltCycleRemaining > 0;
    if (this.boltCycleRemaining > 0) {
      this.boltCycleRemaining = Math.max(0, this.boltCycleRemaining - dt);
      if (wasBolting && this.boltCycleRemaining === 0 && this.pendingRescopeStage > 0) {
        readyToRescope = true;
      }
    }

    if (this.suppressorTransition.active) {
      const weapon = this.getActiveWeapon();
      const supRes = stepSuppressorTransition(this.suppressorTransition, dt);
      if (supRes.justCommitted) {
        if (supRes.attached) this.detachedSilencers.delete(weapon.id);
        else this.detachedSilencers.add(weapon.id);
        this.onSilencerCommitted?.(weapon.id, supRes.attached);
      }
    }

    if (this.isReloading) {
      this.reloadRemaining -= dt;
      const weapon = this.getActiveWeapon();
      const state = this.getActiveSlotState();
      const total = Math.max(0.01, this.reloadDuration);
      const progress = 1 - Math.max(0, this.reloadRemaining) / total;

      if (!weapon.shellByShellReload && !this.reloadCommittedThisCycle) {
        const marker = getWeaponReloadCommitMarker(weapon.id);
        if (progress >= marker) {
          const needed = weapon.magCapacity - state.currentAmmo;
          const transfer = Math.min(needed, state.reserveAmmo);
          state.currentAmmo += transfer;
          state.reserveAmmo -= transfer;
          this.reloadCommittedThisCycle = true;
          reloadCommittedNow = true;
        }
      }

      if (this.reloadRemaining <= 0) {
        if (weapon.shellByShellReload) {
          if (state.currentAmmo < weapon.magCapacity && state.reserveAmmo > 0) {
            state.currentAmmo += 1;
            state.reserveAmmo -= 1;
          }
          if (state.currentAmmo < weapon.magCapacity && state.reserveAmmo > 0) {
            this.reloadRemaining = this.reloadDuration;
          } else {
            this.isReloading = false;
            reloadCompleted = true;
          }
        } else {
          this.isReloading = false;
          if (!this.reloadCommittedThisCycle) {
            const needed = weapon.magCapacity - state.currentAmmo;
            const transfer = Math.min(needed, state.reserveAmmo);
            state.currentAmmo += transfer;
            state.reserveAmmo -= transfer;
            this.reloadCommittedThisCycle = true;
          }
          reloadCompleted = true;
        }
      }
    }

    return { reloadCompleted, reloadCommittedNow, readyToRescope, zeusRechargedNow };
  }

  public resetToPistolRound(team: 'Vanguard' | 'Syndicate' = 'Vanguard'): void {
    const starterId = team === 'Syndicate' ? 'glock-18' : 'usp-s';
    const def = WEAPONS[starterId] || WEAPONS['desert-eagle'];
    this.hasZeus = false;
    this.zeusCharged = false;
    this.zeusRechargeRemaining = 0;
    this.slots[1] = null;
    this.slots[2] = { weaponId: def.id, currentAmmo: def.magCapacity, reserveAmmo: def.reserveAmmo };
    this.slots[3] = { weaponId: this.knifeWeaponId, currentAmmo: 1, reserveAmmo: 0 };
    this.slots[4] = null;
    this.slots[5] = null;
    this.equipSlot(2, true);
  }
}
