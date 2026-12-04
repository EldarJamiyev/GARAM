import { describe, it, expect } from 'vitest';
import { UnsurfMovementAdapter } from '../physics/UnsurfMovementAdapter.js';
import {
  encodeCrosshairShareCode,
  decodeCrosshairShareCode,
  crosshairSpecToConVars,
  encodeMatch,
  decodeMatchShareCode,
  type ShareableCrosshairSpec,
} from '../ui/CrosshairShareCode.js';
import {
  encodeCs2InspectLink,
  decodeCs2InspectLink,
  ProtobufReader,
  ProtobufWriter,
  UrlAnalyzer,
  decodeMaskedFromAnalyzed,
} from '../economy/InspectLinkCodec.js';
import {
  ensureCs2EconomyLoaded,
  createCs2Veto,
  parseCs2KeyValues,
  parseCs2KeyValues3,
  CS2VetoType,
  CS2VetoAction,
} from '../economy/Cs2LibBridge.js';
import type { PlayerInput } from '../physics/KinematicPlayerController.js';

const IDLE_INPUT: PlayerInput = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  crouch: false,
  walk: false,
  yaw: 0,
  pitch: 0,
};

describe('Sprint R2 Upstream Libraries Integration', () => {
  it('simulates 128Hz Source movement, jump, and AABB wall collision via @unsurf/cs-movement (UnsurfMovementAdapter)', () => {
    const adapter = new UnsurfMovementAdapter(
      [
        {
          minX: 2.0,
          maxX: 4.0,
          minY: 0,
          maxY: 3.0,
          minZ: -4.0,
          maxZ: 4.0,
        },
      ],
      { minX: -20, maxX: 20, minZ: -20, maxZ: 20, floorY: 0 },
      { x: 0, y: 0, z: 0 }
    );

    // stepFixedAccumulator clamps frameDt to 0.1s per call and carries remainder across calls (0.3s * 128Hz = 38 ticks)
    let totalTicks = 0;
    for (let i = 0; i < 3; i++) {
      totalTicks += adapter.stepFixedAccumulator({ ...IDLE_INPUT, forward: true }, 0.1);
    }
    expect(totalTicks).toBe(38);

    const moved = adapter.getSnapshot();
    expect(moved.horizontalSpeedMeters).toBeGreaterThan(0.5);
    expect(moved.isGrounded).toBe(true);

    // Jump transitions player airborne
    const jumped = adapter.step({ ...IDLE_INPUT, forward: true, jump: true });
    expect(jumped.vy).toBeGreaterThan(0);
    expect(jumped.isGrounded).toBe(false);

    // Reset and check interpolation bounds
    adapter.reset(0, 0, 0);
    const interp = adapter.getInterpolatedPosition(0.5);
    expect(interp.x).toBeCloseTo(0, 4);
    expect(interp.eyeY).toBeGreaterThan(1.0);
  });

  it('encodes/decodes CS:GO/CS2 crosshair and match share codes via csgo-sharecode (CrosshairShareCode)', () => {
    const spec: ShareableCrosshairSpec = {
      thickness: 1.0,
      length: 3.5,
      gap: -2.0,
      outline: true,
      centerDot: false,
      dynamicSpread: false,
      color: '#00ff66',
    };

    const code = encodeCrosshairShareCode(spec);
    expect(code).toMatch(/^CSGO-[A-Za-z0-9]{5}(?:-[A-Za-z0-9]{5}){4}$/);

    const decoded = decodeCrosshairShareCode(code);
    expect(decoded).toEqual(spec);

    const convars = crosshairSpecToConVars(spec);
    expect(convars).toContain('cl_crosshairgap');
    expect(convars).toContain('cl_crosshairthickness');

    const matchCode = encodeMatch({
      matchId: 3566510798932803793n,
      reservationId: 3566515984560554087n,
      tvPort: 1337,
    });
    expect(matchCode).toMatch(/^CSGO-/);
    const decodedMatch = decodeMatchShareCode(matchCode);
    expect(decodedMatch.matchId).toBe(3566510798932803793n);
    expect(decodedMatch.reservationId).toBe(3566515984560554087n);
    expect(decodedMatch.tvPort).toBe(1337);
  });

  it('encodes/decodes masked inspect URLs, protobuf payloads, stickers, and keychains via @garam/vendor-cs2-inspect (InspectLinkCodec)', () => {
    const url = encodeCs2InspectLink({
      weaponId: 'sovereign-awp',
      paintindex: 344,
      paintseed: 777,
      paintwear: 0.042,
      rarity: 6,
      quality: 9,
      statTrak: true,
      statTrakKills: 420,
      customName: 'Dragon Lore',
      stickers: [{ slot: 0, stickerId: 76, wear: 0.0, scale: 1.0, rotation: 0 }],
      keychains: [{ slot: 0, charmId: 19, pattern: 500 }],
    });

    const analyzer = new UrlAnalyzer();
    const analyzed = analyzer.analyzeInspectUrl(url);
    expect(analyzed.url_type).toBe('masked');
    expect(analyzed.hex_data).toBeTruthy();

    const rawEcon = decodeMaskedFromAnalyzed(analyzed);
    expect(rawEcon.defindex).toBe(9);
    expect(rawEcon.paintindex).toBe(344);
    expect(rawEcon.keychains?.[0]?.sticker_id).toBe(19);
    expect(rawEcon.keychains?.[0]?.pattern).toBe(500);

    // Direct ProtobufWriter/ProtobufReader round-trip
    const protoBytes = ProtobufWriter.encodeItemData(rawEcon);
    const reDecoded = ProtobufReader.decodeItemData(protoBytes);
    expect(reDecoded.paintseed).toBe(777);

    // Codec high-level round-trip
    const decoded = decodeCs2InspectLink(url);
    expect(decoded).not.toBeNull();
    expect(decoded!.weaponId).toBe('sovereign-awp');
    expect(decoded!.paintindex).toBe(344);
    expect(decoded!.paintseed).toBe(777);
    expect(decoded!.paintwear).toBeCloseTo(0.042, 3);
    expect(decoded!.statTrak).toBe(true);
    expect(decoded!.statTrakKills).toBe(420);
    expect(decoded!.customName).toBe('Dragon Lore');
    expect(decoded!.stickers[0].stickerId).toBe(76);
    expect(decoded!.keychains[0]).toEqual({ slot: 0, charmId: 19, pattern: 500 });

    // Unmasked URL must cleanly return null instead of throwing
    expect(
      decodeCs2InspectLink(
        'steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20M123456789A987654321D12345'
      )
    ).toBeNull();
  });

  it('loads CS2 economy catalog, BO1 veto, and KeyValues parsers via @ianlucas/cs2-lib (Cs2LibBridge)', () => {
    const economy = ensureCs2EconomyLoaded();
    expect(economy.items.size).toBeGreaterThan(100);

    const veto = createCs2Veto(CS2VetoType.BO1);
    expect(veto.getCurrentAction()).toBe(CS2VetoAction.Ban);
    expect(veto.getCurrentTeam()).toBe(0);
    const firstMap = veto.getMaps()[0].mapname;
    expect(veto.choose(firstMap)).toBe(true);
    expect(veto.getHistory()).toHaveLength(1);
    expect(veto.getHistory()[0]).toMatchObject({
      action: CS2VetoAction.Ban,
      mapname: firstMap,
      team: 0,
    });

    const kv = parseCs2KeyValues<{ TestKey: { value: string } }>(
      '"TestKey" { "value" "garam" }'
    );
    expect(kv.TestKey.value).toBe('garam');

    const kv3 = parseCs2KeyValues3<{ name: string }>('{\n  name = "zero-hour"\n}');
    expect(kv3.name).toBe('zero-hour');
  });
});
