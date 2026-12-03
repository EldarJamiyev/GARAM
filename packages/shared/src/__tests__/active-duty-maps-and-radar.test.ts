import { describe, it, expect } from 'vitest';
import {
  MAP_REGISTRY,
  isValidMapId,
  findPathAStarDetailed,
} from '../index.js';

describe('CS2 Active Duty Arenas (DE_ANUBIS & DE_ANCIENT)', () => {
  it('registers de_anubis and de_ancient with 5v5 bots, bombsites, and connected A* routes', () => {
    for (const id of ['de_anubis', 'de_ancient'] as const) {
      expect(isValidMapId(id)).toBe(true);
      const desc = MAP_REGISTRY[id];
      expect(desc).toBeDefined();
      expect(desc.objectiveType).toBe('bomb');
      expect(desc.blocks.length).toBeGreaterThanOrEqual(20);
      expect(desc.colliders.length).toBe(desc.blocks.length);

      const ctBots = desc.tacticalBots.filter((b) => b.team === 'Vanguard');
      const tBots = desc.tacticalBots.filter((b) => b.team === 'Syndicate');
      expect(ctBots.length).toBe(5);
      expect(tBots.length).toBe(5);

      const pathToA = findPathAStarDetailed(
        desc.spawnPoints.OBSIDIAN_T,
        desc.bombsites.A.center,
        desc.aiConfig.navGraph,
        { blocks: desc.blocks }
      );
      expect(pathToA.reachable, `${id} T -> A must be reachable`).toBe(true);
      expect(pathToA.path.length).toBeGreaterThanOrEqual(3);

      const pathToB = findPathAStarDetailed(
        desc.spawnPoints.OBSIDIAN_T,
        desc.bombsites.B.center,
        desc.aiConfig.navGraph,
        { blocks: desc.blocks }
      );
      expect(pathToB.reachable, `${id} T -> B must be reachable`).toBe(true);
      expect(pathToB.path.length).toBeGreaterThanOrEqual(3);
    }

    // Anubis sunken canal callout check
    expect(MAP_REGISTRY.de_anubis.getCalloutName(0, -1.7, 10.5)).toBe('CANAL');
    expect(MAP_REGISTRY.de_anubis.getCalloutName(-2, 0.0, 10.5)).toBe('BRIDGE');
    expect(MAP_REGISTRY.de_ancient.getCalloutName(16, 0.0, -7)).toBe('DONUT');
  });
});
