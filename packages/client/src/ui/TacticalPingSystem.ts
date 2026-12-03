import * as THREE from 'three';
import {
  WEAPONS,
  hasLineOfSight,
  intersectRayAABB,
  type MapBlockCollider,
  type SmokeOccluder,
  type SpatialGrid,
  type Vec3,
} from '@garam/shared';

export type TacticalPingKind = 'hostile' | 'c4' | 'weapon' | 'bombsite' | 'location';

export interface ActiveTacticalPing {
  id: string;
  kind: TacticalPingKind;
  label: string;
  callout: string;
  sender: string;
  worldPos: Vec3;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface ContextualPingInput {
  origin: Vec3;
  direction: Vec3;
  blocks: readonly MapBlockCollider[];
  smokeOccluders: readonly SmokeOccluder[];
  spatialGrid?: SpatialGrid;
  maxDistance?: number;
  hostiles?: ReadonlyArray<{ id: string; name: string; pos: Vec3; isDead: boolean }>;
  droppedItems?: ReadonlyArray<{ weaponId: string; pos: Vec3 }>;
  bombPos?: Vec3 | null;
  isBombPlanted?: boolean;
  bombsites?: {
    A: { center: { x: number; y?: number; z: number }; radius: number };
    B?: { center: { x: number; y?: number; z: number }; radius: number };
  };
  getCalloutName?: (x: number, y: number, z: number) => string;
}

export interface ContextualPingResult {
  kind: TacticalPingKind;
  label: string;
  callout: string;
  worldPos: Vec3;
  distanceMeters: number;
}

/**
 * Pure CS2 Contextual Crosshair Ping Resolver.
 * Raycasts world blocks, bombsites, dropped weapons, C4, and visible hostiles
 * (strictly respecting `smokeOccluders` + solid walls so pings never wallhack).
 */
export function resolveContextualPing(input: ContextualPingInput): ContextualPingResult {
  const maxDist = input.maxDistance ?? 95;
  const dirLen = Math.hypot(input.direction.x, input.direction.y, input.direction.z) || 1;
  const dir: Vec3 = {
    x: input.direction.x / dirLen,
    y: input.direction.y / dirLen,
    z: input.direction.z / dirLen,
  };
  const ray = { origin: input.origin, direction: dir };

  // 1. Find closest solid world surface hit
  let wallT = maxDist;
  for (let i = 0; i < input.blocks.length; i++) {
    const b = input.blocks[i];
    if (b.collisionMask !== undefined && (b.collisionMask & 1) === 0) continue;
    const hit = intersectRayAABB(ray, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ);
    if (hit.hit && hit.tNear > 0.05 && hit.tNear < wallT) {
      wallT = hit.tNear;
    }
  }

  // Also intersect ground plane y = 0 if looking downward and no block hit closer
  if (dir.y < -0.01) {
    const groundT = -input.origin.y / dir.y;
    if (groundT > 0.05 && groundT < wallT) {
      wallT = groundT;
    }
  }

  const surfacePos: Vec3 = {
    x: input.origin.x + dir.x * wallT,
    y: input.origin.y + dir.y * wallT,
    z: input.origin.z + dir.z * wallT,
  };
  const resolveZone = (p: Vec3) =>
    input.getCalloutName ? input.getCalloutName(p.x, p.y, p.z) : 'SECTOR';

  // 2. Check visible hostile within narrow 4.5° cone and unobstructed by walls/smokes
  if (input.hostiles) {
    let bestHostile: { name: string; pos: Vec3; dist: number } | null = null;
    for (const h of input.hostiles) {
      if (h.isDead) continue;
      const chest: Vec3 = { x: h.pos.x, y: h.pos.y + 1.15, z: h.pos.z };
      const dx = chest.x - input.origin.x;
      const dy = chest.y - input.origin.y;
      const dz = chest.z - input.origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.2 || dist > wallT + 0.5) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
      if (dot < 0.9965) continue;
      if (
        hasLineOfSight(
          input.origin,
          chest,
          input.blocks as MapBlockCollider[],
          input.smokeOccluders as SmokeOccluder[],
          input.spatialGrid
        )
      ) {
        if (!bestHostile || dist < bestHostile.dist) {
          bestHostile = { name: h.name, pos: chest, dist };
        }
      }
    }
    if (bestHostile) {
      return {
        kind: 'hostile',
        label: 'ENEMY SPOTTED',
        callout: resolveZone(bestHostile.pos),
        worldPos: bestHostile.pos,
        distanceMeters: bestHostile.dist,
      };
    }
  }

