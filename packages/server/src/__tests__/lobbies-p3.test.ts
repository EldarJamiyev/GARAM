import { describe, it, expect, afterEach } from 'vitest';
import { RoomRegistry } from '../RoomRegistry.js';

describe('P3: RoomRegistry Public Lobbies & PIN Discovery', () => {
  const registries: RoomRegistry[] = [];
  afterEach(() => {
    while (registries.length > 0) {
      registries.pop()?.stopAll();
    }
  });

  it('lists persistent and custom public rooms with protocol v17 metadata while hiding private rooms', () => {
    const reg = new RoomRegistry();
    registries.push(reg);

    reg.createUniqueRoom({ name: 'Casual Dust II 10v10', mode: 'casual', isPublic: true, pin: '482910' });
    reg.createUniqueRoom({ name: 'Private Scrim', mode: 'competitive', isPublic: false, pin: '111222' });

    const lobbies = reg.listPublicLobbies();
    expect(lobbies.some((l) => l.room === 'GRM-CITADEL' && l.persistent)).toBe(true);
    expect(lobbies.some((l) => l.name === 'Casual Dust II 10v10' && l.capacity === 20)).toBe(true);
    expect(lobbies.some((l) => l.name === 'Private Scrim')).toBe(false);

    // PIN lookup resolves to the underlying room
    expect(reg.get('482910')).toBeDefined();
    expect(reg.get('111222')).toBeDefined();
  });
});
