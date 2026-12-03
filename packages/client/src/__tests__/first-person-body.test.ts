import { describe, it, expect } from 'vitest';
import { FirstPersonBodyRig } from '../render/FirstPersonBodyRig.js';

describe('CS2 FirstPersonBodyRig & Tactical World Self-Shadow Caster', () => {
  it('updates stride/crouch/faction cleanly, configures shadow-only upper caster, and disposes resources', () => {
    const rig = new FirstPersonBodyRig();
    expect(rig.isShadowOnlyCasterConfigured()).toBe(true);
    expect(rig.root.userData.ignoreBulletRaycast).toBe(true);

    rig.update({
      feetX: 12.5,
      feetY: 0,
      feetZ: -8.2,
      yaw: 0.75,
      pitch: -0.65,
      isCrouching: false,
      isGrounded: true,
      horizontalSpeed: 5.2,
      distanceTraveled: 4.5,
      faction: 'Syndicate',
      visible: true,
    });

    expect(rig.root.visible).toBe(true);
    expect(rig.root.position.x).toBeCloseTo(12.5, 4);
    expect(rig.root.rotation.y).toBeCloseTo(0.75, 4);

    rig.update({
      feetX: 12.5,
      feetY: 0,
      feetZ: -8.2,
      yaw: 0.75,
      pitch: 0,
      isCrouching: true,
      isGrounded: true,
      horizontalSpeed: 0,
      distanceTraveled: 4.5,
      faction: 'Vanguard',
      visible: false,
    });
    expect(rig.root.visible).toBe(false);

    expect(() => rig.dispose()).not.toThrow();
  });
});
