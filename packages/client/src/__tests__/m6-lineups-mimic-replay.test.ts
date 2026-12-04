import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CstvReplayRecorder, MatchAnalyticsTracker } from '@garam/shared';
import {
  PRO_NADE_LINEUPS,
  getLineupsForMap,
  gradeNadeLandingAccuracy,
  NadeAnnotationRenderer,
} from '../match/NadeAnnotationCatalog.js';
import { BotMimicRecorder } from '../match/BotMimicRecorder.js';
import { CstvReplayPlayerUI } from '../ui/CstvReplayPlayerUI.js';
import { computeHltvRating, buildScoreboardRowsHtml } from '../ui/ScoreboardRenderer.js';

describe('M6 Nade Annotations, Bot-Mimic, CSTV Scrubber & HLTV Analytics', () => {
  it('provides pro grenade lineup annotations, 3D scene markers, and accuracy grading', () => {
    expect(PRO_NADE_LINEUPS.length).toBeGreaterThanOrEqual(6);
    const d2 = getLineupsForMap('de_dust2');
    expect(d2.length).toBeGreaterThanOrEqual(3);

    expect(gradeNadeLandingAccuracy({ x: -3.4, y: 0.2, z: -1.9 }, d2[0].landingPos).grade).toBe('EXACT');
    expect(gradeNadeLandingAccuracy({ x: -1.5, y: 0.2, z: -2.0 }, d2[0].landingPos).grade).toBe('CLOSE');
    expect(gradeNadeLandingAccuracy({ x: 10, y: 0, z: 10 }, d2[0].landingPos).grade).toBe('MISS');

    const scene = new THREE.Scene();
    const renderer = new NadeAnnotationRenderer(scene);
    renderer.setMap('de_dust2', true);
    const group = scene.getObjectByName('cs2_nade_annotations') as THREE.Group;
    expect(group.visible).toBe(true);
    expect(group.children.length).toBe(d2.length * 2);
    renderer.dispose();
  });

  it('records 128Hz player movement and loops playback on a practice bot in BotMimicRecorder', () => {
    const mimic = new BotMimicRecorder();
    mimic.startRecording();
    mimic.recordStep({ x: 1, y: 0, z: 2, yaw: 0.4, pitch: -0.1, crouch: false });
    mimic.recordStep({ x: 2, y: 0, z: 3, yaw: 0.8, pitch: 0.0, crouch: false });
    expect(mimic.stopRecording()).toBe(2);

    const bot = {
      id: 'bot_1',
      name: 'MimicBot',
      team: 'Syndicate' as const,
      mesh: new THREE.Group(),
      health: 100,
      maxHealth: 100,
      armor: 100,
      hasHelmet: true,
      isDead: false,
      kills: 0,
      deaths: 0,
      patrolWaypoints: [],
      waypointIndex: 0,
      patrolTarget: { x: 0, y: 0, z: 0 },
      lastShotTime: 0,
      vx: 1,
      vz: 1,
    };
    expect(mimic.startPlayback()).toBe(true);
    expect(mimic.stepPlayback(bot)).toBe(true);
    expect(bot.mesh.position.x).toBe(1);
    expect(mimic.stepPlayback(bot)).toBe(true);
    expect(bot.mesh.position.x).toBe(2);
  });

  it('seeks CSTV replay frames cleanly and renders HLTV ADR/Rating scoreboard metrics', () => {
    const rec = new CstvReplayRecorder('de_dust2', 64);
    rec.recordFrame({
      tick: 1,
      round: 1,
      timeSec: 1.0,
      actors: [{ id: 'p1', team: 'Vanguard', pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, hp: 100, weaponId: 'm4a4' }],
    });
    rec.recordFrame({
      tick: 5,
      round: 1,
      timeSec: 1.5,
      actors: [{ id: 'p1', team: 'Vanguard', pos: { x: 3, y: 0, z: -2 }, yaw: 1, pitch: 0, hp: 82, weaponId: 'm4a4' }],
    });

    const ui = new CstvReplayPlayerUI(rec);
    ui.refreshArchive();
    ui.seekIndex(1);

    const analytics = new MatchAnalyticsTracker();
    analytics.recordPlayerRound('local', {
      kills: 2,
      headshotKills: 1,
      assists: 1,
      survived: true,
      tradedWithin5Sec: false,
      damageDealt: 185,
      utilityDamageDealt: 25,
    });
    const summary = analytics.computeSummary('local');
    expect(summary.adr).toBe(185);
    expect(summary.kastPercent).toBe(100);
    expect(summary.headshotPercent).toBe(50);

    const rating = computeHltvRating(2, 0, 1, 185);
    expect(rating).toBeGreaterThan(1.0);

    const html = buildScoreboardRowsHtml(
      [
        {
          id: 'player',
          name: 'Sovereign',
          team: 'Vanguard',
          kills: 2,
          deaths: 0,
          assists: 1,
          adr: 185,
          cash: 4500,
          isAlive: true,
          ping: 10,
          isLocal: true,
          hltvRating: rating,
        },
      ],
      []
    );
    expect(html).toContain('185');
    expect(html).toContain(rating.toFixed(2));
  });
});
