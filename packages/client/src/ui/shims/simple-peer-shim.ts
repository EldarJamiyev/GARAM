/**
 * Safe offline no-op WebRTC Peer shim for `simple-peer` so importing
 * `third_party/cs2-react-hud` never creates RTCPeerConnections.
 */
export type SignalData = Record<string, unknown>;

export interface Instance {
  on(event: string, listener: (...args: unknown[]) => void): Instance;
  off(event: string, listener: (...args: unknown[]) => void): Instance;
  removeAllListeners(event?: string): Instance;
  signal(data: SignalData | string): void;
  destroy(): void;
}

export default class OfflinePeer implements Instance {
  public readonly _remoteStreams: MediaStream[] = [];
  private readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  public constructor(_opts?: unknown) {}

  public on(event: string, listener: (...args: unknown[]) => void): Instance {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return this;
  }

  public off(event: string, listener: (...args: unknown[]) => void): Instance {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  public removeAllListeners(event?: string): Instance {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
    return this;
  }

  public signal(_data: SignalData | string): void {
    // Offline no-op
  }

  public destroy(): void {
    this.listeners.clear();
  }
}
