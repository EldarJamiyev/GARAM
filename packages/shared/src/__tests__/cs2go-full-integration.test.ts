import { describe, it, expect } from 'vitest';
import { MAP_REGISTRY, isValidMapId, type MapId } from '@garam/shared';

const CS2GO_MAP_IDS: readonly MapId[] = [
  'de_mirage',
  'de_vertigo',
  'de_cache',
  'cs2_dust2',
  'cs2_inferno',
  'cs2_nuke',
];

describe('CS2GO 6-Map Native Compilation & MapRegistry Integration', () => {
  it('registers all 11 maps (5 core GARAM + 6 CS2GO GLB arenas) with valid colliders and spawns', () => {
    for (const id of CS2GO_MAP_IDS) {
      expect(isValidMapId(id)).toBe(true);
      const desc = MAP_REGISTRY[id];
      expect(desc).toBeDefined();
      expect(desc.isGlbArena).toBe(true);
      expect(desc.blocks.length).toBeGreaterThan(500);
      expect(desc.colliders.length).toBe(desc.blocks.length);
      expect(desc.spawnPoints.VANGUARD_CT).toBeDefined();
      expect(desc.spawnPoints.OBSIDIAN_T).toBeDefined();
      expect(desc.tacticalBots.length).toBeGreaterThanOrEqual(10);
      expect(Object.keys(desc.aiConfig.navGraph).length).toBeGreaterThanOrEqual(16);
      expect(desc.bombsites.A.center).toBeDefined();
      expect(desc.bombsites.B.center).toBeDefined();
    }
  });

  it('preserves high-altitude vertices for de_vertigo', () => {
    const vertigo = MAP_REGISTRY.de_vertigo;
    expect(vertigo.bombsites.A.center.y).toBeGreaterThan(250);
  });
});
