import { describe, it, expect } from 'vitest';
import {
  rayCapsuleInterval,
  evaluatePlayer19Capsules,
  trace19Capsules,
  evaluateCharacterLocomotion,
  advanceCharacterPhase,
  LagCompensation,
  executeTacticalRaycast,
} from '../index.js';

describe('P2: 19-Capsule Skeletal Hitboxes, Barycentric Locomotion & Rewind Ring', () => {
  it('computes exact finite ray-capsule entry/exit intervals including inside origins', () => {
    const start = { x: 0, y: 1, z: 0 };
    const end = { x: 0, y: 2, z: 0 };
    const hit = rayCapsuleInterval(
      { origin: { x: 0, y: 1.5, z: 2 }, direction: { x: 0, y: 0, z: -1 } },
      start,
      end,
      0.25
    );
    expect(hit).not.toBeNull();
    expect(hit!.entry).toBeCloseTo(1.75, 4);
    expect(hit!.exit).toBeCloseTo(2.25, 4);

    // Inside origin retains entry = 0
    const inside = rayCapsuleInterval(
      { origin: { x: 0, y: 1.5, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      start,
      end,
      0.25
    );
    expect(inside).not.toBeNull();
    expect(inside!.entry).toBe(0);
    expect(inside!.exit).toBeCloseTo(0.25, 4);
  });

  it('evaluates all 19 anatomical capsules and resolves HEAD shots cleanly inside executeTacticalRaycast', () => {
    const feet = { x: 0, y: 0, z: -10 };
    const capsules = evaluatePlayer19Capsules(feet, 0, false, 0.25);
    expect(capsules).toHaveLength(19);

    const headCap = capsules.find((c) => c.zone === 'HEAD')!;
    const headMidY = (headCap.start.y + headCap.end.y) * 0.5;
    const hit = trace19Capsules(
      { origin: { x: 0, y: headMidY, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      capsules
    );
    expect(hit).not.toBeNull();
    expect(hit!.zone).toBe('HEAD');

    const tacHits = executeTacticalRaycast(
      { origin: { x: 0, y: headMidY, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      36,
      0.775,
      200,
      100,
      [],
      [
        {
          id: 'bot_cap',
          name: 'Bot',
          team: 'Syndicate',
          center: feet,
          hasHelmet: false,
          armor: 0,
          isDead: false,
          capsules,
        },
      ]
    );
    expect(tacHits).toHaveLength(1);
    expect(tacHits[0].hitZone).toBe('HEAD');
    expect(tacHits[0].isHeadshot).toBe(true);
  });

  it('blends barycentric 8-way stand & crouch locomotion samples and populates rewound hitboxes', () => {
    const runFwd = evaluateCharacterLocomotion(5.5, 0, 5.5, 0);
    const totalWeight = runFwd.reduce((s, m) => s + m.weight, 0);
    expect(totalWeight).toBeCloseTo(1.0, 3);
    expect(runFwd.some((m) => m.name.startsWith('run_') || m.name.startsWith('walk_'))).toBe(true);

    const crouchBlend = evaluateCharacterLocomotion(2.0, 2.0, 0, 1.0);
    expect(crouchBlend.every((m) => m.name.includes('crouch'))).toBe(true);

    const phase = advanceCharacterPhase(0.1, 0.25, runFwd);
    expect(phase).toBeGreaterThan(0.1);
    expect(phase).toBeLessThan(1.0);

    const lagComp = new LagCompensation();
    lagComp.recordSnapshot(1, 1000, [
      {
        id: 'p2',
        name: 'Op',
        team: 'Syndicate',
        x: 5,
        y: 0,
        z: -12,
        armor: 100,
        hasHelmet: true,
        isDead: false,
        isCrouched: false,
        yaw: 0.4,
      },
    ]);
    const rewound = lagComp.getRewoundTargets(1050, 1000, 40, true);
    expect(rewound).toHaveLength(1);
    expect(rewound[0].hitboxes?.head).toBeDefined();
    expect(rewound[0].capsules).toHaveLength(19);
  });
});
