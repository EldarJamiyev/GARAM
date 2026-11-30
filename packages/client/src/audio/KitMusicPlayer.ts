import { loadCs2goMusicKitCatalog, resolveCs2goUrl, type Cs2goMusicKitEntry } from '../render/CS2GoAssetCatalog.js';

export type MusicCueName =
  | 'menu'
  | 'mvp-preview'
  | 'start'
  | 'start-gg'
  | 'action'
  | 'selection'
  | 'match-found'
  | 'loading'
  | 'deathcam'
  | 'win'
  | 'lose'
  | 'mvp'
  | 'countdown'
  | 'bomb'
  | 'bomb-countdown'
  | 'hostage'
  | 'hostage-rescue'
  | 'match'
  | 'end';

export interface MusicCueDef {
  tracks: Array<string | { path: string; weight?: number }>;
  loop?: boolean;
  gain?: number;
  fadeOut?: number;
  stopAfter?: number;
  fadeIn?: { start: number; end: number; from: number; to: number };
}

export const GARAM_MUSIC_CUES: Record<string, MusicCueDef> = {
  menu: { tracks: ['/audio/source/music-menu.ogg'], loop: true, gain: 0.85, fadeOut: 0.6 },
  selection: { tracks: ['/audio/source/music-start.ogg'], loop: true, gain: 0.75, fadeOut: 0.4 },
  match: { tracks: ['/audio/source/music-match.ogg'], loop: false, gain: 0.9, fadeOut: 0.5 },
  start: { tracks: ['/audio/source/music-start.ogg'], loop: false, gain: 0.8, fadeOut: 0.5 },
  action: { tracks: ['/audio/source/music-start.ogg'], loop: false, gain: 0.8, fadeOut: 0.4, stopAfter: 12 },
  deathcam: { tracks: ['/audio/source/music-deathcam.ogg'], loop: false, gain: 0.85, fadeOut: 0.35 },
  win: { tracks: ['/audio/source/music-win.ogg'], loop: false, gain: 0.9, fadeOut: 0.5 },
  lose: { tracks: ['/audio/source/music-lose.ogg'], loop: false, gain: 0.9, fadeOut: 0.5 },
  mvp: { tracks: ['/audio/source/music-mvp.ogg'], loop: false, gain: 0.95, fadeOut: 0.6 },
  'mvp-preview': { tracks: ['/audio/source/music-mvp.ogg'], loop: false, gain: 0.85, fadeOut: 0.5 },
  countdown: { tracks: ['/audio/source/music-countdown.ogg'], loop: false, gain: 0.92, fadeOut: 0.3 },
  bomb: { tracks: ['/audio/source/music-bomb.ogg'], loop: true, gain: 0.78, fadeOut: 0.35 },
  'bomb-countdown': {
    tracks: ['/audio/source/music-bomb-countdown.ogg'],
    loop: false,
    gain: 0.95,
    fadeOut: 0.3,
  },
  end: { tracks: ['/audio/source/music-end.ogg'], loop: false, gain: 0.9, fadeOut: 0.8 },
};

interface ActiveMusicVoice {
  audio: HTMLAudioElement;
  cue: MusicCueDef;
  elapsed: number;
  fade: number;
  stopping: boolean;
}

export interface MusicPlayerState {
  kitId: string;
  cue: MusicCueName | null;
  isPlaying: boolean;
  trackUrl: string | null;
}

/**
 * Synced CS2 Music Kit event player using `cs2go-assets-v1` `/audio/music-kits/catalog.json`
 * and `/audio/source/music-*.ogg` cues with clean crossfade envelopes and suspend/resume support.
 */
export class KitMusicPlayer {
  public currentCue: MusicCueName | null = null;
  public activeKitId = 'valve_cs2_01';
  private catalogKits: Cs2goMusicKitEntry[] = [];
  private catalogLoaded = false;
  private volume = 0.25;
  private active?: ActiveMusicVoice;
  private outgoing?: ActiveMusicVoice;
  private timer?: ReturnType<typeof setTimeout>;
  private lastTick = 0;
  private suspended = false;
  private lastTrackUrl: string | null = null;
  private stateListeners: Set<(state: MusicPlayerState) => void> = new Set();
  private readonly createAudio: () => HTMLAudioElement;