  // 3. Check planted or dropped C4 near aim ray
  if (input.bombPos) {
    const bp: Vec3 = { x: input.bombPos.x, y: input.bombPos.y + 0.15, z: input.bombPos.z };
    const dx = bp.x - input.origin.x;
    const dy = bp.y - input.origin.y;
    const dz = bp.z - input.origin.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= wallT + 0.8 && dist > 0.1) {
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
      if (dot >= 0.992) {
        return {
          kind: 'c4',
          label: input.isBombPlanted ? 'PLANTED C4' : 'DROPPED C4',
          callout: resolveZone(bp),
          worldPos: bp,
          distanceMeters: dist,
        };
      }
    }
  }

  // 4. Check dropped weapons/utility near surface hit or aim cone
  if (input.droppedItems) {
    for (const item of input.droppedItems) {
      const dHit = Math.hypot(item.pos.x - surfacePos.x, item.pos.y - surfacePos.y, item.pos.z - surfacePos.z);
      if (dHit <= 1.65) {
        const wName = WEAPONS[item.weaponId]?.name ?? item.weaponId.toUpperCase();
        return {
          kind: 'weapon',
          label: wName,
          callout: resolveZone(item.pos),
          worldPos: { ...item.pos },
          distanceMeters: Math.hypot(
            item.pos.x - input.origin.x,
            item.pos.y - input.origin.y,
            item.pos.z - input.origin.z
          ),
        };
      }
    }
  }

  // 5. Check Bombsite A / B radius at surface hit
  if (input.bombsites) {
    const dA = Math.hypot(surfacePos.x - input.bombsites.A.center.x, surfacePos.z - input.bombsites.A.center.z);
    if (dA <= input.bombsites.A.radius) {
      return {
        kind: 'bombsite',
        label: 'BOMBSITE A',
        callout: 'BOMBSITE A',
        worldPos: surfacePos,
        distanceMeters: wallT,
      };
    }
    if (input.bombsites.B) {
      const dB = Math.hypot(surfacePos.x - input.bombsites.B.center.x, surfacePos.z - input.bombsites.B.center.z);
      if (dB <= input.bombsites.B.radius) {
        return {
          kind: 'bombsite',
          label: 'BOMBSITE B',
          callout: 'BOMBSITE B',
          worldPos: surfacePos,
          distanceMeters: wallT,
        };
      }
    }
  }

  const callout = resolveZone(surfacePos);
  return {
    kind: 'location',
    label: callout,
    callout,
    worldPos: surfacePos,
    distanceMeters: wallT,
  };
}

const _projScratch = new THREE.Vector3();

/**
 * Renders 3D world-anchored CS2 Tactical Ping diamonds on the HUD + Push-to-Talk (`[V]`/`[K]`) mic status.
 */
export class TacticalPingSystem {
  public readonly activePings: ActiveTacticalPing[] = [];
  public isPushToTalkActive = false;
  private containerEl: HTMLElement | null = null;
  private pttBadgeEl: HTMLElement | null = null;
  private pingDomPool: HTMLElement[] = [];

  constructor() {
    this.ensureDom();
  }

  private ensureDom(): void {
    if (typeof document === 'undefined') return;
    const overlay = document.getElementById('ui-overlay') ?? document.body;
    let layer = document.getElementById('cs2-tactical-pings-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'cs2-tactical-pings-layer';
      layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:42;overflow:hidden;';
      overlay.appendChild(layer);
    }
    this.containerEl = layer;

    let ptt = document.getElementById('cs2-ptt-badge');
    if (!ptt) {
      ptt = document.createElement('div');
      ptt.id = 'cs2-ptt-badge';
      ptt.style.cssText =
        'display:none;position:fixed;left:22px;bottom:148px;padding:5px 10px;' +
        'background:rgba(12,18,26,0.88);border-left:3px solid #38bdf8;border-radius:3px;' +
        'color:#e0f2fe;font:700 11px "Barlow Condensed",sans-serif;letter-spacing:1.2px;z-index:45;pointer-events:none;';
      ptt.textContent = 'MIC LIVE — SQUAD VOICE';
      overlay.appendChild(ptt);
    }
    this.pttBadgeEl = ptt;
  }

