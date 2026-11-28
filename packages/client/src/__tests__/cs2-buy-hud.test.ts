import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import type { BotEntity } from '../maps/CsOfficeMap.js';
import {
  CS2_TEAMMATE_COLORS,
  buildTeamHeaderRosters,
  computeTeammateItemOwners,
} from '../ui/TeamLoadoutTracker.js';
import {
  computeBuyTileStates,
  getBuyCatalogForFaction,
  getBuyItemTooltipMeta,
  getRefundArrowSvg,
} from '../ui/BuyMenuCatalog.js';
import { EconomyManager } from '../match/EconomyManager.js';
import { InventoryManager } from '../combat/InventoryManager.js';
import { BuyMenuUI } from '../ui/BuyMenuUI.js';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';
import { HUDManager } from '../ui/HUDManager.js';
import { OperatorArmIK, type ArmIKBindings } from '../render/OperatorArmIK.js';

function makeBot(overrides: Partial<BotEntity> & { id: string; name: string; team: 'Vanguard' | 'Syndicate' }): BotEntity {
  return {
    mesh: new THREE.Group(),
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    hp: 100,
    armor: 100,
    hasHelmet: true,
    isDead: false,
    yaw: 0,
    aimYaw: 0,
    aimPitch: 0,
    targetYaw: 0,
    state: 'PATROL',
    waypointIndex: 0,
    fireCooldown: 0,
    reactionTimer: 0,
    sawPlayerThisFrame: false,
    lastKnownPlayerPos: null,
    kills: 0,
    deaths: 0,
    weaponId: overrides.team === 'Vanguard' ? 'vanguard-m4' : 'garam-47',
    ...overrides,
  } as BotEntity;
}

function createHeadlessBuyMenu() {
  if (typeof globalThis.document === 'undefined') {
    (globalThis as unknown as { document: { getElementById: () => null } }).document = {
      getElementById: () => null,
    };
  }
  const economy = new EconomyManager();
  economy.cash = 16000;
  economy.armor = 0;
  economy.hasHelmet = false;
  economy.hasDefuseKit = false;
  economy.ownedUtilities = {
    'smoke-grenade': 0,
    'flashbang': 0,
    'he-grenade': 0,
    'molotov': 0,
    'incendiary': 0,
    'decoy': 0,
    'healthshot': 0,
  };
  const inventory = new InventoryManager();
  inventory.slots[1] = null;
  inventory.slots[2] = { weaponId: 'usp-s', currentAmmo: 12, reserveAmmo: 24 };
  inventory.equipSlot(2, true);

  const audio = {
    playReload: vi.fn(),
    playDryFire: vi.fn(),
    playBuyRejection: vi.fn(),
    playNvgToggle: vi.fn(),
  } as unknown as ProceduralAudio;

  const hud = {
    addRadioMessage: vi.fn(),
  } as unknown as HUDManager;

  const onWeaponEquipped = vi.fn();
  const onDropForTeammate = vi.fn(() => true);
  const buyMenu = new BuyMenuUI(economy, inventory, audio, hud, {
    onTogglePointerLock: vi.fn(),
    onWeaponEquipped,
    onDropForTeammate,
    getBuyState: () => ({
      phase: 'FREEZE_TIME',
      phaseTimer: 12,
      playerPos: new THREE.Vector3(0, 0, 0),
    }),
  });

  return { economy, inventory, audio, hud, buyMenu, onWeaponEquipped, onDropForTeammate };
}

function buildSyntheticXAxisKutuzaRig(): THREE.Group {
  const root = new THREE.Group();
  const spine2 = new THREE.Bone();
  spine2.name = 'spine_2';
  spine2.position.set(0, 1.32, 0);
  root.add(spine2);

  const makeArm = (side: 'l' | 'r') => {
    const sign = side === 'l' ? 1 : -1;
    const clav = new THREE.Bone();
    clav.name = `clavicle_${side}`;
    clav.position.set(sign * 0.08, 0.14, 0);
    spine2.add(clav);

    const upper = new THREE.Bone();
    upper.name = `arm_upper_${side}`;
    upper.position.set(sign * 0.12, 0, 0);
    clav.add(upper);

    const lower = new THREE.Bone();
    lower.name = `arm_lower_${side}`;
    lower.position.set(sign * 0.28, 0, 0);
    upper.add(lower);

    const twist = new THREE.Bone();
    twist.name = `arm_lower_${side}_twist`;
    twist.position.set(sign * 0.14, 0, 0);
    lower.add(twist);

    const hand = new THREE.Bone();
    hand.name = `hand_${side}`;
    hand.position.set(sign * 0.27, 0, 0);
    lower.add(hand);

    for (const f of ['index', 'middle', 'ring', 'pinky']) {
      const f0 = new THREE.Bone();
      f0.name = `finger_${f}_0_${side}`;
      f0.position.set(sign * 0.07, 0, 0);
      hand.add(f0);

      const f1 = new THREE.Bone();
      f1.name = `finger_${f}_1_${side}`;
      f1.position.set(sign * 0.03, 0, 0);
      f0.add(f1);
    }

    const thumb0 = new THREE.Bone();
    thumb0.name = `finger_thumb_0_${side}`;
    thumb0.position.set(sign * 0.03, -0.02, 0.02);
    hand.add(thumb0);
  };

  makeArm('l');
  makeArm('r');
  return root;
}