  constructor(createAudio = () => new Audio()) {
    this.createAudio = createAudio;
  }

  public onStateChange(listener: (state: MusicPlayerState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public getState(): MusicPlayerState {
    return {
      kitId: this.activeKitId,
      cue: this.currentCue,
      isPlaying: Boolean(this.currentCue && !this.suspended),
      trackUrl: this.lastTrackUrl,
    };
  }

  private emitState(): void {
    const state = this.getState();
    this.stateListeners.forEach((cb) => cb(state));
  }

  public async loadCatalog(): Promise<Cs2goMusicKitEntry[]> {
    if (this.catalogLoaded) return this.catalogKits;
    if (typeof window === 'undefined' || typeof fetch !== 'function') return [];
    const data = await loadCs2goMusicKitCatalog();
    // catalog.json returns either `{ kits: [...] }` or an array depending on wrapper
    const list = Array.isArray(data)
      ? data
      : Array.isArray((data as unknown as { kits?: Cs2goMusicKitEntry[] })?.kits)
        ? (data as unknown as { kits: Cs2goMusicKitEntry[] }).kits
        : [];
    this.catalogKits = list;
    this.catalogLoaded = true;
    this.emitState();
    return this.catalogKits;
  }

  public getKits(): readonly Cs2goMusicKitEntry[] {
    return this.catalogKits;
  }

  public getActiveKit(): Cs2goMusicKitEntry | undefined {
    return this.catalogKits.find((k) => k.id === this.activeKitId) ?? this.catalogKits[0];
  }

  public getAvailableCues(kitId = this.activeKitId): MusicCueName[] {
    const kit = this.catalogKits.find((k) => k.id === kitId);
    const events = (kit as unknown as { events?: Record<string, MusicCueDef> } | undefined)?.events;
    const preferred: MusicCueName[] = [
      'mvp',
      'menu',
      'start',
      'action',
      'bomb',
      'countdown',
      'win',
      'deathcam',
    ];
    if (!events) return preferred;
    const available = preferred.filter((c) => Boolean(events[c]?.tracks?.length));
    return available.length > 0 ? available : preferred;
  }

  public setMusicKit(kitId: string): void {
    this.activeKitId = kitId || 'valve_cs2_01';
    if (this.currentCue && !this.suspended) {
      const cue = this.currentCue;
      this.currentCue = null;
      this.play(cue);
    } else {
      this.emitState();
    }
  }

  public async previewKit(kitId: string, cue: MusicCueName = 'mvp-preview'): Promise<void> {
    await this.loadCatalog();
    this.activeKitId = kitId || 'valve_cs2_01';
    this.currentCue = null;
    this.play(cue);
  }

  public togglePlayPause(defaultCue: MusicCueName = 'mvp'): void {
    if (this.currentCue && !this.suspended) {
      this.currentCue = null;
      this.stopAll();
      this.emitState();
    } else {
      this.suspended = false;
      this.play(defaultCue);
    }
  }

  public setVolume(masterVolume01: number, musicVolume01: number): void {
    this.volume = Math.max(0, Math.min(1, masterVolume01 * musicVolume01));
    if (this.active) this.applyVoiceVolume(this.active);
    if (this.outgoing) this.applyVoiceVolume(this.outgoing);
  }

  public play(cueName: MusicCueName | null): void {
    if (cueName === this.currentCue && !this.suspended) {
      if (this.active && !this.active.audio.paused) return;
    }
    this.currentCue = cueName;
    if (!cueName || this.suspended) {
      this.stopAll();
      this.emitState();
      return;
    }

    if (!this.catalogLoaded && typeof window !== 'undefined' && typeof fetch === 'function') {
      void this.loadCatalog().then(() => {
        if (this.currentCue === cueName && this.catalogKits.length > 0 && !this.suspended) {
          this.currentCue = null;
          this.play(cueName);
        }
      });
    }

    const kit = this.catalogKits.find((k) => k.id === this.activeKitId);
    const events = (kit as unknown as { events?: Record<string, MusicCueDef> } | undefined)?.events;
    const lookupCue = cueName === 'mvp-preview' && !events?.['mvp-preview'] ? 'mvp' : cueName;
    const kitEvent = events?.[lookupCue] ?? events?.[cueName];
    const cue = kitEvent ?? GARAM_MUSIC_CUES[cueName] ?? GARAM_MUSIC_CUES.menu;
    if (!cue || cue.tracks.length === 0) {
      this.emitState();
      return;
    }

    this.retireActive();
    const audio = this.createAudio();
    const rawPick = cue.tracks[Math.floor(Math.random() * cue.tracks.length)];
    const rawPath = typeof rawPick === 'string' ? rawPick : rawPick.path;
    const track = rawPath.startsWith('/cs2go-assets/') || /^https?:\/\//.test(rawPath)
      ? rawPath
      : resolveCs2goUrl(rawPath);
    this.lastTrackUrl = track;
    audio.preload = 'none';
    audio.src = track;
    audio.loop = !!cue.loop;

    const voice: ActiveMusicVoice = { audio, cue, elapsed: 0, fade: 0, stopping: false };
    this.active = voice;
    audio.onended = () => {
      if (this.active === voice && !cue.loop) {
        this.currentCue = null;
        this.releaseVoice(voice);
        this.active = undefined;
        this.emitState();
      }
    };
    this.applyVoiceVolume(voice);
    try {
      void audio.play().catch(() => {});
    } catch {}
    this.emitState();
    this.schedule();
  }

  public suspend(): void {
    this.suspended = true;
    this.stopAll();
    this.emitState();
  }

  public resume(): void {
    this.suspended = false;
    if (this.currentCue) {
      const cue = this.currentCue;
      this.currentCue = null;
      this.play(cue);
    } else {
      this.emitState();
    }
  }

  public stopAll(): void {
    this.releaseVoice(this.active);
    this.releaseVoice(this.outgoing);
    this.active = undefined;
    this.outgoing = undefined;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  public dispose(): void {
    this.currentCue = null;
    this.stopAll();
  }

  private retireActive(): void {
    const v = this.active;
    if (!v) return;
    this.releaseVoice(this.outgoing);
    this.outgoing = undefined;
    this.active = undefined;
    if (!v.cue.fadeOut || v.audio.paused) {
      this.releaseVoice(v);
    } else {
      v.stopping = true;
      v.fade = 0;
      this.outgoing = v;
    }
  }

  private releaseVoice(voice?: ActiveMusicVoice): void {
    if (!voice) return;
    voice.audio.onended = null;
    try {
      voice.audio.pause();
      voice.audio.removeAttribute('src');
      voice.audio.load();
    } catch {}
  }

  private applyVoiceVolume(voice: ActiveMusicVoice): void {
    const fadeMul = voice.stopping
      ? Math.max(0, 1 - voice.fade / Math.max(0.01, voice.cue.fadeOut ?? 0.35))
      : 1;
    let inMul = 1;
    if (voice.cue.fadeIn) {
      const { start, end, from, to } = voice.cue.fadeIn;
      const frac = Math.max(0, Math.min(1, (voice.elapsed - start) / Math.max(0.001, end - start)));
      inMul = from + (to - from) * frac;
    }
    voice.audio.volume = Math.max(
      0,
      Math.min(1, this.volume * (voice.cue.gain ?? 1) * fadeMul * inMul)
    );
  }

  private schedule(): void {
    if (this.timer !== undefined) return;
    this.lastTick = performance.now();
    this.timer = setTimeout(() => this.tick(), 30);
  }

  private tick(): void {
    this.timer = undefined;
    const now = performance.now();
    const dt = Math.max(0, (now - this.lastTick) / 1000);
    this.lastTick = now;

    if (this.active) {
      this.active.elapsed += dt;
      if (this.active.cue.stopAfter !== undefined && this.active.elapsed >= this.active.cue.stopAfter) {
        this.retireActive();
        this.currentCue = null;
      } else {
        this.applyVoiceVolume(this.active);
      }
    }

    if (this.outgoing) {
      this.outgoing.elapsed += dt;
      this.outgoing.fade += dt;
      this.applyVoiceVolume(this.outgoing);
      if (this.outgoing.fade >= (this.outgoing.cue.fadeOut ?? 0.35)) {
        this.releaseVoice(this.outgoing);
        this.outgoing = undefined;
      }
    }

    if (this.active || this.outgoing) {
      this.schedule();
    }
  }
}
