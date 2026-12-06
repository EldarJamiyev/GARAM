import { describe, it, expect } from 'vitest';
import { CstvReplayRecorder } from '@garam/shared';
import {
  BrowserDemParser,
  SOURCE2_DEM_MAGIC,
  isValidSource2DemBytes,
} from '../match/BrowserDemParser.js';
import { CstvReplayPlayerUI } from '../ui/CstvReplayPlayerUI.js';
import {
  PRO_NADE_LINEUPS,
  UPSTREAM_CSGO_GRENADES,
  convertSourceGrenadeEntry,
  getLineupsForMap,
  gradeNadeLandingAccuracy,
} from '../match/NadeAnnotationCatalog.js';
import {
  ServerDemoParser,
  SOURCE2_DEMO_MAGIC,
  assertValidSource2Demo,
  parseHeader,
  parseEvent,
  parseEvents,
  parseTicks,
  parseGrenades,
  parsePlayerInfo,
} from '../../../server/src/ServerDemoParser.js';

describe('R7 Browser .dem Parser, ServerDemoParser (@laihoe/demoparser2) & CSGO-Grenades Lineups', () => {
  it('validates PBDEMS2 header and Source 2 SmokeDensitySimulation in BrowserDemParser & CstvReplayPlayerUI', async () => {
    const parser = new BrowserDemParser();
    expect(parser.voxelWorldSizeUnits).toBe(20);
    expect(parser.voxelWorldSizeMeters).toBeCloseTo(20 * 0.0254, 4);

    const invalidBytes = new TextEncoder().encode('NOTADEMO_BAD');
    expect(isValidSource2DemBytes(invalidBytes)).toBe(false);
    await expect(parser.inspectHeader(invalidBytes)).rejects.toThrow(SOURCE2_DEM_MAGIC);

    const validPrefix = new TextEncoder().encode(`${SOURCE2_DEM_MAGIC}\0`);
    expect(isValidSource2DemBytes(validPrefix)).toBe(true);

    const sim = parser.createSmokeSimulation([0, 0, 0]);
    parser.stepSmokeSimulation(sim, {
      seq: 0,
      payload: new Uint8Array([0, 0, 0]),
      isHeartbeat: true,
    });
    const snap = parser.stepSmokeSimulation(sim, {
      seq: 1,
      payload: new Uint8Array([0, 0, 0]),
      isHeartbeat: true,
    });
    expect(sim.seq).toBe(1);
    expect(snap.seq).toBe(1);
    expect(snap.density).toBeInstanceOf(Float32Array);

    const ui = new CstvReplayPlayerUI(new CstvReplayRecorder('de_dust2', 64));
    expect(typeof ui.loadDemBuffer).toBe('function');
    await expect(ui.loadDemBuffer(invalidBytes)).rejects.toThrow(SOURCE2_DEM_MAGIC);
  });

  it('guards @laihoe/demoparser2 native bindings with PBDEMS2 magic validation in ServerDemoParser', () => {
    expect(SOURCE2_DEMO_MAGIC).toBe('PBDEMS2');
    expect(typeof parseHeader).toBe('function');
    expect(typeof parseEvent).toBe('function');
    expect(typeof parseEvents).toBe('function');
    expect(typeof parseTicks).toBe('function');
    expect(typeof parseGrenades).toBe('function');
    expect(typeof parsePlayerInfo).toBe('function');

    const srvParser = new ServerDemoParser();
    const badBuf = Buffer.from('BADMAGIC_PAYLOAD');
    expect(() => assertValidSource2Demo(badBuf)).toThrow('PBDEMS2');
    expect(() => srvParser.parseHeader(badBuf)).toThrow('PBDEMS2');
    expect(() => srvParser.parseEvents(badBuf, ['player_death'])).toThrow('PBDEMS2');
    expect(() => srvParser.parseTicks(badBuf, ['X', 'Y', 'Z'])).toThrow('PBDEMS2');
    expect(() => srvParser.parseGrenades(badBuf)).toThrow('PBDEMS2');
    expect(() => srvParser.parsePlayerInfo(badBuf)).toThrow('PBDEMS2');

    const goodHeaderPrefix = Buffer.from('PBDEMS2\0\0\0\0\0');
    expect(Buffer.isBuffer(assertValidSource2Demo(goodHeaderPrefix))).toBe(true);
  });

  it('converts third_party/csgo-grenades (157 lineups) into GARAM meter coordinates while preserving PRO_NADE_LINEUPS', () => {
    expect(PRO_NADE_LINEUPS.length).toBeGreaterThanOrEqual(6);
    expect(UPSTREAM_CSGO_GRENADES.length).toBe(157);

    const convertedRun = convertSourceGrenadeEntry({
      id: '999',
      map: 'de_dust2',
      name: 'Test Run Smoke',
      grenade: 'weapon_smokegrenade',
      throwType: 'RUN',
      x: '100',
      y: '200',
      z: '300',
      pitch: '-20',
      yaw: '90',
    });
    expect(convertedRun.throwMode).toBe('long');
    expect(convertedRun.utilityType).toBe('smoke-grenade');
    expect(convertedRun.standPos.x).toBeCloseTo(2.54, 3);
    expect(convertedRun.standPos.y).toBeCloseTo(7.62, 3);
    expect(convertedRun.standPos.z).toBeCloseTo(-5.08, 3);

    expect(
      convertSourceGrenadeEntry({
        id: '1000',
        map: 'de_mirage',
        name: 'Test Jump Flash',
        grenade: 'weapon_flashbang',
        throwType: 'JUMP',
        x: '0',
        y: '0',
        z: '0',
        pitch: '0',
        yaw: '0',
      }).throwMode
    ).toBe('jumpthrow');

    expect(
      convertSourceGrenadeEntry({
        id: '1001',
        map: 'de_inferno',
        name: 'Test Normal Molotov',
        grenade: 'weapon_molotov',
        throwType: 'NORMAL',
        x: '0',
        y: '0',
        z: '0',
        pitch: '0',
        yaw: '0',
      }).throwMode
    ).toBe('medium');

    const d2 = getLineupsForMap('de_dust2');
    expect(d2[0].id).toBe('dust2_t_xbox_smoke');
    expect(d2.length).toBeGreaterThan(20);
    expect(gradeNadeLandingAccuracy(d2[0].landingPos, d2[0].landingPos).grade).toBe('EXACT');
  });
});
