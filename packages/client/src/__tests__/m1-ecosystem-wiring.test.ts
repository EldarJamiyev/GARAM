import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import {
  WEAPONS,
  ARMS_RACE_LADDER,
  createDefaultLoadoutDecks,
  equipWeaponInLoadoutDeck,
  getEligibleDeckWeaponsForTier,
  sanitizeLoadoutDecks,
  encodeCrosshairShareCode,
  decodeCrosshairShareCode,
} from '@garam/shared';
import { getBuyCatalogForFaction } from '../ui/BuyMenuCatalog.js';
import { PremierVetoUI, renderPremierSpiderChartSvg } from '../ui/PremierVetoUI.js';
import { sanitizeNameTag } from '../render/SkinBaker.js';
import { PracticeSuite } from '../match/PracticeSuite.js';

describe('M1 Ecosystem Wiring: 5x3 Loadout Deck, Premier Veto, Cosmetics & PracticeSuite', () => {
  beforeEach(() => {
    delete (globalThis as Record<string, unknown>).document;
  });

  it('uses canonical WEAPONS IDs across LoadoutDeck and ARMS_RACE_LADDER and reflects swapped slots in BuyMenuCatalog', () => {
    const decks = createDefaultLoadoutDecks();
    for (const faction of ['Vanguard', 'Syndicate'] as const) {
      for (const tier of ['pistols', 'midTier', 'rifles'] as const) {
        expect(decks[faction][tier]).toHaveLength(5);
        for (const id of decks[faction][tier]) {
          expect(WEAPONS[id]).toBeDefined();
        }
      }
    }
    for (const ladderId of ARMS_RACE_LADDER) {
      expect(WEAPONS[ladderId]).toBeDefined();
    }

    const ok = equipWeaponInLoadoutDeck(decks.Vanguard, 'Vanguard', 'rifles', 0, 'aug');
    expect(ok).toBe(true);
    const catalog = getBuyCatalogForFaction('Vanguard', decks.Vanguard);
    const rifles = catalog.filter((c) => c.column === 'rifles');
    expect(rifles).toHaveLength(5);
    expect(rifles[0].id).toBe('aug');
    expect(rifles[0].slotKey).toBe(1);

    const eligibleCtRifles = getEligibleDeckWeaponsForTier('Vanguard', 'rifles');
    expect(eligibleCtRifles).toContain('clarion-famas');
    expect(eligibleCtRifles).toContain('aug');

    const sanitized = sanitizeLoadoutDecks({ Vanguard: { rifles: ['nonexistent'] } });
    expect(sanitized.Vanguard.rifles).toHaveLength(5);
    for (const id of sanitized.Vanguard.rifles) {
      expect(WEAPONS[id]).toBeDefined();
    }
  });

  it('drives interactive 7-map Premier Pick/Ban Veto to completion with Team A vs Team B radar SVG', () => {
    let completed: { mapId: string; faction: string } | null = null;
    const veto = new PremierVetoUI({
      onComplete: (mapId, startingFaction) => {
        completed = { mapId, faction: startingFaction };
      },
    });
    veto.open();
    expect(veto.banMap('de_nuke')).toBe(true);
    expect(veto.banMap('de_vertigo')).toBe(true);
    veto.stepBotAiNow();
    expect(veto.getState().phase).toBe('TEAM_A_BAN_1');
    const finalPickCandidate = veto.getState().remainingMaps[0];
    expect(veto.banMap(finalPickCandidate)).toBe(true);
    veto.stepBotAiNow();

    const st = veto.getState();
    expect(st.phase).toBe('COMPLETE');
    expect(st.selectedMap).not.toBeNull();
    expect(['Vanguard', 'Syndicate']).toContain(st.teamAStartingFaction);

    const svg = renderPremierSpiderChartSvg();
    expect(svg).toContain('<svg');
    expect(svg).toContain('DUST II');
    expect(svg).toContain('<polygon');
    expect(completed).toBeNull();
  });

  it('roundtrips Crosshair Share Codes and caps weapon Name Tags at 20 characters', () => {
    const code = encodeCrosshairShareCode({
      length: 6,
      thickness: 2,
      gap: 3,
      centerDot: true,
      outline: true,
      dynamicSpread: false,
      color: '#00ff66',
    });
    expect(code.startsWith('CSGO-')).toBe(true);
    const decoded = decodeCrosshairShareCode(code);
    expect(decoded).not.toBeNull();
    expect(decoded!.length).toBe(6);
    expect(decoded!.centerDot).toBe(true);
    expect(decoded!.color).toBe('#00ff66');

    expect(sanitizeNameTag('  <Sovereign // Ace Supreme>  ')).toHaveLength(20);
  });

  it('records grenade throws and spawns sv_showimpacts debug pairs in PracticeSuite', () => {
    const scene = new THREE.Scene();
    const suite = new PracticeSuite(scene);
    suite.showImpacts = true;
    suite.recordGrenadeThrow(
      'smoke-grenade',
      'long',
      new THREE.Vector3(1, 2, 3),
      new THREE.Vector3(0, 0.2, -1),
      new THREE.Vector3(0, 0, 0)
    );
    expect(suite.lastThrownGrenade?.type).toBe('smoke-grenade');

    suite.spawnImpactPair({ x: 4, y: 1.5, z: -8 }, 1000);
    // Client red + Server blue box added to scene
    const redOrBlueBoxes = scene.children.filter((c) => c instanceof THREE.Mesh);
    expect(redOrBlueBoxes.length).toBeGreaterThanOrEqual(2);
  });
});
