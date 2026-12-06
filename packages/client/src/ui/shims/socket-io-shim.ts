/**
 * Safe offline no-op emitter shim for `socket.io-client` so importing
 * `third_party/cs2-react-hud` never opens external WebSocket/HTTP connections.
 */
export type SocketListener = (...args: unknown[]) => void;

export interface OfflineSocket {
  connected: boolean;
  disconnected: boolean;
  id: string;
  on(event: string, listener: SocketListener): OfflineSocket;
  once(event: string, listener: SocketListener): OfflineSocket;
  off(event: string, listener?: SocketListener): OfflineSocket;
  emit(event: string, ...args: unknown[]): OfflineSocket;
  removeAllListeners(event?: string): OfflineSocket;
  connect(): OfflineSocket;
  disconnect(): OfflineSocket;
  close(): OfflineSocket;
}

export function io(_uri?: string, _opts?: unknown): OfflineSocket {
  const listeners = new Map<string, Set<SocketListener>>();
  const sock: OfflineSocket = {
    connected: false,
    disconnected: true,
    id: 'offline-garam-socket',
    on(event, listener) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener);
      return sock;
    },
    once(event, listener) {
      const wrapper: SocketListener = (...args) => {
        sock.off(event, wrapper);
        listener(...args);
      };
      return sock.on(event, wrapper);
    },
    off(event, listener) {
      if (!listener) {
        listeners.delete(event);
      } else {
        listeners.get(event)?.delete(listener);
      }
      return sock;
    },
    emit() {
      return sock;
    },
    removeAllListeners(event) {
      if (event) listeners.delete(event);
      else listeners.clear();
      return sock;
    },
    connect() {
      return sock;
    },
    disconnect() {
      return sock;
    },
    close() {
      return sock;
    },
  };
  return sock;
}

export const connect = io;
export default io;