  public setPushToTalk(active: boolean, callsign = 'OPERATOR'): void {
    this.isPushToTalkActive = active;
    if (this.pttBadgeEl) {
      this.pttBadgeEl.style.display = active ? 'block' : 'none';
      this.pttBadgeEl.textContent = `MIC LIVE — ${callsign.toUpperCase()}`;
    }
  }

  public spawnPing(
    res: ContextualPingResult,
    sender: string,
    nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  ): ActiveTacticalPing {
    // Cap per-sender spam to max 2 active pings (oldest replaced cleanly)
    const senderPings = this.activePings.filter((p) => p.sender === sender);
    if (senderPings.length >= 2) {
      const oldestIdx = this.activePings.indexOf(senderPings[0]);
      if (oldestIdx >= 0) this.activePings.splice(oldestIdx, 1);
    }
    const durationMs = res.kind === 'hostile' || res.kind === 'c4' ? 7500 : 6000;
    const ping: ActiveTacticalPing = {
      id: `ping_${nowMs.toFixed(0)}_${Math.random().toString(36).slice(2, 6)}`,
      kind: res.kind,
      label: res.label,
      callout: res.callout,
      sender,
      worldPos: { ...res.worldPos },
      createdAtMs: nowMs,
      expiresAtMs: nowMs + durationMs,
    };
    this.activePings.push(ping);
    return ping;
  }

  public resetRound(): void {
    this.activePings.length = 0;
    for (const el of this.pingDomPool) el.style.display = 'none';
  }

  public updateScreenProjection(
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number,
    nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  ): void {
    for (let i = this.activePings.length - 1; i >= 0; i--) {
      if (nowMs >= this.activePings[i].expiresAtMs) {
        this.activePings.splice(i, 1);
      }
    }
    if (!this.containerEl) return;

    while (this.pingDomPool.length < this.activePings.length) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;transform:translate(-50%,-100%);display:none;text-align:center;' +
        'font:700 11px "Barlow Condensed",sans-serif;letter-spacing:0.8px;text-shadow:0 1px 3px rgba(0,0,0,0.95);';
      this.containerEl.appendChild(el);
      this.pingDomPool.push(el);
    }

    for (let i = 0; i < this.pingDomPool.length; i++) {
      const el = this.pingDomPool[i];
      const ping = this.activePings[i];
      if (!ping) {
        el.style.display = 'none';
        continue;
      }

      _projScratch.set(ping.worldPos.x, ping.worldPos.y + 0.18, ping.worldPos.z);
      const dist = camera.position.distanceTo(_projScratch);
      _projScratch.project(camera);

      if (_projScratch.z > 1.0) {
        el.style.display = 'none';
        continue;
      }

      const sx = (_projScratch.x * 0.5 + 0.5) * viewportW;
      const sy = (-_projScratch.y * 0.5 + 0.5) * viewportH;
      const clampedX = Math.max(36, Math.min(viewportW - 36, sx));
      const clampedY = Math.max(42, Math.min(viewportH - 42, sy));

      const color =
        ping.kind === 'hostile'
          ? '#ef4444'
          : ping.kind === 'c4'
            ? '#f59e0b'
            : ping.kind === 'bombsite'
              ? '#eab308'
              : '#38bdf8';
      const fade = Math.min(1, (ping.expiresAtMs - nowMs) / 900);

      el.style.display = 'block';
      el.style.left = `${clampedX.toFixed(1)}px`;
      el.style.top = `${clampedY.toFixed(1)}px`;
      el.style.opacity = fade.toFixed(2);
      el.style.color = color;
      el.innerHTML =
        `<div style="width:10px;height:10px;margin:0 auto 4px;border:2px solid ${color};transform:rotate(45deg);background:rgba(10,15,24,0.78)"></div>` +
        `<div>${ping.label} · ${Math.round(dist)}m</div>`;
    }
  }
}
