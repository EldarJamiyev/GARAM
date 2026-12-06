import { CstvReplayRecorder, MAP_REGISTRY, type ReplayTickFrame } from '@garam/shared';
import { BrowserDemParser, type BrowserDemHeaderSummary } from '../match/BrowserDemParser.js';

export class CstvReplayPlayerUI {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private sliderEl: HTMLInputElement | null = null;
  private statusEl: HTMLElement | null = null;
  private fileInputEl: HTMLInputElement | null = null;
  private recorder: CstvReplayRecorder;
  private demParser = new BrowserDemParser();
  private loadedDemHeader: BrowserDemHeaderSummary | null = null;
  private archiveFrames: ReplayTickFrame[] = [];
  private cursor = 0;
  private playing = false;
  private playbackSpeed = 1;
  private timer: ReturnType<typeof setInterval> | null = null;
  public isOpen = false;

  constructor(recorder: CstvReplayRecorder) {
    this.recorder = recorder;
  }

  public setRecorder(recorder: CstvReplayRecorder): void {
    this.recorder = recorder;
    this.loadedDemHeader = null;
    this.refreshArchive();
  }

  public async loadDemBuffer(buf: ArrayBuffer | Uint8Array | Blob): Promise<{
    header: BrowserDemHeaderSummary;
    frameCount: number;
  }> {
    const parsed = await this.demParser.parseDemoBuffer(buf);
    this.loadedDemHeader = parsed.header;
    this.archiveFrames = parsed.frames;
    this.cursor = 0;
    this.setPlaying(false);
    if (this.sliderEl) {
      this.sliderEl.max = String(Math.max(0, this.archiveFrames.length - 1));
      this.sliderEl.value = '0';
    }
    this.renderFrame();
    return { header: parsed.header, frameCount: parsed.frames.length };
  }

  public open(): void {
    this.isOpen = true;
    this.ensureDom();
    this.refreshArchive();
    if (this.root) this.root.style.display = 'flex';
    this.renderFrame();
  }

  public close(): void {
    this.isOpen = false;
    this.setPlaying(false);
    if (this.root) this.root.style.display = 'none';
  }

  public refreshArchive(): void {
    try {
      const parsed = JSON.parse(this.recorder.exportDemoJson()) as { frames?: ReplayTickFrame[] };
      this.archiveFrames = Array.isArray(parsed.frames) ? parsed.frames : [];
    } catch {
      this.archiveFrames = [];
    }
    this.cursor = Math.min(this.cursor, Math.max(0, this.archiveFrames.length - 1));
    if (this.sliderEl) {
      this.sliderEl.max = String(Math.max(0, this.archiveFrames.length - 1));
      this.sliderEl.value = String(this.cursor);
    }
    this.renderFrame();
  }

  public seekIndex(idx: number): void {
    if (this.archiveFrames.length === 0) return;
    this.cursor = Math.max(0, Math.min(this.archiveFrames.length - 1, idx));
    if (this.sliderEl) this.sliderEl.value = String(this.cursor);
    this.renderFrame();
  }

  private setPlaying(next: boolean): void {
    this.playing = next;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (next && this.archiveFrames.length > 0) {
      this.timer = setInterval(() => {
        if (this.cursor + 1 >= this.archiveFrames.length) {
          this.setPlaying(false);
          return;
        }
        this.seekIndex(this.cursor + 1);
      }, Math.max(20, Math.round(62 / this.playbackSpeed)));
    }
  }

