import { describe, it, expect } from 'vitest';
import {
  KINEMATICS,
  KinematicPlayerController,
  PlayerInput,
  computeSubtickFraction,
  stepSubtickKinematics,
  resolvePlayerBoostSupport,
  validateClientPacket,
  type BoostCarrierActor,
} from '../index.js';

describe('CS2 Sub-Tick Input/Movement Split & Player Boost/Run-Boost Kinematics', () => {
  it('computes clamped intra-tick fractions in [0, 0.9999]', () => {
    const tickMs = (1 / 128) * 1000;
    expect(computeSubtickFraction(1000, 1000, tickMs)).toBe(0);
    expect(computeSubtickFraction(1000 + tickMs * 0.5, 1000, tickMs)).toBeCloseTo(0.5, 4);
    expect(computeSubtickFraction(1000 + tickMs * 1.5, 1000, tickMs)).toBe(0.9999);
    expect(computeSubtickFraction(995, 1000, tickMs)).toBe(0);
  });

  it('evaluates mid-tick counter-strafe + fire at exact sub-tick fraction while preserving t=0 prevState', () => {
    const dt = 1 / 128;
    const ctrlSubtick = new KinematicPlayerController(0, 0, 0);
    const ctrlDiscrete = new KinematicPlayerController(0, 0, 0);

    // Give both controllers identical rightward strafe speed (4.5 m/s)
    ctrlSubtick.state.vx = 4.5;
    ctrlDiscrete.state.vx = 4.5;

    const initialInput: PlayerInput = {
      forward: false,
      backward: false,
      left: false,
      right: true,
      jump: false,
      crouch: false,
      walk: false,
      yaw: 0,
      pitch: 0,
    };

    // At 20% of the tick: release Right, press Left (counter-strafe), then click Fire at 85% of the tick
    const res = stepSubtickKinematics(
      ctrlSubtick,
      initialInput,
      [
        { action: 'right', pressed: false, fraction: 0.2, yaw: 0, pitch: 0 },
        { action: 'left', pressed: true, fraction: 0.2, yaw: 0, pitch: 0 },
        { action: 'fire', pressed: true, fraction: 0.85, yaw: 0.12, pitch: -0.05 },
      ],
      dt,
      KINEMATICS.SPEED_RIFLE
    );

    ctrlDiscrete.update(initialInput, dt, KINEMATICS.SPEED_RIFLE);

    expect(res.substepsExecuted).toBeGreaterThanOrEqual(2);
    expect(res.evaluatedShot).not.toBeNull();
    expect(res.evaluatedShot!.fraction).toBeCloseTo(0.85, 4);
    expect(res.evaluatedShot!.yaw).toBeCloseTo(0.12, 4);
    // Counter-strafing at t=0.2 decelerates velocity well below the discrete non-split tick
    expect(res.evaluatedShot!.horizontalSpeed).toBeLessThan(ctrlDiscrete.getHorizontalSpeed());
    // prevState remains anchored at t=0 (x=0) for jitter-free render interpolation
    expect(ctrlSubtick.prevState.x).toBe(0);
  });

  it('supports 2-man teammate head boost, platform carry, run-boost momentum transfer, and 3-man anti-totem slide', () => {
    const dt = 1 / 128;
    const topPlayer = new KinematicPlayerController(5.0, 1.85, 5.0);
    topPlayer.state.isGrounded = false;
    topPlayer.state.vy = -1.2;

    const carrier: BoostCarrierActor = {
      id: 'teammate_1',
      x: 5.0,
      y: 0,
      z: 5.0,
      vx: 4.8,
      vz: 0,
      height: KINEMATICS.CAPSULE_HEIGHT_STAND,
      isDead: false,
    };

    // 1. 2-man boost snaps onto teammate head and carries horizontally
    const boostRes = resolvePlayerBoostSupport(topPlayer, [carrier], dt, KINEMATICS.SPEED_RIFLE, []);
    expect(boostRes.isBoosted).toBe(true);
    expect(boostRes.carrierId).toBe('teammate_1');
    expect(topPlayer.state.isGrounded).toBe(true);
    expect(topPlayer.state.y).toBeCloseTo(KINEMATICS.CAPSULE_HEIGHT_STAND, 4);
    expect(topPlayer.state.x).toBeCloseTo(5.0 + 4.8 * dt, 5);

    // 2. Jumping off moving carrier triggers CS2 Run-Boost horizontal velocity transfer
    topPlayer.state.vx = 4.8;
    topPlayer.state.vy = KINEMATICS.JUMP_VELOCITY;
    topPlayer.state.isGrounded = false;
    const runBoostRes = resolvePlayerBoostSupport(
      topPlayer,
      [carrier],
      dt,
      KINEMATICS.SPEED_RIFLE,
      [],
      'teammate_1'
    );
    expect(runBoostRes.runBoostApplied).toBe(true);
    expect(topPlayer.getHorizontalSpeed()).toBeGreaterThan(KINEMATICS.SPEED_RIFLE);
    expect(topPlayer.getHorizontalSpeed()).toBeLessThanOrEqual(KINEMATICS.SPEED_RIFLE * 1.48 + 1e-4);

    // 3. Attempting a 3-man totem (carrier already boosted) slides the 3rd player off
    const thirdPlayer = new KinematicPlayerController(5.05, KINEMATICS.CAPSULE_HEIGHT_STAND * 2, 5.0);
    thirdPlayer.state.isGrounded = false;
    thirdPlayer.state.vy = -0.5;
    const boostedCarrier: BoostCarrierActor = {
      ...carrier,
      y: KINEMATICS.CAPSULE_HEIGHT_STAND,
      isBoosted: true,
    };
    const totemRes = resolvePlayerBoostSupport(thirdPlayer, [boostedCarrier], dt, KINEMATICS.SPEED_RIFLE, []);
    expect(totemRes.isBoosted).toBe(false);
    expect(totemRes.antiTotemSlid).toBe(true);
    expect(thirdPlayer.getHorizontalSpeed()).toBeGreaterThan(3.0);
  });

  it('validates subtickEvents on input packets and subtickFraction on fire packets cleanly', () => {
    const validInput = validateClientPacket({
      type: 'input',
      seq: 42,
      timestamp: 123456,
      weaponId: 'garam-47',
      input: {
        forward: true,
        backward: false,
        left: false,
        right: false,
        jump: false,
        crouch: false,
        walk: false,
        yaw: 0.5,
        pitch: -0.1,
      },
      subtickEvents: [
        { action: 'left', pressed: true, fraction: 0.42, yaw: 0.5, pitch: -0.1 },
      ],
    });
    expect(validInput).not.toBeNull();
    if (validInput && validInput.type === 'input') {
      expect(validInput.subtickEvents).toHaveLength(1);
      expect(validInput.subtickEvents![0].fraction).toBeCloseTo(0.42, 4);
    }

    const invalidFraction = validateClientPacket({
      type: 'fire',
      seq: 7,
      targetServerTime: 123456,
      weaponId: 'garam-47',
      direction: { x: 0, y: 0, z: -1 },
      yaw: 0,
      pitch: 0,
      subtickFraction: 1.5,
    });
    expect(invalidFraction).toBeNull();
  });
});
