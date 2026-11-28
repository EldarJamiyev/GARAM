export const MAX_TEAM_CHAT_LINES = 4;
export const MAX_TEAM_CHAT_LENGTH = 120;

export type ChatTeam = 'Vanguard' | 'Syndicate';

export interface TeamChatEntry {
  senderName: string;
  team: ChatTeam;
  text: string;
  callout?: string;
  isLocal?: boolean;
  timestamp?: number;
}

export function sanitizeTeamChatText(raw: string): string {
  return raw
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEAM_CHAT_LENGTH);
}

/**
 * Pure team-only chat ring buffer enforcing strict faction isolation and
 * a hard visible-line ceiling of 4 lines (matching CS2's compact bottom-left feed).
 */
export class TeamChatBuffer {
  private entries: TeamChatEntry[] = [];
  private readonly maxLines: number;

  constructor(maxLines = MAX_TEAM_CHAT_LINES) {
    this.maxLines = Math.max(1, Math.min(4, maxLines));
  }

  public addMessage(entry: TeamChatEntry, localTeam: ChatTeam): TeamChatEntry | null {
    if (entry.team !== localTeam) {
      return null;
    }
    const cleanText = sanitizeTeamChatText(entry.text);
    if (!cleanText) {
      return null;
    }

    const normalized: TeamChatEntry = {
      senderName: (entry.senderName || 'Operator').trim().slice(0, 24) || 'Operator',
      team: entry.team,
      text: cleanText,
      callout: entry.callout ? entry.callout.trim().slice(0, 32) : undefined,
      isLocal: Boolean(entry.isLocal),
      timestamp: entry.timestamp ?? Date.now(),
    };

    this.entries.push(normalized);
    while (this.entries.length > this.maxLines) {
      this.entries.shift();
    }
    return normalized;
  }

  public getVisibleMessages(): readonly TeamChatEntry[] {
    return this.entries;
  }

  public clear(): void {
    this.entries = [];
  }
}
