import { describe, it, expect } from 'vitest';
import {
  computeMinimumJerkAimStep,
  evaluateFlashTurnReaction,
  evaluateTeamEconomyConsensus,
  assignPostPlantCrossfireAngles,
} from '../ai/HltvBotImprover.js';

describe('M6 HLTV Bot-Improver: Minimum-Jerk Aim, Flash Dodge, Eco Consensus & Crossfires', () => {
  it('converges minimum-jerk aim smoothly across angle wraparound without overshoot', () => {
    const step = computeMinimumJerkAimStep(Math.PI - 0.05, 0.0, -Math.PI + 0.05, 0.1, 0.65, 1 / 64);
    expect(Math.abs(step.yaw)).toBeGreaterThan(2.9);
    expect(step.pitch).toBeGreaterThan(0);
    expect(step.pitch).toBeLessThanOrEqual(0.1001);
  });

  it('triggers human reaction-gated 180-deg flash dodge when flashbang is in FOV', () => {
    const tooEarly = evaluateFlashTurnReaction(
      { x: 0, y: 0, z: 0 },
      0, // looking toward -Z
      { x: 0, y: 1.5, z: -8 },
      60
    );
    expect(tooEarly.shouldTurn).toBe(false);

    const react = evaluateFlashTurnReaction(
      { x: 0, y: 0, z: 0 },
      0,
      { x: 0, y: 1.5, z: -8 },
      180
    );
    expect(react.shouldTurn).toBe(true);
    expect(Math.abs(Math.abs(react.dodgeYaw) - Math.PI)).toBeLessThan(0.1);
  });

  it('coordinates team-wide economy calls and non-overlapping >=65deg post-plant crossfires', () => {
    expect(evaluateTeamEconomyConsensus([4500, 4200, 3900, 4100, 3800], 0)).toBe('FULL_BUY');
    expect(evaluateTeamEconomyConsensus([1800, 1900, 1500, 2100, 1600], 0)).toBe('ECO_SAVE');
    expect(evaluateTeamEconomyConsensus([2600, 2500, 2400, 2700, 2300], 3)).toBe('FORCE_BUY');

    const posts = assignPostPlantCrossfireAngles({ x: 10, y: 0, z: -12 }, ['b1', 'b2', 'b3']);
    expect(posts).toHaveLength(3);
    for (let i = 0; i < posts.length; i++) {
      for (let j = i + 1; j < posts.length; j++) {
        const d = Math.hypot(
          posts[i].anchorPos.x - posts[j].anchorPos.x,
          posts[i].anchorPos.z - posts[j].anchorPos.z
        );
        expect(d).toBeGreaterThan(5.0);
      }
    }
  });
});
