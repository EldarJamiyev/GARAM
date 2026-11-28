export interface RadarVec3 {
  x: number;
  y: number;
  z: number;
}

export type RadarFaction = 'Vanguard' | 'Syndicate';
export type RadarId = string | number;

export interface RadarMarker {
  id: RadarId;
  kind: 'self' | 'ally' | 'enemy' | 'death';
  team: RadarFaction;
  position: RadarVec3;
  yaw: number;
  number?: number;
  age: number;
  opacity: number;
  uncertain: boolean;
  altitude: -1 | 0 | 1;
  carryingBomb: boolean;
  hostile: boolean;
}

export interface RadarBombObservation {
  state: 'carried' | 'dropped' | 'planted';
  position: RadarVec3;
  carrier?: RadarId;
  defusing?: boolean;
}

export interface RadarBomb extends RadarBombObservation {
  age: number;
  opacity: number;
  uncertain: boolean;
  altitude: -1 | 0 | 1;
}

export interface RadarPlayer {
  id: RadarId;
  team: RadarFaction;
  alive: boolean;
  position: RadarVec3;
  yaw: number;
  number?: number;
}

export interface RadarSighting {
  id: RadarId;
  position: RadarVec3;
  yaw?: number;
  kind?: 'sight' | 'shot';
  at?: number;
}

export interface RadarSnapshot {
  now: number;
  round: string | number;
  observer: { id: RadarId; team: RadarFaction; position: RadarVec3; yaw: number; alive?: boolean };
  players: readonly RadarPlayer[];
  sightings: readonly RadarSighting[];
  deaths?: readonly { id: RadarId; position?: RadarVec3 }[];
  bomb?: RadarBombObservation;
  mode?: 'team' | 'ffa';
  revealAll?: boolean;
}

export interface RadarFrame {
  markers: RadarMarker[];
  bomb?: RadarBomb;
}

export interface RadarMemorySettings {
  enemySeconds: number;
  deathSeconds: number;
  fadeSeconds: number;
  altitudeMeters: number;
  maxContacts: number;
}

const DEFAULT_RADAR_MEMORY: RadarMemorySettings = {
  enemySeconds: 3,
  deathSeconds: 5,
  fadeSeconds: 1,
  altitudeMeters: 2,
  maxContacts: 64,
};

interface ContactRecord {
  position: RadarVec3;
  yaw: number;
  at: number;
  dead: boolean;
  uncertain: boolean;
}

const copyVec = (p: RadarVec3): RadarVec3 => ({ x: p.x, y: p.y, z: p.z });
const isFiniteVec = (p: RadarVec3): boolean =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

/**
 * Pure 16Hz Radar Contact & Fog-of-War Information Model (ported from cs2go radar-state.ts).
 * Callers only pass authorized cone/LOS/gunfire sightings so hidden enemies and unspotted bomb
 * drops never leak onto the HUD.
 */
export class RadarContacts {
  private contacts = new Map<RadarId, ContactRecord>();
  private deadAllies = new Map<RadarId, ContactRecord>();
  private observedDeaths = new Set<RadarId>();
  private round?: string | number;
  private previousTime = -Infinity;
  private observer?: RadarId;
  private team?: RadarFaction;
  private mode?: 'team' | 'ffa';
  public readonly settings: RadarMemorySettings;

  constructor(settings: Partial<RadarMemorySettings> = {}) {
    this.settings = { ...DEFAULT_RADAR_MEMORY };
    for (const key of Object.keys(DEFAULT_RADAR_MEMORY) as (keyof RadarMemorySettings)[]) {
      const value = settings[key];
      if (value !== undefined && Number.isFinite(value) && value > 0) {
        this.settings[key] = value;
      }
    }
    this.settings.maxContacts = Math.max(1, Math.floor(this.settings.maxContacts));
  }

  public reset(): void {
    this.contacts.clear();
    this.deadAllies.clear();
    this.observedDeaths.clear();
    this.round = undefined;
    this.previousTime = -Infinity;
    this.observer = undefined;
    this.team = undefined;
    this.mode = undefined;
  }

  private altitude(y: number, observerY: number): -1 | 0 | 1 {
    const delta = y - observerY;
    if (delta > this.settings.altitudeMeters) return 1;
    if (delta < -this.settings.altitudeMeters) return -1;
    return 0;
  }

  private opacity(age: number, duration: number): number {
    return Math.max(0, Math.min(1, (duration - age) / Math.max(0.001, this.settings.fadeSeconds)));
  }

