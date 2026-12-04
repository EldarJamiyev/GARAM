import { randomBytes } from 'crypto';
import type { MatchMode } from '@garam/shared';
import { GameRoom } from './GameRoom.js';

export interface PublicLobbyInfo {
  room: string;
  name: string;
  mode: MatchMode;
  map: string;
  players: number;
  capacity: number;
  teams: { Vanguard: number; Syndicate: number };
  phase: string;
  persistent: boolean;
  bots: number;
}

export interface RoomMetadata {
  name: string;
  isPublic: boolean;
  persistent: boolean;
  pin?: string;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateRoomSuffix(length = 3): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

export class RoomRegistry {
  private rooms = new Map<string, GameRoom>();
  private roomMeta = new Map<string, RoomMetadata>();
  private pinToRoom = new Map<string, string>();
  private emptyTimestamps = new Map<string, number>();
  private reapInterval: NodeJS.Timeout | null = null;
  public static readonly IDLE_REAP_MS = 60_000; // 60 seconds
  public static readonly MAX_ROOMS = 12;
  public static readonly ROOM_CODE_REGEX = /^(GRM-[A-Z0-9]{3,10}|[0-9]{6})$/;

  constructor() {
    // Default persistent public competitive lobby
    this.rooms.set('GRM-CITADEL', new GameRoom());
    this.roomMeta.set('GRM-CITADEL', {
      name: 'GARAM OFFICIAL 5V5',
      isPublic: true,
      persistent: true,
    });

    // Background reaper for empty dynamic rooms
    this.reapInterval = setInterval(() => {
      this.reapIdleRooms();
    }, 10_000);
    this.reapInterval.unref(); // Prevents process hang on test exits
  }

  public getExisting(roomCode: string): GameRoom | undefined {
    let code = roomCode.toUpperCase().trim();
    if (this.pinToRoom.has(code)) {
      code = this.pinToRoom.get(code)!;
    }
    return this.rooms.get(code);
  }

  public getOrCreate(roomCode?: string): { room: GameRoom; code: string } {
    let code = roomCode ? roomCode.toUpperCase().trim() : 'GRM-CITADEL';
    if (this.pinToRoom.has(code)) {
      code = this.pinToRoom.get(code)!;
    }

    // Validate room code format; fallback to GRM-CITADEL if invalid
    if (!RoomRegistry.ROOM_CODE_REGEX.test(code)) {
      code = 'GRM-CITADEL';
    }

    if (this.rooms.has(code)) {
      this.emptyTimestamps.delete(code);
      return { room: this.rooms.get(code)!, code };
    }

    // Capacity limit: clamp to GRM-CITADEL if server reached MAX_ROOMS
    if (this.rooms.size >= RoomRegistry.MAX_ROOMS) {
      return { room: this.rooms.get('GRM-CITADEL')!, code: 'GRM-CITADEL' };
    }

    const newRoom = new GameRoom();
    this.rooms.set(code, newRoom);
    this.roomMeta.set(code, {
      name: `Room ${code}`,
      isPublic: true,
      persistent: false,
      pin: /^[0-9]{6}$/.test(code) ? code : undefined,
    });
    return { room: newRoom, code };
  }

  public createUniqueRoom(options?: {
    name?: string;
    isPublic?: boolean;
    mode?: MatchMode;
    pin?: string;
  }): { room: GameRoom; code: string; pin?: string } {
    if (this.rooms.size >= RoomRegistry.MAX_ROOMS) {
      return { room: this.rooms.get('GRM-CITADEL')!, code: 'GRM-CITADEL' };
    }

    let code = '';
    do {
      code = options?.pin && /^[0-9]{6}$/.test(options.pin) ? options.pin : `GRM-${generateRoomSuffix(3)}`;
    } while (this.rooms.has(code));

    const room = new GameRoom();
    if (options?.mode) {
      room.setMode(options.mode);
    }
    this.rooms.set(code, room);
    const meta: RoomMetadata = {
      name: (options?.name || `Lobby ${code}`).slice(0, 64),
      isPublic: options?.isPublic ?? true,
      persistent: false,
      pin: options?.pin,
    };
    this.roomMeta.set(code, meta);
    if (meta.pin) {
      this.pinToRoom.set(meta.pin, code);
    }
    return { room, code, pin: meta.pin };
  }

  public get(code: string): GameRoom | undefined {
    const upper = code.toUpperCase();
    return this.rooms.get(upper) ?? (this.pinToRoom.has(code) ? this.rooms.get(this.pinToRoom.get(code)!) : undefined);
  }

  public listPublicLobbies(): PublicLobbyInfo[] {
    const lobbies: PublicLobbyInfo[] = [];
    this.rooms.forEach((room, code) => {
      const meta = this.roomMeta.get(code);
      if (meta && !meta.isPublic) return;
      lobbies.push({
        room: code,
        name: meta?.name ?? code,
        mode: room.getMode(),
        map: room.getMapId(),
        players: room.getPlayerCount(),
        capacity: room.getMaxPlayers(),
        teams: room.getTeamCounts(),
        phase: room.getPhase(),
        persistent: meta?.persistent ?? code === 'GRM-CITADEL',
        bots: room.getBotCount(),
      });
    });
    return lobbies.slice(0, 128);
  }

  public reapIdleRooms(now = Date.now()): string[] {
    const reaped: string[] = [];

    this.rooms.forEach((room, code) => {
      // Never reap the default lobby
      if (code === 'GRM-CITADEL') return;

      const activePlayers = room.getPlayerCount();
      if (activePlayers === 0) {
        if (!this.emptyTimestamps.has(code)) {
          this.emptyTimestamps.set(code, now);
        } else {
          const emptySince = this.emptyTimestamps.get(code)!;
          if (now - emptySince >= RoomRegistry.IDLE_REAP_MS) {
            room.stop();
            this.rooms.delete(code);
            const meta = this.roomMeta.get(code);
            if (meta?.pin) this.pinToRoom.delete(meta.pin);
            this.roomMeta.delete(code);
            this.emptyTimestamps.delete(code);
            reaped.push(code);
          }
        }
      } else {
        this.emptyTimestamps.delete(code);
      }
    });

    return reaped;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public stopAll(): void {
    if (this.reapInterval) {
      clearInterval(this.reapInterval);
      this.reapInterval = null;
    }
    this.rooms.forEach(r => r.stop());
    this.rooms.clear();
    this.emptyTimestamps.clear();
  }
}
