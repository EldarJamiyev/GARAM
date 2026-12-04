import { PlayerInput } from '../physics/KinematicPlayerController.js';
import type { SubtickEvent } from '../physics/SubtickEngine.js';
import type { MapId } from '../maps/MapRegistry.js';
import type { MatchMode } from '../simulation/MatchModes.js';

export interface NetOperatorState {
  id: string;
  entitySlot?: number;
  name: string;
  team: 'Vanguard' | 'Syndicate';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  health: number;
  armor: number;
  hasHelmet?: boolean;
  hasDefuseKit?: boolean;
  activeWeapon: string;
  currentAmmo: number;
  reserveAmmo: number;
  isScoped: boolean;
  isReloading: boolean;
  isCrouching: boolean;
  isDead: boolean;
  ping: number;
  kills: number;
  deaths: number;
}

export interface NetRosterEntry {
  slot: number;
  id: string;
  name: string;
  team: 'Vanguard' | 'Syndicate';
}

export interface NetBombState {
  isPlanted: boolean;
  site: 'A' | 'B' | null;
  x: number;
  y: number;
  z: number;
  plantProgress: number;
  defuseProgress: number;
  timeRemaining: number;
}

// Client -> Server Packets
export type ClientPacket =
  | { type: 'join'; callsign: string; faction: 'Vanguard' | 'Syndicate'; mapId?: MapId; mode?: MatchMode }
  | { type: 'input'; seq: number; timestamp: number; input: PlayerInput; weaponId: string; subtickEvents?: SubtickEvent[] }
  | { type: 'fire'; seq: number; targetServerTime: number; weaponId: string; direction: { x: number; y: number; z: number }; yaw: number; pitch: number; isSecondaryMelee?: boolean; isScoped?: boolean; subtickFraction?: number }
  | { type: 'reload' }
  | { type: 'buy'; item: string }
  | { type: 'utility_throw'; utilityType: string; mode: 'long' | 'medium' | 'short'; origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number } }
  | { type: 'plant_defuse'; action: 'plant' | 'defuse' | 'cancel' }
  | { type: 'secondary_toggle'; weaponId: string; mode: 'silencer' | 'burst' | 'shield' }
  | { type: 'autobuy' }
  | { type: 'rebuy' }
  | { type: 'radio_cmd'; commandId: string; callout: string }
  | { type: 'team_chat'; text: string }
  | { type: 'spray_logo'; emblemId: string; pos: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number } }
  | { type: 'breakable_hit'; blockId: string; damage: number }
  | { type: 'call_vote'; issue: 'timeout' | 'changelevel' | 'kick' | 'scramble' | 'surrender'; target?: string }
  | { type: 'cast_vote'; vote: 'yes' | 'no' }
  | { type: 'ping'; timestamp: number }
  | { type: 'pong_challenge'; nonce: number };

// Server -> Client Packets
export type ServerPacket =
  | { type: 'welcome'; playerId: string; entitySlot: number; team: 'Vanguard' | 'Syndicate'; tickRate: number; cash?: number; mapId?: MapId; mode?: MatchMode }
  | { type: 'roster_sync'; entries: NetRosterEntry[] }
  | { type: 'snapshot'; tick: number; serverTimestamp: number; lastAckSeq: number; players: NetOperatorState[]; bomb: NetBombState; roundPhase: string; roundTime: number; ctScore: number; tScore: number }
  | { type: 'hit_confirm'; targetId: string; damage: number; isHeadshot: boolean; victimHealth: number }
  | { type: 'kill_event'; killerId: string; killerName: string; victimId: string; victimName: string; weaponName: string; headshot: boolean; reward: number }
  | { type: 'utility_event'; id: string; utilityType: string; origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number } }
  | { type: 'round_event'; phase: string; round: number; winner?: string; reason?: string; ctScore: number; tScore: number }
  | { type: 'economy_sync'; cash: number; ownedWeapons: string[]; armor: number; hasHelmet: boolean; hasDefuseKit: boolean }
  | { type: 'radio_broadcast'; senderName: string; team: 'Vanguard' | 'Syndicate'; text: string; callout: string }
  | { type: 'team_chat_broadcast'; senderId: string; senderName: string; team: 'Vanguard' | 'Syndicate'; text: string }
  | { type: 'breakable_broken'; blockId: string }
  | { type: 'spray_event'; emblemId: string; pos: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number } }
  | { type: 'vote_state'; active: boolean; issue?: string; title?: string; callerName?: string; yesVotes: number; noVotes: number; yesRequired: number; secondsLeft: number; result?: 'passed' | 'failed' }
  | { type: 'ping_challenge'; nonce: number }
  | { type: 'pong'; clientTimestamp: number; serverTimestamp: number };