describe('CS2 Top Equipment Bar, Buy Menu Refund/Drop/Tooltip & Showcase Rig', () => {
  it('builds 5v5 rosters with CS2 teammate colors and computes live teammate ownership dots', () => {
    const bots: BotEntity[] = [
      makeBot({ id: 'ct-1', name: 'BOT Alpha', team: 'Vanguard', weaponId: 'sovereign-awp', armor: 100, hasHelmet: true }),
      makeBot({ id: 'ct-2', name: 'BOT Bravo', team: 'Vanguard', weaponId: 'clarion-famas', armor: 100, hasHelmet: false }),
      makeBot({ id: 'ct-3', name: 'BOT Charlie', team: 'Vanguard', weaponId: 'm4a4', isDead: true }),
      makeBot({ id: 'ct-4', name: 'BOT Delta', team: 'Vanguard', weaponId: 'vanguard-m4' }),
      makeBot({ id: 't-1', name: 'BOT Viper', team: 'Syndicate', weaponId: 'garam-47' }),
      makeBot({ id: 't-2', name: 'BOT Ghost', team: 'Syndicate', weaponId: 'garam-47' }),
      makeBot({ id: 't-3', name: 'BOT Razor', team: 'Syndicate', weaponId: 'defender-galil' }),
      makeBot({ id: 't-4', name: 'BOT Onyx', team: 'Syndicate', weaponId: 'sovereign-awp' }),
      makeBot({ id: 't-5', name: 'BOT Shade', team: 'Syndicate', weaponId: 'p90' }),
    ];

    const rosters = buildTeamHeaderRosters(
      {
        name: 'Operator',
        faction: 'Vanguard',
        isAlive: true,
        cash: 4650,
        primaryWeaponId: 'vanguard-m4',
        secondaryWeaponId: 'usp-s',
        armor: 100,
        hasHelmet: true,
        hasDefuseKit: true,
        ownedUtilities: { flashbang: 1, 'smoke-grenade': 1, 'he-grenade': 0, molotov: 0 },
      },
      bots
    );

    expect(rosters.vanguard).toHaveLength(5);
    expect(rosters.syndicate).toHaveLength(5);
    expect(rosters.allies).toBe(rosters.vanguard);
    expect(rosters.vanguard[0].isLocal).toBe(true);
    expect(rosters.vanguard[0].color).toBe(CS2_TEAMMATE_COLORS[0]);
    expect(rosters.vanguard[1].color).toBe(CS2_TEAMMATE_COLORS[1]);

    const owners = computeTeammateItemOwners(rosters.allies);
    expect(owners['sovereign-awp']).toEqual([CS2_TEAMMATE_COLORS[1]]);
    expect(owners['clarion-famas']).toEqual([CS2_TEAMMATE_COLORS[2]]);
    // Dead teammate (ct-3) must NOT show up as owning m4a4
    expect(owners['m4a4']).toBeUndefined();
    // Local + ct-4 both own vanguard-m4
    expect(owners['vanguard-m4']).toEqual([CS2_TEAMMATE_COLORS[0], CS2_TEAMMATE_COLORS[4]]);
    expect(owners['kevlar-helmet']).toContain(CS2_TEAMMATE_COLORS[0]);
    expect(owners['kevlar']).toEqual([CS2_TEAMMATE_COLORS[2]]);
    expect(owners['defuse-kit']).toContain(CS2_TEAMMATE_COLORS[0]);
  });

  it('provides rich tooltip metadata, refund arrow SVG, and drop-mode/refund tile states for all catalog items', () => {
    expect(getRefundArrowSvg()).toContain('<svg');

    for (const faction of ['Vanguard', 'Syndicate'] as const) {
      const catalog = getBuyCatalogForFaction(faction);
      for (const item of catalog) {
        const tip = getBuyItemTooltipMeta(item.id);
        expect(tip.title.length).toBeGreaterThan(0);
        expect(tip.bullets[0].length).toBeGreaterThan(5);
        expect(tip.bullets[1].length).toBeGreaterThan(5);
        expect(tip.difficulty).toBeGreaterThanOrEqual(1);
        expect(tip.difficulty).toBeLessThanOrEqual(5);
      }
    }

    const catalog = getBuyCatalogForFaction('Vanguard');
    const tiles = computeBuyTileStates(catalog, {
      faction: 'Vanguard',
      cash: 6000,
      armor: 100,
      hasHelmet: true,
      hasDefuseKit: false,
      hasNightVision: false,
      ownedUtilities: { flashbang: 1 },
      equippedPrimaryId: 'vanguard-m4',
      equippedSecondaryId: 'usp-s',
      canBuyInZone: true,
      refundableItemIds: new Set(['vanguard-m4', 'flashbang']),
      teammateOwners: { 'sovereign-awp': ['#c084fc', '#4ade80'] },
      buyForTeammateMode: true,
    });

    const m4Tile = tiles.find((t) => t.item.id === 'vanguard-m4')!;
    expect(m4Tile.isOwnedOrEquipped).toBe(true);
    expect(m4Tile.isRefundable).toBe(true);
    // In Buy-for-Teammate mode, even an owned affordable weapon becomes buyable in green!
    expect(m4Tile.isDropModeBuyable).toBe(true);
    expect(m4Tile.isDisabled).toBe(false);

    const awpTile = tiles.find((t) => t.item.id === 'sovereign-awp')!;
    expect(awpTile.teammateColors).toEqual(['#c084fc', '#4ade80']);
    expect(awpTile.isDropModeBuyable).toBe(true);

    const flashTile = tiles.find((t) => t.item.id === 'flashbang')!;
    expect(flashTile.isRefundable).toBe(true);
    // Grenades are not weapon drop-mode items
    expect(flashTile.isDropModeBuyable).toBe(false);
  });

  it('supports 100% round purchase refunding and clears refundability between rounds', () => {
    const { economy, inventory, buyMenu } = createHeadlessBuyMenu();
    const startCash = economy.cash;

    // Buy Kevlar+Helmet, Defuse Kit, Flashbang, and FAMAS
    buyMenu.executePurchase('kevlar-helmet', 'FREEZE_TIME', 10);
    buyMenu.executePurchase('defuse-kit', 'FREEZE_TIME', 10);
    buyMenu.executePurchase('flashbang', 'FREEZE_TIME', 10);
    buyMenu.executePurchase('clarion-famas', 'FREEZE_TIME', 10);

    expect(inventory.slots[1]?.weaponId).toBe('clarion-famas');
    expect(economy.hasHelmet).toBe(true);
    expect(economy.hasDefuseKit).toBe(true);
    expect(economy.hasUtility('flashbang')).toBe(true);
    expect(economy.isRefundable('clarion-famas')).toBe(true);
    expect(economy.isRefundable('flashbang')).toBe(true);
    expect(economy.cash).toBeLessThan(startCash);

    // Refund all 4 items in reverse order and confirm 100% cash + state restoration
    expect(buyMenu.executeRefund('clarion-famas', 'FREEZE_TIME', 10)).toBe(true);
    expect(inventory.slots[1]).toBeNull();
    expect(buyMenu.executeRefund('flashbang', 'FREEZE_TIME', 10)).toBe(true);
    expect(economy.hasUtility('flashbang')).toBe(false);
    expect(buyMenu.executeRefund('defuse-kit', 'FREEZE_TIME', 10)).toBe(true);
    expect(economy.hasDefuseKit).toBe(false);
    expect(buyMenu.executeRefund('kevlar-helmet', 'FREEZE_TIME', 10)).toBe(true);
    expect(economy.armor).toBe(0);
    expect(economy.hasHelmet).toBe(false);
    expect(economy.cash).toBe(startCash);

    // Re-buy and simulate round reset -> no longer refundable
    buyMenu.executePurchase('sovereign-awp', 'FREEZE_TIME', 10);
    expect(economy.isRefundable('sovereign-awp')).toBe(true);
    economy.clearRoundPurchases();
    expect(economy.isRefundable('sovereign-awp')).toBe(false);
    expect(buyMenu.executeRefund('sovereign-awp', 'FREEZE_TIME', 10)).toBe(false);
  });

  it('drops weapon for teammate without replacing own weapon when Buy-for-Teammate mode is active', () => {
    const { economy, inventory, buyMenu, onDropForTeammate } = createHeadlessBuyMenu();

    buyMenu.executePurchase('vanguard-m4', 'FREEZE_TIME', 10);
    expect(inventory.slots[1]?.weaponId).toBe('vanguard-m4');
    const cashAfterM4 = economy.cash;

    buyMenu.buyForTeammateMode = true;
    buyMenu.executePurchase('sovereign-awp', 'FREEZE_TIME', 10);

    expect(onDropForTeammate).toHaveBeenCalledTimes(1);
    expect(onDropForTeammate).toHaveBeenCalledWith('sovereign-awp');
    expect(inventory.slots[1]?.weaponId).toBe('vanguard-m4');
    expect(economy.cash).toBe(cashAfterM4 - 4750);

    // Hover preview prioritizes hovered firearm, otherwise falls back to equipped weapon
    buyMenu.hoveredItemId = 'sovereign-awp';
    expect(buyMenu.getPreviewWeaponId()).toBe('sovereign-awp');
    buyMenu.hoveredItemId = 'kevlar-helmet';
    expect(buyMenu.getPreviewWeaponId()).toBe('vanguard-m4');
  });

  it('curls Kutuza X-axis fingers around Z and angles rifles diagonally in Buy Menu showcaseMode', () => {
    const syntheticRig = buildSyntheticXAxisKutuzaRig();
    const fingersL: { bone: THREE.Object3D; baseQuat: THREE.Quaternion }[] = [];
    const fingersR: { bone: THREE.Object3D; baseQuat: THREE.Quaternion }[] = [];
    syntheticRig.traverse((obj) => {
      if (obj.name.startsWith('finger_') && obj.name.endsWith('_l')) {
        fingersL.push({ bone: obj, baseQuat: obj.quaternion.clone() });
      } else if (obj.name.startsWith('finger_') && obj.name.endsWith('_r')) {
        fingersR.push({ bone: obj, baseQuat: obj.quaternion.clone() });
      }
    });

    const bindings: ArmIKBindings = {
      root: syntheticRig,
      spineAnchor: syntheticRig.getObjectByName('spine_2')!,
      armUpperL: syntheticRig.getObjectByName('arm_upper_l')!,
      armLowerL: syntheticRig.getObjectByName('arm_lower_l')!,
      handL: syntheticRig.getObjectByName('hand_l')!,
      armUpperR: syntheticRig.getObjectByName('arm_upper_r')!,
      armLowerR: syntheticRig.getObjectByName('arm_lower_r')!,
      handR: syntheticRig.getObjectByName('hand_r')!,
      armLowerTwistL: [syntheticRig.getObjectByName('arm_lower_l_twist')!],
      armLowerTwistR: [syntheticRig.getObjectByName('arm_lower_r_twist')!],
      fingersL,
      fingersR,
    };

    const armIK = new OperatorArmIK(bindings);
    armIK.attachWeaponObject(new THREE.Group(), 'sovereign-awp');

    const idlePose = {
      aimPitch: 0,
      sprintBlend: 0,
      recoilKick: 0,
      reloadBlend: 0,
      crouchBlend: 0,
      lodLevel: 0 as const,
    };

    // Normal forward-aim pose
    armIK.setShowcaseMode(false);
    armIK.solve(idlePose);
    const forwardPoseRotY = armIK.chestWeaponMount.rotation.y;

    // Buy Menu showcase diagonal pose
    armIK.setShowcaseMode(true);
    armIK.solve(idlePose);
    const showcaseRotY = armIK.chestWeaponMount.rotation.y;

    expect(Math.abs(showcaseRotY - forwardPoseRotY)).toBeGreaterThan(0.5);

    // Kutuza finger bones ending in `_l` and `_r` curl cleanly around Z on X-axis rigs
    const fingerIndexL = syntheticRig.getObjectByName('finger_index_0_l')!;
    const fingerMiddleR = syntheticRig.getObjectByName('finger_middle_0_r')!;
    expect(Math.abs(fingerIndexL.rotation.z)).toBeGreaterThan(0.3);
    expect(Math.abs(fingerMiddleR.rotation.z)).toBeGreaterThan(0.3);
  });
});
