import * as THREE from 'three';
import { EconomyManager } from '../match/EconomyManager.js';
import { InventoryManager, SlotNumber } from '../combat/InventoryManager.js';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';
import { HUDManager } from './HUDManager.js';
import { WEAPONS, ECONOMY, computeAutoBuySequence, computeRebuySequence } from '@garam/shared';
import { settingsStore } from '../core/SettingsStore.js';
import type { UtilityType } from '../utility/UtilityManager.js';
import {
  BUY_COLUMNS,
  BuyColumnId,
  BuyStateInput,
  computeBuyTileStates,
  getBuyCatalogForFaction,
  getBuyItemSilhouetteSvg,
  getBuyItemTooltipMeta,
  getRefundArrowSvg,
} from './BuyMenuCatalog.js';
import { WORLD_WEAPON_CATALOG } from '../render/OperatorArmIK.js';
import { hasCsgoWeaponIcon, renderCsgoWeaponIconHtml } from './CsgoWeaponIcons.js';

export interface BuyMenuStateSnapshot {
  phase: string;
  phaseTimer: number;
  playerPos: THREE.Vector3;
}

export interface NearbyDroppedWeaponInfo {
  id: string;
  weaponId: string;
  name: string;
}

export interface BuyMenuUICallbacks {
  onTogglePointerLock: (lock: boolean) => void;
  onWeaponEquipped: (slot: SlotNumber) => void;
  getBuyState?: () => BuyMenuStateSnapshot;
  onOnlineBuy?: (itemId: string) => boolean;
  getTeammateOwners?: () => Record<string, string[]>;
  onDropForTeammate?: (weaponId: string) => boolean;
  onItemHover?: (itemId: string | null) => void;
  getNearbyDroppedWeapons?: () => NearbyDroppedWeaponInfo[];
  onPickupNearbyWeapon?: (dropId: string) => boolean;
}

/** Idempotent DOM property updater (ported from cs2go buy-menu.ts). */
export function setBuyProperty<Target, Key extends keyof Target>(
  target: Target,
  key: Key,
  value: Target[Key]
): void {
  if (target[key] !== value) target[key] = value;
}

const UTILITY_PRICES: Record<UtilityType, {
  price: number;
  label: string;
}> = {
  'smoke-grenade': { price: 300, label: 'Tactical Smoke Grenade' },
  'flashbang': { price: 200, label: 'Tactical Flashbang' },
  'he-grenade': { price: 300, label: 'HE Fragmentation Grenade' },
  'molotov': { price: 400, label: 'Incendiary Molotov' },
  'incendiary': { price: 500, label: 'Vanguard Incendiary Grenade' },
  'decoy': { price: 50, label: 'Tactical Decoy Grenade' },
  'healthshot': { price: 500, label: 'Combat Medi-Shot (+50 HP)' },
};

const UTILITY_ORDER: readonly UtilityType[] = [
  'flashbang',
  'smoke-grenade',
  'he-grenade',
  'molotov',
  'incendiary',
  'decoy',
  'healthshot',
];

export function computeBuyTimeRemainingSec(phase: string, phaseTimer: number): number {
  if (phase === 'FREEZE_TIME') {
    return Math.max(0, Math.ceil(phaseTimer + ECONOMY.buyWindowSec));
  }
  if (phase === 'ROUND_LIVE') {
    const elapsed = ECONOMY.roundLiveSec - phaseTimer;
    return Math.max(0, Math.ceil(ECONOMY.buyWindowSec - elapsed));
  }
  return 0;
}

