import * as THREE from 'three';
import {
  BOMBSITES,
  CS_OFFICE_BOUNDS,
  MapBlockCollider,
  MapBounds,
  RadarContacts,
  SmokeOccluder,
  SpatialGrid,
  hasLineOfSight,
} from '@garam/shared';
import { BotEntity } from '../maps/CsOfficeMap.js';
import { settingsStore } from '../core/SettingsStore.js';
import { getCs2goMapRadarUrl } from '../render/CS2GoAssetCatalog.js';

interface SpottedRecord {
  x: number;
  z: number;
  lastSeen: number;
}

export interface RadarBombsitesConfig {
  A: { center: { x: number; z: number }; radius: number };
  B?: { center: { x: number; z: number }; radius: number };
}

/**
 * Pure rotation mapping Three.js player yaw (where forward is (-sin(yaw), -cos(yaw)))
 * to Canvas 2D ctx.rotate(angle) so player forward always points UP (0, -1).
 */
export function computeRadarRotationRad(playerYaw: number): number {
  return playerYaw;
}

/**
 * CS2 Multi-Layer Altitude Radar Deck Switch:
 * Automatically switches radar floorplan to the lower deck when the observer descends
 * into Nuke B-Site/Decon (`y < -2.0`), Vertigo Lower Deck (`y < 252.0`), or Anubis Canal (`y < -1.0`).
 */
export function isLowerRadarDeck(mapId: string, playerY: number): boolean {
  if (mapId === 'de_nuke' || mapId === 'cs2_nuke') return playerY < -2.0;
  if (mapId === 'de_vertigo') return playerY < 252.0;
  if (mapId === 'de_anubis') return playerY < -1.0;
  return false;
}

export function computeRadarAltitudeChevron(
  entityY: number,
  observerY: number,
  thresholdMeters = 2.2
): 'up' | 'down' | 'level' {
  const dy = entityY - observerY;
  if (dy >= thresholdMeters) return 'up';
  if (dy <= -thresholdMeters) return 'down';
  return 'level';
}

