import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RECOIL_VIEW_SCALE,
  RecoilRandom,
  SOURCE_UNIT,
  accuracyParameters,
  accuracyRecovery,
  actorSupport,
  applyArmorDamage,
  ballistics,
  computeCs2goArmorMitigation,
  computeCs2goRangeDamage,
  computeCs2goWallPenetration,
  createCs2goRecoilPrng,
  evaluateCs2goShotDamage,
  hitRegionMultiplier,
  movement,
  penetrate,
  rangeDamage,
  recoilParameters,
  slideActors,
  weapons,
} from '../index.js';
import { BakedBombDamage as Cs2goBakedBombDamageCompat } from '../compat/Cs2goSimulation.js';

describe('Sprint R3 Tier A: Headless CS2GO Simulation Reuse in @garam/shared', () => {
  it('exposes genuine CS2GO catalog constants and simulation modules', () => {
    expect(SOURCE_UNIT).toBeCloseTo(0.0254, 8);
    expect(RECOIL_VIEW_SCALE).toBe(0.45);
    expect(movement.gravity).toBeCloseTo(800 * 0.0254, 6);
    expect(weapons.length).toBeGreaterThanOrEqual(56);
    expect(ballistics.length).toBe(weapons.length);
    expect(recoilParameters.length).toBe(weapons.length);
    expect(accuracyParameters.length).toBe(weapons.length);
    expect(typeof Cs2goBakedBombDamageCompat).toBe('function');
  });

  it('evaluates rangeDamage using CS2GO 500-Source-unit exponential attenuation', () => {
    const ak = ballistics[0]!; // AK-47: damage 36, modifier 0.98
    const at500UnitsMeters = 500 * SOURCE_UNIT; // 12.7 m
    const at1000UnitsMeters = 1000 * SOURCE_UNIT; // 25.4 m

    expect(rangeDamage(ak.damage, 0, ak.modifier)).toBeCloseTo(36, 6);
    expect(rangeDamage(ak.damage, at500UnitsMeters, ak.modifier)).toBeCloseTo(36 * 0.98, 5);
    expect(rangeDamage(ak.damage, at1000UnitsMeters, ak.modifier)).toBeCloseTo(
      36 * 0.98 * 0.98,
      5
    );
    expect(computeCs2goRangeDamage(ak.damage, at500UnitsMeters, ak.modifier)).toBeCloseTo(
      rangeDamage(ak.damage, at500UnitsMeters, ak.modifier),
      8
    );
  });

  it('evaluates penetrate and stops bullets at >90 Source units or thick concrete', () => {
    const ak = ballistics[0]!; // damage 36, power 2.0

    // Thin wood panel (0.20 m ~= 7.87 Source units) allows attenuated wallbang
    const thinWood = penetrate(ak.damage, ak.power, 0.2, 'wood');
    expect(thinWood).toBeGreaterThan(0);
    expect(thinWood).toBeLessThan(ak.damage);

    // >90 Source units (> 2.286 m) strictly stops penetration regardless of material
    const over90UnitsMeters = 91 * SOURCE_UNIT;
    expect(penetrate(ak.damage, ak.power, over90UnitsMeters, 'wood')).toBe(0);
    expect(penetrate(ak.damage, ak.power, over90UnitsMeters, 'glass')).toBe(0);
    expect(penetrate(ak.damage, ak.power, over90UnitsMeters, 'concrete')).toBe(0);

    // Thick concrete (e.g. 0.75 m ~= 29.5 units, modifier 0.4) stops AK-47 completely
    expect(penetrate(ak.damage, ak.power, 0.75, 'concrete')).toBe(0);
    expect(computeCs2goWallPenetration(ak.damage, ak.power, 0.75, 'CONCRETE')).toBe(0);

    // Zero power never penetrates
    expect(penetrate(ak.damage, 0, 0.05, 'wood')).toBe(0);
  });

  it('produces deterministic sequences with RecoilRandom Park-Miller + 32-entry shuffle', () => {
    const seed = recoilParameters[0]!.seed; // AK-47 seed = 223
    const rngA = new RecoilRandom(seed);
    const rngB = new RecoilRandom(seed);
    const rngOther = new RecoilRandom(seed + 1);

    const seqA = Array.from({ length: 12 }, () => rngA.next());
    const seqB = Array.from({ length: 12 }, () => rngB.next());
    const seqOther = Array.from({ length: 12 }, () => rngOther.next());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqOther);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    const ranged = new RecoilRandom(seed).range(-70, 70);
    expect(ranged).toBeGreaterThanOrEqual(-70);
    expect(ranged).toBeLessThanOrEqual(70);

    const wrapperPrng = createCs2goRecoilPrng(seed);
    expect(wrapperPrng()).toBe(seqA[0]);
  });

  it('applies CS2GO armor, helmet, and leg mitigation via applyArmorDamage', () => {
    const ak = weapons[0]!; // armorRatio 1.55

    // Protected chest shot: armorRatio * 0.5 = 0.775 reaches health
    const chestHit = applyArmorDamage(36, 'chest', 100, true, ak.armorRatio);
    expect(chestHit.healthDamage).toBeCloseTo(36 * 0.775, 5);
    expect(chestHit.armorDamage).toBeCloseTo((36 - 36 * 0.775) * 0.5, 5);
    expect(chestHit.armor).toBeCloseTo(100 - chestHit.armorDamage, 5);

    // Headshot without helmet receives zero armor protection
    const noHelmetHead = applyArmorDamage(144, 'head', 100, false, ak.armorRatio);
    expect(noHelmetHead.healthDamage).toBe(144);
    expect(noHelmetHead.armorDamage).toBe(0);
    expect(noHelmetHead.armor).toBe(100);

    // Headshot with helmet is mitigated by Kevlar + helmet
    const helmetHead = applyArmorDamage(144, 'head', 100, true, ak.armorRatio);
    expect(helmetHead.healthDamage).toBeLessThan(144);
    expect(helmetHead.armorDamage).toBeGreaterThan(0);

    // Legs are always unarmored
    const legHit = applyArmorDamage(27, 'leg', 100, true, ak.armorRatio);
    expect(legHit.healthDamage).toBe(27);
    expect(legHit.armorDamage).toBe(0);

    // Depleted armor caps absorbed damage at 2x remaining AP
    const lowArmorHit = computeCs2goArmorMitigation(100, 'CHEST', 2, true, ak.armorRatio);
    expect(lowArmorHit.armorDamage).toBe(2);
    expect(lowArmorHit.armor).toBe(0);
    expect(lowArmorHit.healthDamage).toBe(96);
  });

  it('computes accuracyRecovery transition endpoints and BallisticsSpread shot chain', () => {
    const akRecoil = recoilParameters[0]!;
    expect(accuracyRecovery(0, 0, false, true, false)).toBeCloseTo(akRecoil.recoveryStand, 6);
    expect(accuracyRecovery(0, 5, false, true, false)).toBeCloseTo(akRecoil.recoveryStandFinal, 6);
    expect(accuracyRecovery(0, 0, true, true, false)).toBeCloseTo(akRecoil.recoveryCrouch, 6);
    expect(accuracyRecovery(0, 5, true, true, false)).toBeCloseTo(akRecoil.recoveryCrouchFinal, 6);
    expect(accuracyRecovery(0, 0, false, false, false)).toBeCloseTo(
      akRecoil.recoveryCrouch * 4,
      6
    );
    expect(accuracyRecovery(0, 3, true, true, true)).toBeCloseTo(akRecoil.recoveryStand, 6);

    const shotEval = evaluateCs2goShotDamage({
      baseDamage: 36,
      distanceMeters: 12.7,
      rangeModifier: 0.98,
      region: 'HEAD',
      headMultiplier: hitRegionMultiplier('head', 4),
      armor: 100,
      hasHelmet: true,
      armorRatio: 1.55,
      barrier: {
        thicknessMeters: 0.15,
        material: 'WOOD_THIN',
        penetrationPower: 2.0,
      },
    });
    expect(shotEval.rangedDamage).toBeCloseTo(36 * 0.98, 5);
    expect(shotEval.postBarrierDamage).toBeLessThan(shotEval.rangedDamage);
    expect(shotEval.postRegionDamage).toBeCloseTo(shotEval.postBarrierDamage * 4, 5);
    expect(shotEval.healthDamage).toBeGreaterThan(0);
    expect(shotEval.armorDamage).toBeGreaterThan(0);
  });

  it('exposes actorSupport and slideActors for pure headless actor collision', () => {
    const actor = { x: 0, y: 0, z: 2, height: 1.8, radius: 0.3, id: 1 };
    expect(actorSupport(0, 2, 1.82, 1.79, [actor], 0.3, false)).toBe(1.8);

    const end = { x: 0, y: 0.2, z: 2.0 };
    const slide = slideActors({ x: 0, y: 0.2, z: 0 }, end, 1.8, [actor], 0.3);
    expect(slide.hitZ).toBe(true);
    expect(end.z).toBeLessThan(1.45);
  });

  it('guarantees ZERO three.js imports or runtime dependencies in @garam/shared', () => {
    const sharedRoot = path.resolve(__dirname, '../..');
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(sharedRoot, 'package.json'), 'utf8')
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkgJson.dependencies?.three).toBeUndefined();
    expect(pkgJson.devDependencies?.three).toBeUndefined();

    const srcDir = path.join(sharedRoot, 'src');
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|mts|js|mjs|cjs)$/.test(entry.name) && !full.includes('__tests__')) {
          files.push(full);
        }
      }
    };
    walk(srcDir);

    const threeImportRegex =
      /\bfrom\s+['"]three(?:\/[^'"]*)?['"]|\bimport\s*\(\s*['"]three(?:\/[^'"]*)?['"]\s*\)|\brequire\s*\(\s*['"]three(?:\/[^'"]*)?['"]\s*\)/;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(threeImportRegex.test(content), `Unexpected 'three' import in ${file}`).toBe(false);
    }
  });
});