  private ensureDom(): void {
    if (this.root || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'cs2-cstv-replay-modal';
    el.style.cssText =
      'position:fixed;inset:0;z-index:290;display:none;align-items:center;justify-content:center;' +
      'background:rgba(6,10,18,0.92);backdrop-filter:blur(8px);color:#f8fafc;font-family:Inter,sans-serif;';

    el.innerHTML = `
      <div style="width:min(760px,92vw);background:#0f172a;border:1px solid rgba(56,189,248,0.4);border-radius:8px;padding:18px 22px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:11px;letter-spacing:1.6px;color:#38bdf8;font-weight:800;">CSTV .CS2DEM REPLAY &amp; HEATMAP SCRUBBER</div>
            <div id="cstv-status-text" style="font-size:14px;font-weight:700;color:#e2e8f0;margin-top:2px;">0 FRAMES</div>
          </div>
          <button type="button" id="cstv-close-btn" style="background:none;border:1px solid rgba(148,163,184,0.3);color:#cbd5e1;padding:5px 10px;border-radius:4px;cursor:pointer;">CLOSE</button>
        </div>
        <div style="display:flex;justify-content:center;background:#020617;border-radius:6px;padding:12px;border:1px solid rgba(148,163,184,0.2);">
          <canvas id="cstv-minimap-canvas" width="360" height="360" style="border-radius:4px;"></canvas>
        </div>
        <input type="range" id="cstv-scrubber" min="0" max="0" value="0" style="width:100%;">
        <div style="display:flex;gap:8px;justify-content:space-between;align-items:center;">
          <div style="display:flex;gap:6px;">
            <button type="button" id="cstv-play-btn" class="cust-btn">PLAY / PAUSE</button>
            <button type="button" id="cstv-speed-btn" class="cust-btn">SPEED 1x</button>
            <label for="cstv-dem-input" class="cust-btn" style="cursor:pointer;display:inline-flex;align-items:center;">LOAD .DEM / .CS2DEM</label>
            <input type="file" id="cstv-dem-input" accept=".dem,.json,.cs2dem" style="display:none;" />
          </div>
          <button type="button" id="cstv-export-btn" class="cust-btn">EXPORT .CS2DEM JSON</button>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    this.root = el;
    this.canvas = el.querySelector('#cstv-minimap-canvas');
    this.sliderEl = el.querySelector('#cstv-scrubber');
    this.statusEl = el.querySelector('#cstv-status-text');
    this.fileInputEl = el.querySelector('#cstv-dem-input');

    this.fileInputEl?.addEventListener('change', async () => {
      const file = this.fileInputEl?.files?.[0];
      if (!file) return;
      if (file.name.toLowerCase().endsWith('.dem')) {
        try {
          await this.loadDemBuffer(file);
        } catch (err) {
          if (this.statusEl) {
            this.statusEl.textContent = `DEM ERROR: ${err instanceof Error ? err.message : String(err)}`;
          }
        }
      } else {
        const text = await file.text();
        const rehydrated = CstvReplayRecorder.importDemoJson(text);
        this.setRecorder(rehydrated);
      }
    });

    el.querySelector('#cstv-close-btn')?.addEventListener('click', () => this.close());
    el.querySelector('#cstv-play-btn')?.addEventListener('click', () => this.setPlaying(!this.playing));
    el.querySelector('#cstv-speed-btn')?.addEventListener('click', (e) => {
      const speeds = [0.5, 1, 2, 4];
      this.playbackSpeed = speeds[(speeds.indexOf(this.playbackSpeed) + 1) % speeds.length];
      (e.target as HTMLElement).textContent = `SPEED ${this.playbackSpeed}x`;
      if (this.playing) this.setPlaying(true);
    });
    el.querySelector('#cstv-export-btn')?.addEventListener('click', () => {
      const json = this.recorder.exportDemoJson();
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([json], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `garam_${this.recorder.mapId}.cs2dem.json`;
        a.click();
      }
    });
    this.sliderEl?.addEventListener('input', () => {
      this.seekIndex(parseInt(this.sliderEl?.value || '0', 10) || 0);
    });
  }

  private renderFrame(): void {
    const frame = this.archiveFrames[this.cursor];
    if (this.statusEl) {
      this.statusEl.textContent = frame
        ? `ROUND ${frame.round} · TICK ${frame.tick} · ${frame.timeSec.toFixed(1)}s (${this.cursor + 1}/${this.archiveFrames.length})`
        : `NO REPLAY FRAMES RECORDED YET`;
    }
    if (!this.canvas || !frame) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);

    const mapKey = this.loadedDemHeader?.mapName || this.recorder.mapId;
    const desc =
      MAP_REGISTRY[mapKey as keyof typeof MAP_REGISTRY] ?? MAP_REGISTRY.de_dust2;
    const span = Math.max(20, desc.bounds.maxX - desc.bounds.minX, desc.bounds.maxZ - desc.bounds.minZ) + 8;
    const cx = (desc.bounds.minX + desc.bounds.maxX) * 0.5;
    const cz = (desc.bounds.minZ + desc.bounds.maxZ) * 0.5;
    const toPt = (px: number, pz: number) => ({
      x: ((px - cx) / span + 0.5) * w,
      y: ((pz - cz) / span + 0.5) * h,
    });

    // Subtle map geometry background
    ctx.fillStyle = 'rgba(51, 65, 85, 0.45)';
    for (const b of desc.blocks.slice(0, 260)) {
      if (b.maxY - b.minY < 0.5) continue;
      const p0 = toPt(b.minX, b.minZ);
      const p1 = toPt(b.maxX, b.maxZ);
      ctx.fillRect(p0.x, p0.y, Math.max(2, p1.x - p0.x), Math.max(2, p1.y - p0.y));
    }

    // Actors + death heatmap crosses
    for (const actor of frame.actors) {
      const p = toPt(actor.pos.x, actor.pos.z);
      if (actor.hp <= 0) {
        ctx.strokeStyle = 'rgba(239,68,68,0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x - 4, p.y - 4);
        ctx.lineTo(p.x + 4, p.y + 4);
        ctx.moveTo(p.x + 4, p.y - 4);
        ctx.lineTo(p.x - 4, p.y + 4);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = actor.team === 'Vanguard' ? '#38bdf8' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = actor.team === 'Vanguard' ? '#bae6fd' : '#fde68a';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.sin(actor.yaw) * 10, p.y - Math.cos(actor.yaw) * 10);
      ctx.stroke();
    }
  }
}