  public update(snapshot: RadarSnapshot): RadarFrame {
    const { now, observer, players, sightings } = snapshot;
    if (!Number.isFinite(now) || !isFiniteVec(observer.position)) {
      return { markers: [] };
    }

    const mode = snapshot.mode ?? 'team';
    if (
      snapshot.round !== this.round ||
      now < this.previousTime ||
      observer.id !== this.observer ||
      observer.team !== this.team ||
      mode !== this.mode
    ) {
      this.reset();
    }

    this.round = snapshot.round;
    this.previousTime = now;
    this.observer = observer.id;
    this.team = observer.team;
    this.mode = mode;

    const roster = new Map(players.map((p) => [p.id, p]));
    if (!roster.has(observer.id)) {
      roster.set(observer.id, { ...observer, alive: observer.alive !== false });
    }

    const isAlly = (player: RadarPlayer) =>
      player.id === observer.id || (mode === 'team' && player.team === observer.team);

    for (const [id, contact] of this.contacts) {
      const player = roster.get(id);
      const maxAge = contact.dead ? this.settings.deathSeconds : this.settings.enemySeconds;
      if (!player || isAlly(player) || now - contact.at >= maxAge) {
        this.contacts.delete(id);
      }
    }
    for (const id of this.observedDeaths) {
      if (!roster.has(id)) this.observedDeaths.delete(id);
    }
    for (const id of this.deadAllies.keys()) {
      if (!roster.has(id)) this.deadAllies.delete(id);
    }

    for (const sighting of sightings) {
      const player = roster.get(sighting.id);
      const at = sighting.at ?? now;
      if (
        !player ||
        !player.alive ||
        isAlly(player) ||
        !isFiniteVec(sighting.position) ||
        !Number.isFinite(at) ||
        at > now ||
        now - at >= this.settings.enemySeconds
      ) {
        continue;
      }
      const previous = this.contacts.get(player.id);
      if (previous && previous.at > at) continue;
      this.observedDeaths.delete(player.id);
      this.contacts.set(player.id, {
        position: copyVec(sighting.position),
        yaw: sighting.yaw ?? previous?.yaw ?? 0,
        at,
        dead: false,
        uncertain: sighting.kind === 'shot',
      });
    }

    for (const death of snapshot.deaths ?? []) {
      const player = roster.get(death.id);
      const previous = this.contacts.get(death.id);
      if (!player || isAlly(player) || this.observedDeaths.has(player.id)) continue;
      const position = death.position ?? previous?.position;
      if (position && isFiniteVec(position)) {
        this.observedDeaths.add(player.id);
        this.contacts.set(player.id, {
          position: copyVec(position),
          yaw: previous?.yaw ?? 0,
          at: now,
          dead: true,
          uncertain: false,
        });
      }
    }

    while (this.contacts.size > this.settings.maxContacts) {
      const oldestKey = this.contacts.keys().next().value;
      if (oldestKey === undefined) break;
      this.contacts.delete(oldestKey);
    }

    const markers: RadarMarker[] = [];
    for (const player of roster.values()) {
      const friendly = isAlly(player);
      let contact: ContactRecord | undefined;
      let kind: RadarMarker['kind'];

      if (friendly) {
        if (player.alive) {
          this.deadAllies.delete(player.id);
          contact = {
            position: copyVec(player.position),
            yaw: player.yaw,
            at: now,
            dead: false,
            uncertain: false,
          };
        } else {
          contact = this.deadAllies.get(player.id);
          if (!contact && isFiniteVec(player.position)) {
            contact = {
              position: copyVec(player.position),
              yaw: player.yaw,
              at: now,
              dead: true,
              uncertain: false,
            };
            this.deadAllies.set(player.id, contact);
          }
          if (contact && now - contact.at >= this.settings.deathSeconds) continue;
        }
        kind = player.alive ? (player.id === observer.id ? 'self' : 'ally') : 'death';
      } else if (snapshot.revealAll && player.alive) {
        contact = {
          position: copyVec(player.position),
          yaw: player.yaw,
          at: now,
          dead: false,
          uncertain: false,
        };
        kind = 'enemy';
      } else {
        contact = this.contacts.get(player.id);
        kind = contact?.dead ? 'death' : 'enemy';
      }

      if (!contact || !isFiniteVec(contact.position)) continue;
      const age = Math.max(0, now - contact.at);
      const duration = contact.dead ? this.settings.deathSeconds : this.settings.enemySeconds;
      markers.push({
        id: player.id,
        kind,
        team: player.team,
        position: copyVec(contact.position),
        yaw: contact.yaw,
        number: player.number,
        age,
        opacity: friendly && !contact.dead ? 1 : this.opacity(age, duration),
        uncertain: contact.uncertain || (!friendly && age > 0 && !contact.dead),
        altitude: this.altitude(contact.position.y, observer.position.y),
        carryingBomb: snapshot.bomb?.state === 'carried' && snapshot.bomb.carrier === player.id,
        hostile: !friendly,
      });
    }

    const knownBomb = snapshot.bomb;
    const bomb =
      knownBomb && isFiniteVec(knownBomb.position)
        ? {
            ...knownBomb,
            position: copyVec(knownBomb.position),
            age: 0,
            opacity: 1,
            uncertain: false,
            altitude: this.altitude(knownBomb.position.y, observer.position.y),
          }
        : undefined;

    return { markers, bomb };
  }
}
