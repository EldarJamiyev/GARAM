import { buildValveGsiPayload, type GsiBuildInput, type ValveGsiPayload } from '@garam/shared';

export class GsiPublisher {
  private lastEmitMs = 0;
  private minIntervalMs: number;
  private endpointUrl: string | null;
  private authToken?: string;
  private channel: BroadcastChannel | null = null;
  public latestPayload: ValveGsiPayload | null = null;

  constructor(opts: { endpointUrl?: string | null; authToken?: string; intervalMs?: number } = {}) {
    this.endpointUrl = opts.endpointUrl ?? null;
    this.authToken = opts.authToken;
    this.minIntervalMs = opts.intervalMs ?? 125; // ~8Hz clean GSI update cadence
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel('garam-gsi');
      } catch {
        this.channel = null;
      }
    }
  }

  public setEndpoint(url: string | null, token?: string): void {
    this.endpointUrl = url;
    if (token !== undefined) this.authToken = token;
  }

  public publish(input: GsiBuildInput, force = false, nowMs = Date.now()): ValveGsiPayload | null {
    if (!force && nowMs - this.lastEmitMs < this.minIntervalMs) {
      return null;
    }
    this.lastEmitMs = nowMs;

    const payload = buildValveGsiPayload({
      ...input,
      ...(this.authToken ? { authToken: this.authToken } : {}),
    });
    this.latestPayload = payload;

    if (this.channel) {
      try {
        this.channel.postMessage(payload);
      } catch {
        // ignore serialization/channel edge cases
      }
    }

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('garam:gsi', { detail: payload }));
      } catch {
        // ignore in non-browser stubs
      }
    }

    if (this.endpointUrl && typeof fetch === 'function') {
      void fetch(this.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }

    return payload;
  }

  public dispose(): void {
    this.channel?.close();
    this.channel = null;
  }
}