export function formatBuyTimeMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class BuyMenuUI {
  private economy: EconomyManager;
  private inventory: InventoryManager;
  private audio: ProceduralAudio;
  private hud: HUDManager;
  private callbacks: BuyMenuUICallbacks;
  public isOpen = false;
  public selectedColumn: BuyColumnId | null = null;
  public hoveredItemId: string | null = null;
  public buyForTeammateMode = false;
  private lastGridRenderKey = '';
  private lastLoadoutKey = '';
  private lastTooltipKey = '';
  private rejectionUntilMs = 0;

  constructor(
    economy: EconomyManager,
    inventory: InventoryManager,
    audio: ProceduralAudio,
    hud: HUDManager,
    callbacks: BuyMenuUICallbacks
  ) {
    this.economy = economy;
    this.inventory = inventory;
    this.audio = audio;
    this.hud = hud;
    this.callbacks = callbacks;

    this.bindEvents();
    this.refreshLiveState('FREEZE_TIME', ECONOMY.freezeTimeSec);
  }

  public getPreviewWeaponId(): string | null {
    if (this.hoveredItemId && WORLD_WEAPON_CATALOG[this.hoveredItemId]) {
      return this.hoveredItemId;
    }
    return this.inventory.slots[1]?.weaponId ?? this.inventory.slots[2]?.weaponId ?? null;
  }

  public handleEscape(): boolean {
    if (this.selectedColumn !== null) {
      this.selectedColumn = null;
      this.refreshCurrentState();
      return true;
    }
    return false;
  }

  public toggle(
    forceState?: boolean,
    phase?: string,
    phaseTimer?: number,
    playerPos?: THREE.Vector3
  ): void {
    const buyMenu = document.getElementById('buy-menu');
    if (!buyMenu) return;

    const currentlyVisible =
      buyMenu.style.display !== '' && buyMenu.style.display !== 'none';
    this.isOpen = forceState !== undefined ? forceState : !currentlyVisible;

    if (this.isOpen) {
      this.selectedColumn = null;
      this.hoveredItemId = null;
      this.buyForTeammateMode = false;
      this.rejectionUntilMs = 0;
      const live = this.callbacks.getBuyState?.();
      const activePhase = phase ?? live?.phase ?? 'ROUND_LIVE';
      const activeTimer = phaseTimer ?? live?.phaseTimer ?? 0;
      const activePos = playerPos ?? live?.playerPos;

      buyMenu.style.display = 'flex';
      document.body.dataset.state = 'buy_menu';
      this.refreshLiveState(activePhase, activeTimer, activePos);
      this.callbacks.onTogglePointerLock(false);
    } else {
      this.selectedColumn = null;
      this.hoveredItemId = null;
      this.buyForTeammateMode = false;
      buyMenu.style.display = 'none';
      this.renderWeaponTooltip();
      this.callbacks.onTogglePointerLock(true);
    }
  }

  public refreshCurrentState(): void {
    const live = this.callbacks.getBuyState?.();
    this.refreshLiveState(
      live?.phase ?? 'ROUND_LIVE',
      live?.phaseTimer ?? 0,
      live?.playerPos
    );
  }

  public refreshLiveState(
    phase: string,
    phaseTimer: number,
    playerPos?: THREE.Vector3
  ): void {
    const faction = settingsStore.settings.faction;
    const buyMenu = document.getElementById('buy-menu');
    if (buyMenu) {
      buyMenu.dataset.faction = faction === 'Syndicate' ? 'syndicate' : 'vanguard';
    }

    const check = playerPos
      ? this.economy.canBuy(phase, phaseTimer, playerPos)
      : { canBuy: phase === 'FREEZE_TIME' || phase === 'ROUND_LIVE', reason: undefined };

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const statusEl = document.getElementById('buy-zone-status');
    if (statusEl && nowMs >= this.rejectionUntilMs) {
      if (this.selectedColumn) {
        const colDef = BUY_COLUMNS.find((c) => c.id === this.selectedColumn);
        statusEl.textContent = `${colDef?.title.toUpperCase() ?? 'CATEGORY'} — PRESS [1–6] TO BUY · [ESC] BACK`;
        statusEl.dataset.status = 'column';
      } else {
        statusEl.textContent = check.canBuy ? 'BUY ZONE ACTIVE' : (check.reason || 'CANNOT BUY');
        statusEl.dataset.status = check.canBuy ? 'active' : 'blocked';
      }
    }

    const cashText = `$${this.economy.cash}`;
    const headerCashEl = document.getElementById('buy-cash-display');
    if (headerCashEl) headerCashEl.textContent = cashText;
    const bottomCashEl = document.getElementById('buy-bottom-cash');
    if (bottomCashEl) bottomCashEl.textContent = cashText;

    const timerEl = document.getElementById('buy-timer-display');
    if (timerEl) {
      const remainingSec = computeBuyTimeRemainingSec(phase, phaseTimer);
      timerEl.textContent = formatBuyTimeMMSS(remainingSec);
      timerEl.dataset.expired = remainingSec <= 0 ? 'true' : 'false';
    }

    const buyState = this.buildBuyStateInput(faction, check.canBuy);
    this.renderGrid(buyState);
    this.renderBottomLoadout();
    this.renderWeaponTooltip();

    const dropBtn = document.getElementById('buy-drop-mode-btn');
    if (dropBtn) {
      dropBtn.classList.toggle('is-active', this.buyForTeammateMode);
    }
  }

  private buildBuyStateInput(
    faction: 'Vanguard' | 'Syndicate',
    canBuyInZone: boolean
  ): BuyStateInput {
    const primarySlot = this.inventory.slots[1];
    const secondarySlot = this.inventory.slots[2];
    const meleeSlot = this.inventory.slots[3];
    const primaryDef = primarySlot ? WEAPONS[primarySlot.weaponId] : null;
    const secondaryDef = secondarySlot ? WEAPONS[secondarySlot.weaponId] : null;
    const refundableItemIds = this.economy.getRefundableItemIds?.() ?? new Set<string>();
    const teammateOwners = this.callbacks.getTeammateOwners?.() ?? {};

    return {
      faction,
      cash: this.economy.cash,
      armor: this.economy.armor,
      hasHelmet: this.economy.hasHelmet,
      hasDefuseKit: this.economy.hasDefuseKit,
      hasNightVision: this.economy.hasNightVision,
      ownedUtilities: { ...this.economy.ownedUtilities },
      practiceInfiniteUtility: this.economy.practiceInfiniteUtility,
      equippedPrimaryId: primarySlot?.weaponId ?? null,
      equippedSecondaryId: secondarySlot?.weaponId ?? null,
      equippedMeleeId: meleeSlot?.weaponId ?? null,
      primaryAmmoFull: Boolean(
        primarySlot && primaryDef && primaryDef.magCapacity > 0 && primarySlot.reserveAmmo >= primaryDef.reserveAmmo
      ),
      secondaryAmmoFull: Boolean(
        secondarySlot && secondaryDef && secondaryDef.magCapacity > 0 && secondarySlot.reserveAmmo >= secondaryDef.reserveAmmo
      ),
      canBuyInZone,
      refundableItemIds,
      teammateOwners,
      buyForTeammateMode: this.buyForTeammateMode,
    };
  }

  private renderGrid(state: BuyStateInput): void {
    const gridEl = document.getElementById('cs2-buy-grid');
    if (!gridEl) return;

    const utilSig = UTILITY_ORDER.map((u) => state.ownedUtilities[u] ?? 0).join(',');
    const refundSig = state.refundableItemIds ? Array.from(state.refundableItemIds).sort().join(',') : '';
    const mateSig = state.teammateOwners
      ? Object.entries(state.teammateOwners)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([k, v]) => `${k}:${v.join('')}`)
          .join(';')
      : '';
    const activeDeck = settingsStore.settings.loadoutDecks?.[state.faction];
    const deckSig = activeDeck
      ? [...activeDeck.pistols, ...activeDeck.midTier, ...activeDeck.rifles].join(',')
      : '';
    const renderKey = [
      state.faction,
      deckSig,
      this.selectedColumn ?? '',
      state.cash,
      state.canBuyInZone ? 1 : 0,
      state.armor,
      state.hasHelmet ? 1 : 0,
      state.hasDefuseKit ? 1 : 0,
      state.hasNightVision ? 1 : 0,
      state.practiceInfiniteUtility ? 1 : 0,
      state.equippedPrimaryId ?? '',
      state.equippedSecondaryId ?? '',
      state.equippedMeleeId ?? '',
      state.primaryAmmoFull ? 1 : 0,
      state.secondaryAmmoFull ? 1 : 0,
      state.buyForTeammateMode ? 1 : 0,
      utilSig,
      refundSig,
      mateSig,
    ].join('|');

    if (renderKey === this.lastGridRenderKey) return;
    this.lastGridRenderKey = renderKey;

    const catalog = getBuyCatalogForFaction(state.faction);
    const tileStates = computeBuyTileStates(catalog, state);

    const colHtml = BUY_COLUMNS.map((col) => {
      const isColSelected = this.selectedColumn === col.id;
      const colTiles = tileStates.filter((t) => t.item.column === col.id);
      const tilesHtml = colTiles
        .map(({ item, isOwnedOrEquipped, canAfford, isDisabled, isRefundable, teammateColors, isDropModeBuyable }) => {
          const classes = ['buy-card'];
          if (isOwnedOrEquipped) classes.push('is-owned');
          if (isRefundable) classes.push('is-refundable');
          if (isDropModeBuyable) classes.push('is-drop-mode');
          if (!canAfford && !isOwnedOrEquipped) classes.push('is-unaffordable');
          if (!state.canBuyInZone) classes.push('is-locked');

          const refundHtml = isRefundable
            ? `<span class="buy-tile-refund" data-refund="${item.id}" role="button" tabindex="-1" title="Refund ${item.name} (+$${item.price})">${getRefundArrowSvg()}</span>`
            : '<span class="buy-tile-refund-placeholder"></span>';

          let dotsHtml = '';
          if (teammateColors.length > 0) {
            dotsHtml = teammateColors
              .slice(0, 5)
              .map((c) => `<span class="buy-tile-mate-dot" style="background:${c};box-shadow:0 0 5px ${c};"></span>`)
              .join('');
          } else if (isOwnedOrEquipped) {
            dotsHtml = '<span class="buy-tile-active-dot" aria-label="Equipped"></span>';
          }

          return (
            `<button type="button" class="${classes.join(' ')}" data-buy="${item.id}" data-col="${col.id}" data-slot="${item.slotKey}" aria-disabled="${isDisabled ? 'true' : 'false'}">` +
              `<div class="buy-tile-top">` +
                `<span class="buy-tile-num">${item.slotKey}</span>` +
                `<span class="buy-tile-name">${item.name}</span>` +
              `</div>` +
              `<div class="buy-tile-art">${getBuyItemSilhouetteSvg(item.id)}</div>` +
              `<div class="buy-tile-bottom">` +
                refundHtml +
                `<span class="buy-tile-dot-slot">${dotsHtml}</span>` +
                `<span class="buy-tile-price">$${item.price}</span>` +
              `</div>` +
            `</button>`
          );
        })
        .join('');

      return (
        `<div class="cs2-buy-col${isColSelected ? ' is-selected' : ''}" data-col-id="${col.id}" data-col-key="${col.key}">` +
          `<div class="cs2-col-head">` +
            `<span class="cs2-col-num">${col.key}</span>` +
            `<span class="cs2-col-title">${col.title}</span>` +
          `</div>` +
          `<div class="cs2-col-items">${tilesHtml}</div>` +
        `</div>`
      );
    }).join('');

    gridEl.innerHTML = colHtml;
  }

  private renderWeaponTooltip(): void {
    const tipEl = document.getElementById('buy-weapon-tooltip');
    if (!tipEl) return;

    const targetId = this.isOpen
      ? (this.hoveredItemId ?? this.inventory.slots[1]?.weaponId ?? this.inventory.slots[2]?.weaponId ?? null)
      : null;

    const key = `${this.isOpen ? 1 : 0}|${targetId ?? ''}|${this.buyForTeammateMode ? 1 : 0}`;
    if (key === this.lastTooltipKey) return;
    this.lastTooltipKey = key;

    if (!targetId) {
      tipEl.style.display = 'none';
      return;
    }

    const meta = getBuyItemTooltipMeta(targetId);
    const starsFilled = '★'.repeat(meta.difficulty);
    const starsEmpty = '☆'.repeat(Math.max(0, 5 - meta.difficulty));
    const dropTag =
      this.buyForTeammateMode && WEAPONS[targetId]
        ? '<div class="buy-tip-drop-badge">BUY FOR TEAMMATE (DROP)</div>'
        : '';

    tipEl.innerHTML =
      `<div class="buy-tip-title">${meta.title}</div>` +
      dropTag +
      `<ul class="buy-tip-list">` +
        `<li>${meta.bullets[0]}</li>` +
        `<li>${meta.bullets[1]}</li>` +
        `<li class="buy-tip-diff">Difficulty: <span class="buy-tip-stars">${starsFilled}</span><span class="buy-tip-stars-dim">${starsEmpty}</span></li>` +
      `</ul>`;
    tipEl.style.display = 'block';
  }

  private renderBottomLoadout(): void {
    const stripEl = document.getElementById('buy-loadout-strip');
    if (!stripEl) return;

    const primaryId = this.inventory.slots[1]?.weaponId ?? null;
    const secondaryId = this.inventory.slots[2]?.weaponId ?? null;
    const rawSlot3 = this.inventory.slots[3]?.weaponId ?? 'garam-karambit';
    const knifeId =
      rawSlot3 === 'garam-karambit'
        ? settingsStore.settings.preferredKnifeId || 'karambit'
        : rawSlot3;
    const utilCounts = UTILITY_ORDER.map((u) => this.economy.ownedUtilities[u] ?? 0);
    const key = [
      primaryId ?? '',
      secondaryId ?? '',
      knifeId,
      this.economy.armor,
      this.economy.hasHelmet ? 1 : 0,
      this.economy.hasDefuseKit ? 1 : 0,
      ...utilCounts,
    ].join('|');

    if (key === this.lastLoadoutKey) return;
    this.lastLoadoutKey = key;

    const dropStrip = document.getElementById('buy-dropped-strip');
    if (dropStrip && this.callbacks.getNearbyDroppedWeapons) {
      const nearby = this.callbacks.getNearbyDroppedWeapons();
      if (nearby.length === 0) {
        setBuyProperty(dropStrip, 'innerHTML', '');
        dropStrip.style.display = 'none';
      } else {
        dropStrip.style.display = 'flex';
        setBuyProperty(
          dropStrip,
          'innerHTML',
          `<span class="buy-drop-label">GROUND:</span>` +
            nearby
              .slice(0, 4)
              .map((d) => {
                const icon = hasCsgoWeaponIcon(d.weaponId)
                  ? renderCsgoWeaponIconHtml(d.weaponId, 'buy-drop-icon')
                  : '';
                return `<button type="button" class="buy-drop-pick" data-pickup-id="${d.id}">${icon}<span>${d.name}</span></button>`;
              })
              .join('')
        );
      }
    }

    const armorBadge =
      this.economy.armor > 0
        ? `<div class="buy-loadout-gear" title="Armor">${getBuyItemSilhouetteSvg(this.economy.hasHelmet ? 'kevlar-helmet' : 'kevlar')}</div>`
        : '';
    const kitBadge = this.economy.hasDefuseKit
      ? `<div class="buy-loadout-gear" title="Defuse Kit">${getBuyItemSilhouetteSvg('defuse-kit')}</div>`
      : '';
    const utilPips = UTILITY_ORDER.map((u) => {
      const owned = (this.economy.ownedUtilities[u] ?? 0) > 0;
      return `<span class="buy-loadout-pip${owned ? ' owned' : ''}" title="${u}"></span>`;
    }).join('');

    stripEl.innerHTML =
      `<div class="buy-loadout-icons">` +
        (primaryId ? `<div class="buy-loadout-weapon primary">${getBuyItemSilhouetteSvg(primaryId)}</div>` : '') +
        (secondaryId ? `<div class="buy-loadout-weapon secondary">${getBuyItemSilhouetteSvg(secondaryId)}</div>` : '') +
        `<div class="buy-loadout-weapon melee">${getBuyItemSilhouetteSvg(knifeId)}</div>` +
      `</div>` +
      `<div class="buy-loadout-meta">${armorBadge}${kitBadge}<div class="buy-loadout-pips">${utilPips}</div></div>`;
  }

  public handleBuyByKey(
    key: number,
    phase?: string,
    phaseTimer?: number,
    playerPos?: THREE.Vector3
  ): void {
    const faction = settingsStore.settings.faction;

    // CS2 two-step buying: 1-5 picks column, then 1-6 buys item inside that column
    if (this.selectedColumn === null) {
      const col = BUY_COLUMNS.find((c) => c.key === key);
      if (!col) return;
      this.selectedColumn = col.id;
      this.refreshLiveState(
        phase ?? this.callbacks.getBuyState?.()?.phase ?? 'ROUND_LIVE',
        phaseTimer ?? this.callbacks.getBuyState?.()?.phaseTimer ?? 0,
        playerPos ?? this.callbacks.getBuyState?.()?.playerPos
      );
      return;
    }

    const catalog = getBuyCatalogForFaction(faction);
    const match = catalog.find(
      (item) => item.column === this.selectedColumn && item.slotKey === key
    );
    this.selectedColumn = null;
    if (match) {
      this.executePurchase(match.id, phase, phaseTimer, playerPos);
    } else {
      this.refreshCurrentState();
    }
  }

  public executeAutoBuy(phase?: string, phaseTimer?: number, playerPos?: THREE.Vector3): void {
    const plan = computeAutoBuySequence({
      faction: settingsStore.settings.faction,
      cash: this.economy.cash,
      currentPrimaryId: this.inventory.slots[1]?.weaponId ?? null,
      currentSecondaryId: this.inventory.slots[2]?.weaponId ?? null,
      armor: this.economy.armor,
      hasHelmet: this.economy.hasHelmet,
      hasDefuseKit: this.economy.hasDefuseKit,
      hasNightVision: this.economy.hasNightVision,
      ownedUtilities: this.economy.ownedUtilities,
    });
    for (const item of plan) {
      this.executePurchase(item, phase, phaseTimer, playerPos);
    }
  }

  public executeRebuy(phase?: string, phaseTimer?: number, playerPos?: THREE.Vector3): void {
    const plan = computeRebuySequence(
      {
        faction: settingsStore.settings.faction,
        cash: this.economy.cash,
        currentPrimaryId: this.inventory.slots[1]?.weaponId ?? null,
        currentSecondaryId: this.inventory.slots[2]?.weaponId ?? null,
        armor: this.economy.armor,
        hasHelmet: this.economy.hasHelmet,
        hasDefuseKit: this.economy.hasDefuseKit,
        hasNightVision: this.economy.hasNightVision,
        ownedUtilities: this.economy.ownedUtilities,
      },
      this.economy.rebuySnapshot
    );
    for (const item of plan) {
      this.executePurchase(item, phase, phaseTimer, playerPos);
    }
  }

  private captureRebuy(): void {
    this.economy.captureRebuySnapshot(
      this.inventory.slots[1]?.weaponId ?? null,
      this.inventory.slots[2]?.weaponId ?? null
    );
  }

  public executePurchase(
    item: string,
    phase?: string,
    phaseTimer?: number,
    playerPos?: THREE.Vector3
  ): void {
    const live = this.callbacks.getBuyState?.();
    const activePhase = phase ?? live?.phase ?? 'ROUND_LIVE';
    const activeTimer = phaseTimer ?? live?.phaseTimer ?? 0;
    const activePos = playerPos ?? live?.playerPos;

    if (activePos) {
      const check = this.economy.canBuy(activePhase, activeTimer, activePos);
      if (!check.canBuy) {
        this.triggerRejectionCue(check.reason || 'OUTSIDE BUY ZONE');
        return;
      }
    }

    // Forward authoritative buy request when connected to a multiplayer room
    this.callbacks.onOnlineBuy?.(item);

    const finalizeSuccess = () => {
      this.refreshLiveState(activePhase, activeTimer, activePos);
    };

    if (item === 'kevlar') {
      if (this.economy.armor >= 100) {
        this.triggerRejectionCue('ARMOR ALREADY FULL');
        return;
      }
      if (this.economy.spendCash(650)) {
        const prevArmor = this.economy.armor;
        const prevHelmet = this.economy.hasHelmet;
        this.economy.armor = 100;
        this.economy.recordRoundPurchase?.({
          itemId: 'kevlar',
          price: 650,
          previousArmor: prevArmor,
          previousHasHelmet: prevHelmet,
        });
        this.economy.recordEquipmentPurchase?.({
          kind: 'kevlar',
          price: 650,
          beforeArmor: prevArmor,
          beforeHelmet: prevHelmet,
          beforeKit: this.economy.hasDefuseKit,
          afterArmor: 100,
          afterHelmet: prevHelmet,
          afterKit: this.economy.hasDefuseKit,
        });
        this.captureRebuy();
        this.hud.addRadioMessage('Purchased Kevlar Vest ($650)');
        this.audio.playReload();
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
      return;
    }

    if (item === 'kevlar-helmet') {
      if (this.economy.armor >= 100 && this.economy.hasHelmet) {
        this.triggerRejectionCue('HELMET ALREADY EQUIPPED');
        return;
      }
      if (this.economy.spendCash(1000)) {
        const prevArmor = this.economy.armor;
        const prevHelmet = this.economy.hasHelmet;
        this.economy.armor = 100;
        this.economy.hasHelmet = true;
        this.economy.recordRoundPurchase?.({
          itemId: 'kevlar-helmet',
          price: 1000,
          previousArmor: prevArmor,
          previousHasHelmet: prevHelmet,
        });
        this.economy.recordEquipmentPurchase?.({
          kind: 'helmet',
          price: 1000,
          beforeArmor: prevArmor,
          beforeHelmet: prevHelmet,
          beforeKit: this.economy.hasDefuseKit,
          afterArmor: 100,
          afterHelmet: true,
          afterKit: this.economy.hasDefuseKit,
        });
        this.captureRebuy();
        this.hud.addRadioMessage('Purchased Kevlar + Tactical Helmet ($1,000)');
        this.audio.playReload();
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
      return;
    }

    if (item === 'defuse-kit') {
      if (this.economy.hasDefuseKit) {
        this.triggerRejectionCue('KIT ALREADY EQUIPPED');
        return;
      }
      const kitPrice = ECONOMY.prices.defuseKit;
      if (this.economy.spendCash(kitPrice)) {
        const prevKit = this.economy.hasDefuseKit;
        this.economy.hasDefuseKit = true;
        this.economy.recordRoundPurchase?.({ itemId: 'defuse-kit', price: kitPrice });
        this.economy.recordEquipmentPurchase?.({
          kind: 'kit',
          price: kitPrice,
          beforeArmor: this.economy.armor,
          beforeHelmet: this.economy.hasHelmet,
          beforeKit: prevKit,
          afterArmor: this.economy.armor,
          afterHelmet: this.economy.hasHelmet,
          afterKit: true,
        });
        this.captureRebuy();
        this.hud.addRadioMessage(`Purchased Fast Defusal Kit ($${kitPrice})`);
        this.audio.playReload();
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
      return;
    }

    if (item === 'nvg') {
      if (this.economy.hasNightVision) {
        this.triggerRejectionCue('NVG ALREADY EQUIPPED');
        return;
      }
      const nvgPrice = ECONOMY.prices.nightVision;
      if (this.economy.spendCash(nvgPrice)) {
        this.economy.hasNightVision = true;
        this.economy.recordRoundPurchase?.({ itemId: 'nvg', price: nvgPrice });
        this.captureRebuy();
        this.hud.addRadioMessage(`Purchased NightVision Goggles ($${nvgPrice}) — Press [N]`);
        this.audio.playNvgToggle(true);
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
      return;
    }

    if (item === 'primammo' || item === 'secammo') {
      const targetSlot: SlotNumber = item === 'primammo' ? 1 : 2;
      const slotState = this.inventory.slots[targetSlot];
      if (!slotState) {
        this.triggerRejectionCue('NO WEAPON IN SLOT');
        return;
      }
      const def = WEAPONS[slotState.weaponId];
      if (!def || def.magCapacity <= 0) {
        this.triggerRejectionCue('NO AMMO REQUIRED');
        return;
      }
      if (slotState.reserveAmmo >= def.reserveAmmo) {
        this.triggerRejectionCue('AMMO ALREADY FULL');
        return;
      }
      const clipCost =
        item === 'primammo' ? ECONOMY.prices.primaryAmmoClip : ECONOMY.prices.secondaryAmmoClip;
      if (this.economy.spendCash(clipCost)) {
        slotState.reserveAmmo = Math.min(def.reserveAmmo, slotState.reserveAmmo + def.magCapacity);
        this.hud.addRadioMessage(
          `Bought ${item === 'primammo' ? 'Primary' : 'Secondary'} Ammo Clip ($${clipCost})`
        );
        this.audio.playReload();
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
      return;
    }

    if (item in UTILITY_PRICES) {
      const utilType = item as UtilityType;
      const utilInfo = UTILITY_PRICES[utilType];
      if (!this.economy.practiceInfiniteUtility && this.economy.hasUtility(utilType)) {
        this.triggerRejectionCue('UTILITY ALREADY OWNED');
        return;
      }
      if (this.economy.spendCash(utilInfo.price)) {
        this.economy.addUtility(utilType);
        this.economy.recordRoundPurchase?.({ itemId: utilType, price: utilInfo.price });
        this.inventory.slots[4] = {
          weaponId: utilType,
          currentAmmo: 1,
          reserveAmmo: 0,
        };
        this.captureRebuy();
        this.hud.addRadioMessage(`Purchased ${utilInfo.label} ($${utilInfo.price})`);
        this.audio.playReload();
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
      return;
    }

    // Firearms & Tactical Shield
    if (WEAPONS[item]) {
      const def = WEAPONS[item];
      if (def.id === 'tactical-shield' && settingsStore.settings.faction !== 'Vanguard') {
        this.triggerRejectionCue('VANGUARD ONLY');
        return;
      }

      // CS2 [LEFT CTRL] Buy-for-Teammate drop purchase (does not replace own equipped weapon)
      if (this.buyForTeammateMode && (def.slot === 1 || def.slot === 2) && this.callbacks.onDropForTeammate) {
        if (this.economy.spendCash(def.price)) {
          this.callbacks.onDropForTeammate(def.id);
          this.hud.addRadioMessage(`Dropped ${def.name} for teammate ($${def.price})`);
          this.audio.playReload();
          finalizeSuccess();
        } else {
          this.triggerRejectionCue('INSUFFICIENT FUNDS');
        }
        return;
      }

      if (this.inventory.slots[def.slot]?.weaponId === def.id) {
        this.triggerRejectionCue('ALREADY EQUIPPED');
        return;
      }
      if (this.economy.spendCash(def.price)) {
        const slot = def.slot;
        const previousWeaponId = this.inventory.slots[slot]?.weaponId ?? null;
        this.inventory.slots[slot] = {
          weaponId: def.id,
          currentAmmo: def.magCapacity,
          reserveAmmo: def.reserveAmmo,
        };
        if (slot === 1 || slot === 2) {
          this.economy.recordRoundPurchase?.({
            itemId: def.id,
            price: def.price,
            slot,
            previousWeaponId,
          });
        } else if (def.id === 'zeus-x27') {
          this.economy.recordRoundPurchase?.({
            itemId: def.id,
            price: def.price,
          });
        }
        this.inventory.equipSlot(slot, true);
        this.callbacks.onWeaponEquipped(slot);
        this.captureRebuy();
        this.hud.addRadioMessage(`Requisitioned ${def.name} ($${def.price})`);
        this.audio.playReload();
        finalizeSuccess();
      } else {
        this.triggerRejectionCue('INSUFFICIENT FUNDS');
      }
    }
  }

  /**
   * CS2 Sell-Back / Refund: refunds 100% of an item purchased during the current round's buy window.
   */
  public executeRefund(
    itemId: string,
    phase?: string,
    phaseTimer?: number,
    playerPos?: THREE.Vector3
  ): boolean {
    const live = this.callbacks.getBuyState?.();
    const activePhase = phase ?? live?.phase ?? 'ROUND_LIVE';
    const activeTimer = phaseTimer ?? live?.phaseTimer ?? 0;
    const activePos = playerPos ?? live?.playerPos;

    if (activePos) {
      const check = this.economy.canBuy(activePhase, activeTimer, activePos);
      if (!check.canBuy) {
        this.triggerRejectionCue(check.reason || 'BUY WINDOW CLOSED');
        return false;
      }
    }

    const equipKind =
      itemId === 'kevlar'
        ? 'kevlar'
        : itemId === 'kevlar-helmet'
          ? 'helmet'
          : itemId === 'defuse-kit'
            ? 'kit'
            : null;
    if (equipKind && !this.economy.isEquipmentRefundable(equipKind)) {
      this.triggerRejectionCue('REFUND INVALIDATED BY DAMAGE');
      return false;
    }

    const record = this.economy.popRefundablePurchase?.(itemId);
    if (!record) return false;

    this.economy.addCash(record.price);

    if (itemId === 'kevlar' || itemId === 'kevlar-helmet') {
      this.economy.armor = record.previousArmor ?? 0;
      this.economy.hasHelmet = record.previousHasHelmet ?? false;
    } else if (itemId === 'defuse-kit') {
      this.economy.hasDefuseKit = false;
    } else if (itemId === 'nvg') {
      this.economy.hasNightVision = false;
    } else if (itemId === 'zeus-x27') {
      this.inventory.slots[3] = { weaponId: 'garam-karambit', currentAmmo: 1, reserveAmmo: 0 };
      this.callbacks.onWeaponEquipped(this.inventory.activeSlot);
    } else if (itemId in UTILITY_PRICES) {
      const utilType = itemId as UtilityType;
      this.economy.consumeUtility(utilType);
      if (this.inventory.slots[4]?.weaponId === utilType && !this.economy.hasUtility(utilType)) {
        this.inventory.slots[4] = null;
      }
    } else if (record.slot === 1 || record.slot === 2) {
      const prevId = record.previousWeaponId;
      if (prevId && WEAPONS[prevId]) {
        const prevDef = WEAPONS[prevId];
        this.inventory.slots[record.slot] = {
          weaponId: prevDef.id,
          currentAmmo: prevDef.magCapacity,
          reserveAmmo: prevDef.reserveAmmo,
        };
      } else if (record.slot === 1) {
        this.inventory.slots[1] = null;
        if (this.inventory.activeSlot === 1) {
          this.inventory.equipSlot(2, true);
        }
      } else {
        const fallbackPistol = settingsStore.settings.faction === 'Syndicate' ? 'glock-18' : 'usp-s';
        const pDef = WEAPONS[fallbackPistol];
        this.inventory.slots[2] = {
          weaponId: pDef.id,
          currentAmmo: pDef.magCapacity,
          reserveAmmo: pDef.reserveAmmo,
        };
      }
      this.callbacks.onWeaponEquipped(this.inventory.activeSlot);
    }

    const label = WEAPONS[itemId]?.name ?? itemId.toUpperCase();
    this.hud.addRadioMessage(`Refunded ${label} (+$${record.price})`);
    this.audio.playDryFire();
    this.refreshLiveState(activePhase, activeTimer, activePos);
    return true;
  }

  private triggerRejectionCue(reason: string): void {
    this.audio.playBuyRejection();
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.rejectionUntilMs = nowMs + 1400;

    const statusEl = document.getElementById('buy-zone-status');
    if (statusEl) {
      statusEl.textContent = `REJECTED: ${reason.toUpperCase()}`;
      statusEl.dataset.status = 'rejected';
    }
    const cashEl = document.getElementById('hud-cash');
    if (cashEl) {
      cashEl.style.color = '#ff2233';
      setTimeout(() => {
        if (cashEl) cashEl.style.color = '';
      }, 350);
    }
  }

  private bindEvents(): void {
    const buyCloseBtn = document.getElementById('buy-close-btn');
    if (buyCloseBtn) {
      buyCloseBtn.addEventListener('click', () => this.toggle(false));
    }

    const practiceBtn = document.getElementById('practice-btn');
    if (practiceBtn) {
      practiceBtn.addEventListener('click', () => {
        this.economy.devPracticeMoney();
        this.hud.addRadioMessage('Practice Mode: $16,000 Cash + Infinite Utility Granted');
        this.refreshCurrentState();
      });
    }

    const autobuyBtn = document.getElementById('autobuy-btn');
    if (autobuyBtn) {
      autobuyBtn.addEventListener('click', () => {
        const live = this.callbacks.getBuyState?.();
        this.executeAutoBuy(live?.phase, live?.phaseTimer, live?.playerPos);
      });
    }

    const rebuyBtn = document.getElementById('rebuy-btn');
    if (rebuyBtn) {
      rebuyBtn.addEventListener('click', () => {
        const live = this.callbacks.getBuyState?.();
        this.executeRebuy(live?.phase, live?.phaseTimer, live?.playerPos);
      });
    }

    const primAmmoBtn = document.getElementById('primammo-btn');
    if (primAmmoBtn) {
      primAmmoBtn.addEventListener('click', () => {
        const live = this.callbacks.getBuyState?.();
        this.executePurchase('primammo', live?.phase, live?.phaseTimer, live?.playerPos);
      });
    }

    const secAmmoBtn = document.getElementById('secammo-btn');
    if (secAmmoBtn) {
      secAmmoBtn.addEventListener('click', () => {
        const live = this.callbacks.getBuyState?.();
        this.executePurchase('secammo', live?.phase, live?.phaseTimer, live?.playerPos);
      });
    }

    const dropModeBtn = document.getElementById('buy-drop-mode-btn');
    if (dropModeBtn) {
      dropModeBtn.addEventListener('click', () => {
        this.buyForTeammateMode = !this.buyForTeammateMode;
        this.refreshCurrentState();
      });
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', (e) => {
        if (!this.isOpen) return;
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
          if (!this.buyForTeammateMode) {
            this.buyForTeammateMode = true;
            this.refreshCurrentState();
          }
        }
      });
      window.addEventListener('keyup', (e) => {
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
          if (this.buyForTeammateMode) {
            this.buyForTeammateMode = false;
            this.refreshCurrentState();
          }
        }
      });
    }

    const gridEl = document.getElementById('cs2-buy-grid');
    if (gridEl) {
      gridEl.addEventListener('click', (e) => {
        const target = e.target as { closest?: (sel: string) => Element | null } | null;
        const refundBtn = target?.closest?.('.buy-tile-refund');
        const refundId = refundBtn?.getAttribute('data-refund');
        if (refundId) {
          e.stopPropagation();
          const live = this.callbacks.getBuyState?.();
          this.executeRefund(refundId, live?.phase, live?.phaseTimer, live?.playerPos);
          return;
        }
        const card = target?.closest?.('.buy-card');
        const item = card?.getAttribute('data-buy');
        if (item) {
          this.selectedColumn = null;
          const live = this.callbacks.getBuyState?.();
          this.executePurchase(item, live?.phase, live?.phaseTimer, live?.playerPos);
        }
      });

      gridEl.addEventListener('contextmenu', (e) => {
        const target = e.target as { closest?: (sel: string) => Element | null } | null;
        const card = target?.closest?.('.buy-card.is-refundable');
        const item = card?.getAttribute('data-buy');
        if (item) {
          e.preventDefault();
          const live = this.callbacks.getBuyState?.();
          this.executeRefund(item, live?.phase, live?.phaseTimer, live?.playerPos);
        }
      });

      gridEl.addEventListener('mouseover', (e) => {
        const target = e.target as { closest?: (sel: string) => Element | null } | null;
        const card = target?.closest?.('.buy-card');
        const item = card?.getAttribute('data-buy') ?? null;
        if (item && item !== this.hoveredItemId) {
          this.hoveredItemId = item;
          this.callbacks.onItemHover?.(item);
          this.renderWeaponTooltip();
        }
      });

      gridEl.addEventListener('mouseleave', () => {
        if (this.hoveredItemId !== null) {
          this.hoveredItemId = null;
          this.callbacks.onItemHover?.(null);
          this.renderWeaponTooltip();
        }
      });
    }

    const dropStrip = document.getElementById('buy-dropped-strip');
    if (dropStrip) {
      dropStrip.addEventListener('click', (e) => {
        const btn = (e.target as HTMLElement | null)?.closest?.('.buy-drop-pick');
        const id = btn?.getAttribute('data-pickup-id');
        if (id && this.callbacks.onPickupNearbyWeapon?.(id)) {
          this.audio.playReload();
          this.refreshCurrentState();
        }
      });
    }
  }
}