export class RadarRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private size = 185;
  private mapScale = 2.6;
  private spottedEnemies: Map<string, SpottedRecord> = new Map();
  private bakedFloorCanvas: HTMLCanvasElement | null = null;
  private hideVoxelOverlayWhenBaked = false;
  private bombsites: RadarBombsitesConfig = BOMBSITES;
  public overviewMode = false;
  private contacts = new RadarContacts({ enemySeconds: 3, deathSeconds: 5, fadeSeconds: 1, altitudeMeters: 2 });
  private lastContactSampleMs = -Infinity;
  private cs2goRadarImages = new Map<string, HTMLImageElement>();

  public toggleOverview(): boolean {
    this.overviewMode = !this.overviewMode;
    return this.overviewMode;
  }

  public setOverviewMode(enabled: boolean): void {
    this.overviewMode = enabled;
  }

  public cycleZoom(): number {
    const levels = [0.55, 0.70, 0.95];
    const current = settingsStore.settings.radarZoom ?? 0.7;
    const idx = levels.findIndex((v) => Math.abs(v - current) < 0.05);
    const next = levels[(idx + 1) % levels.length];
    settingsStore.update('radarZoom', next);
    return next;
  }

  private getCs2goRadarImage(mapId: string, lower = false): HTMLImageElement | null {
    if (typeof Image === 'undefined') return null;
    const url = getCs2goMapRadarUrl(mapId, lower);
    if (!url) return null;
    let img = this.cs2goRadarImages.get(url);
    if (!img) {
      img = new Image();
      img.src = url;
      this.cs2goRadarImages.set(url, img);
    }
    return img;
  }
  private bakeBounds = {
    minX: CS_OFFICE_BOUNDS.minX - 2,
    maxX: CS_OFFICE_BOUNDS.maxX + 2,
    minZ: CS_OFFICE_BOUNDS.minZ - 2,
    maxZ: CS_OFFICE_BOUNDS.maxZ + 2,
  };

  public configureMap(bounds: MapBounds, bombsites: RadarBombsitesConfig, isGlbMap = false): void {
    this.bakeBounds = {
      minX: bounds.minX - 2,
      maxX: bounds.maxX + 2,
      minZ: bounds.minZ - 2,
      maxZ: bounds.maxZ + 2,
    };
    this.bombsites = bombsites;
    this.hideVoxelOverlayWhenBaked = isGlbMap;
    this.mapScale = isGlbMap ? 2.45 : 2.9;
  }

  constructor() {
    let el = document.getElementById('tactical-radar') as HTMLCanvasElement | null;
    if (!el) {
      el = document.createElement('canvas');
      el.id = 'tactical-radar';
      el.width = this.size;
      el.height = this.size;

      const overlay = document.getElementById('ui-overlay');
      if (overlay) {
        overlay.appendChild(el);
      } else {
        document.body.appendChild(el);
      }
    }

    this.canvas = el;
    const context = el.getContext('2d');
    if (!context) {
      throw new Error('Failed to initialize 2D context for Tactical Radar');
    }
    this.ctx = context;
    this.size = el.width;
  }

  /**
   * 1-frame orthographic top-down bake of CS_OFFICE floorplan at map boot (hiding ceiling/roof meshes
   * & dynamic operator rigs so the minimap displays an exact architectural overview).
   */
  public bakeFromScene(renderer: THREE.WebGLRenderer, worldScene: THREE.Scene): void {
    try {
      const texSize = 512;
      const { minX, maxX, minZ, maxZ } = this.bakeBounds;
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const halfW = (maxX - minX) * 0.5;
      const halfH = (maxZ - minZ) * 0.5;

      const cy = (this.bombsites.A?.center as { x: number; y?: number; z: number } | undefined)?.y ?? 0;
      const orthoCam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, 90);
      orthoCam.position.set(cx, cy + 48, cz);
      orthoCam.up.set(0, 0, -1); // -Z (North) points UP on baked image
      orthoCam.lookAt(cx, cy, cz);
      orthoCam.updateMatrixWorld();

      const hidden: THREE.Object3D[] = [];
      worldScene.traverse((obj) => {
        if (
          obj.visible &&
          (obj.userData?.isOfficeRoof || obj.userData?.isOperatorRig || obj.userData?.isSkyBackdrop)
        ) {
          obj.visible = false;
          hidden.push(obj);
        }
      });

      const rt = new THREE.WebGLRenderTarget(texSize, texSize, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      });

      const prevTarget = renderer.getRenderTarget();
      const prevFog = worldScene.fog;
      worldScene.fog = null;

      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(worldScene, orthoCam);
      renderer.setRenderTarget(prevTarget);
      worldScene.fog = prevFog;

      for (const obj of hidden) obj.visible = true;

      const pixels = new Uint8Array(texSize * texSize * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, texSize, texSize, pixels);
      rt.dispose();

      const off = document.createElement('canvas');
      off.width = texSize;
      off.height = texSize;
      const offCtx = off.getContext('2d');
      if (!offCtx) return;

      const img = offCtx.createImageData(texSize, texSize);
      // Flip WebGL bottom-up rows to Canvas top-down
      for (let y = 0; y < texSize; y++) {
        const srcRow = (texSize - 1 - y) * texSize * 4;
        const dstRow = y * texSize * 4;
        for (let x = 0; x < texSize * 4; x++) {
          img.data[dstRow + x] = pixels[srcRow + x];
        }
      }
      offCtx.putImageData(img, 0, 0);
      this.bakedFloorCanvas = off;
    } catch {
      // Fallback cleanly to crisp vector floorplan rendering
      this.bakedFloorCanvas = null;
    }
  }

  public markEnemySpotted(botId: string, x: number, z: number): void {
    this.spottedEnemies.set(botId, { x, z, lastSeen: performance.now() });
  }

  public clearSpotted(): void {
    this.spottedEnemies.clear();
  }

  public update(
    playerPos: THREE.Vector3,
    playerYaw: number,
    blocks: MapBlockCollider[],
    bots: BotEntity[],
    smokeOccluders: SmokeOccluder[],
    bombPos: THREE.Vector3 | null,
    isBombPlanted: boolean,
    spatialGrid?: SpatialGrid,
    isObserverFlashed = false
  ): void {
    const ctx = this.ctx;
    const half = this.size / 2;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const playerX = playerPos.x;
    const playerZ = playerPos.z;
    const playerTeam = settingsStore.settings.faction;

    // 16Hz RadarContacts sample & occlusion policy (ported from cs2go game-radar.ts)
    if (now - this.lastContactSampleMs >= 1000 / 16 || now < this.lastContactSampleMs) {
      this.lastContactSampleMs = now;
      const eyeA = { x: playerPos.x, y: playerPos.y + 1.65, z: playerPos.z };
      const sightings: { id: string; position: { x: number; y: number; z: number }; yaw: number; at: number }[] = [];
      const deaths: { id: string; position: { x: number; y: number; z: number } }[] = [];
      for (const b of bots) {
        if (b.team === playerTeam) continue;
        if (b.isDead) {
          deaths.push({ id: b.id, position: { x: b.mesh.position.x, y: b.mesh.position.y, z: b.mesh.position.z } });
          continue;
        }
        if (isObserverFlashed) continue;
        const eyeB = { x: b.mesh.position.x, y: b.mesh.position.y + 1.45, z: b.mesh.position.z };
        if (hasLineOfSight(eyeA, eyeB, blocks, smokeOccluders, spatialGrid)) {
          this.markEnemySpotted(b.id, b.mesh.position.x, b.mesh.position.z);
          sightings.push({
            id: b.id,
            position: { x: b.mesh.position.x, y: b.mesh.position.y, z: b.mesh.position.z },
            yaw: b.mesh.rotation.y,
            at: now / 1000,
          });
        }
      }
      this.contacts.update({
        now: now / 1000,
        round: settingsStore.settings.mapId,
        observer: { id: 'player', team: playerTeam, position: eyeA, yaw: playerYaw, alive: true },
        players: bots.map((b) => ({
          id: b.id,
          team: b.team,
          alive: !b.isDead,
          position: { x: b.mesh.position.x, y: b.mesh.position.y, z: b.mesh.position.z },
          yaw: b.mesh.rotation.y,
        })),
        sightings,
        deaths,
        bomb: bombPos
          ? {
              state: isBombPlanted ? 'planted' : 'dropped',
              position: { x: bombPos.x, y: bombPos.y, z: bombPos.z },
            }
          : undefined,
        mode: 'team',
      });
    }

    ctx.clearRect(0, 0, this.size, this.size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // CS2 muted slate tactical radar backdrop
    ctx.fillStyle = 'rgba(22, 27, 34, 0.90)';
    ctx.fillRect(0, 0, this.size, this.size);

    // Rotate map relative to player facing direction unless overview/north-locked mode is enabled
    ctx.save();
    ctx.translate(half, half);
    const shouldRotate = !this.overviewMode && (settingsStore.settings.radarRotate ?? true);
    const radarRot = shouldRotate ? computeRadarRotationRad(playerYaw) : 0;
    ctx.rotate(radarRot);

    const spanX = Math.max(20, this.bakeBounds.maxX - this.bakeBounds.minX);
    const spanZ = Math.max(20, this.bakeBounds.maxZ - this.bakeBounds.minZ);
    const overviewScale = Math.min((this.size * 0.86) / spanX, (this.size * 0.86) / spanZ);
    const zoomMult = (settingsStore.settings.radarZoom ?? 0.7) / 0.7;
    const s = this.overviewMode ? overviewScale : this.mapScale * zoomMult;
    const focusX = this.overviewMode ? (this.bakeBounds.minX + this.bakeBounds.maxX) * 0.5 : playerX;
    const focusZ = this.overviewMode ? (this.bakeBounds.minZ + this.bakeBounds.maxZ) * 0.5 : playerZ;

    // CS2GO radar map overlay (including lower-deck elevation switch on Nuke, Vertigo & Anubis)
    const activeMapId = settingsStore.settings.mapId;
    const isMultiDeckLower = isLowerRadarDeck(activeMapId, playerPos.y);
    const cs2goRadarImg = this.getCs2goRadarImage(activeMapId, isMultiDeckLower);
    let drewCs2goRadar = false;
    if (cs2goRadarImg && cs2goRadarImg.complete && cs2goRadarImg.naturalWidth > 0) {
      const { minX, maxX, minZ, maxZ } = this.bakeBounds;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.drawImage(
        cs2goRadarImg,
        (minX - focusX) * s,
        (minZ - focusZ) * s,
        (maxX - minX) * s,
        (maxZ - minZ) * s
      );
      ctx.restore();
      drewCs2goRadar = true;
    }

    // 0. Composite Baked Top-Down Floorplan (if available and no CS2GO radar image drawn)
    if (!drewCs2goRadar && this.bakedFloorCanvas) {
      const { minX, maxX, minZ, maxZ } = this.bakeBounds;
      const dx = (minX - focusX) * s;
      const dy = (minZ - focusZ) * s;
      const dw = (maxX - minX) * s;
      const dh = (maxZ - minZ) * s;
      ctx.save();
      ctx.globalAlpha = this.hideVoxelOverlayWhenBaked ? 0.92 : 0.62;
      ctx.drawImage(this.bakedFloorCanvas, dx, dy, dw, dh);
      ctx.restore();
    } else {
      // Crisp vector fallback: arena footprint
      const { minX, maxX, minZ, maxZ } = this.bakeBounds;
      ctx.fillStyle = 'rgba(66, 82, 102, 0.35)';
      ctx.fillRect((minX - focusX) * s, (minZ - focusZ) * s, (maxX - minX) * s, (maxZ - minZ) * s);
    }

    // 1. Tactical Wall / Cover Outlines (skipped on GLB maps once crisp top-down PBR bake is ready)
    if (!this.bakedFloorCanvas || !this.hideVoxelOverlayWhenBaked) {
      for (const b of blocks) {
        if (b.id.startsWith('deck_')) continue;
        if (this.hideVoxelOverlayWhenBaked && b.maxY - b.minY < 0.8) continue;

        const rx = (b.minX - focusX) * s;
        const ry = (b.minZ - focusZ) * s;
        const rw = (b.maxX - b.minX) * s;
        const rh = (b.maxZ - b.minZ) * s;

        if (b.id.includes('_stairs_')) {
          ctx.fillStyle = 'rgba(234, 179, 8, 0.35)';
          ctx.fillRect(rx, ry, rw, rh);
          continue;
        }

        if (b.id === 'sniper_mezz_deck') {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
          ctx.lineWidth = 1.2;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
        } else if (b.material === 'DRYWALL') {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
          ctx.fillRect(rx, ry, rw, rh);
        } else if (b.material === 'WOOD_THIN') {
          ctx.fillStyle = 'rgba(196, 134, 72, 0.68)';
          ctx.fillRect(rx, ry, rw, rh);
        } else if (b.material === 'METAL_SHEET') {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.62)';
          ctx.fillRect(rx, ry, rw, rh);
        } else {
          ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
          ctx.lineWidth = 0.8;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
        }
      }
    }

    // 2. Active Bombsite Zones (CS2 subtle amber site markers)
    const drawSite = (site: { center: { x: number; z: number }; radius: number }, label: string, hex: string) => {
      const sx = (site.center.x - playerX) * s;
      const sy = (site.center.z - playerZ) * s;
      ctx.fillStyle = 'rgba(234, 152, 56, 0.16)';
      ctx.strokeStyle = hex;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(8, site.radius * s * 0.85), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-radarRot);
      ctx.fillStyle = hex;
      ctx.font = '700 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.5);
      ctx.restore();
    };
    drawSite(this.bombsites.A, 'A', '#f5a642');
    if (this.bombsites.B) {
      drawSite(this.bombsites.B, 'B', '#f5a642');
    }

    // 3. Active Smoke Clouds on Radar
    for (const sm of smokeOccluders) {
      const sx = (sm.center.x - playerX) * s;
      const sy = (sm.center.z - playerZ) * s;
      ctx.fillStyle = 'rgba(220, 228, 238, 0.56)';
      ctx.beginPath();
      ctx.arc(sx, sy, sm.radius * s, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawAltitudeChevron = (cx: number, cy: number, dir: 'up' | 'down', color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-radarRot);
      ctx.fillStyle = color;
      ctx.beginPath();
      if (dir === 'up') {
        ctx.moveTo(0, -8.2);
        ctx.lineTo(3.2, -4.4);
        ctx.lineTo(-3.2, -4.4);
      } else {
        ctx.moveTo(0, 8.2);
        ctx.lineTo(3.2, 4.4);
        ctx.lineTo(-3.2, 4.4);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // 4. Armed Bomb Pulse Marker
    if (isBombPlanted && bombPos) {
      const bx = (bombPos.x - playerX) * s;
      const by = (bombPos.z - playerZ) * s;
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
      ctx.fillStyle = `rgba(255, 30, 30, ${0.4 + pulse * 0.6})`;
      ctx.beginPath();
      ctx.arc(bx, by, 5 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();
      const bombAlt = computeRadarAltitudeChevron(bombPos.y, playerPos.y);
      if (bombAlt !== 'level') drawAltitudeChevron(bx, by, bombAlt, '#ff5252');
    }

    // 5. Allied Teammates & Smoke-Respecting LOS Enemy Spotting
    const eyeA = { x: playerPos.x, y: playerPos.y + 1.65, z: playerPos.z };
    for (const bot of bots) {
      if (bot.isDead) continue;

      if (bot.team === playerTeam) {
        const tx = (bot.mesh.position.x - playerX) * s;
        const ty = (bot.mesh.position.z - playerZ) * s;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(tx, ty, 3.8, 0, Math.PI * 2);
        ctx.fill();
        const alt = computeRadarAltitudeChevron(bot.mesh.position.y, playerPos.y);
        if (alt !== 'level') drawAltitudeChevron(tx, ty, alt, '#bae6fd');
      } else {
        const eyeB = { x: bot.mesh.position.x, y: bot.mesh.position.y + 1.65, z: bot.mesh.position.z };
        if (hasLineOfSight(eyeA, eyeB, blocks, smokeOccluders, spatialGrid)) {
          this.spottedEnemies.set(bot.id, { x: bot.mesh.position.x, z: bot.mesh.position.z, lastSeen: now });
        }
        const rec = this.spottedEnemies.get(bot.id);
        if (rec && now - rec.lastSeen < 2500) {
          const alpha = 1 - (now - rec.lastSeen) / 2500;
          const ex = (rec.x - playerX) * s;
          const ey = (rec.z - playerZ) * s;
          ctx.fillStyle = `rgba(255, 65, 65, ${alpha})`;
          ctx.beginPath();
          ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
          ctx.fill();
          const alt = computeRadarAltitudeChevron(bot.mesh.position.y, playerPos.y);
          if (alt !== 'level') drawAltitudeChevron(ex, ey, alt, `rgba(255, 140, 140, ${alpha})`);
        }
      }
    }

    ctx.restore(); // End map rotation

    // 6. Local Player Center Marker & Subtle CS2 FOV Cone
    ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, 38, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    // Subtle directional chevron + cyan CS2 operator dot
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(half, half - 6.5);
    ctx.lineTo(half + 4.2, half + 3.2);
    ctx.lineTo(half, half + 1.4);
    ctx.lineTo(half - 4.2, half + 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(half, half - 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
