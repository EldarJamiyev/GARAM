import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ProceduralAudio } from '../audio/ProceduralAudio.js';

describe('M7 Site A vs B C4 Pitch Differentiation & Blender CC0 Map GLBs', () => {
  it('stores compact Draco-compressed Blender + Poly Haven GLBs for de_anubis and de_ancient under 12 MB', () => {
    const mapsDir = path.resolve(process.cwd(), 'packages/client/public/models/maps');
    for (const file of ['de_anubis.glb', 'de_ancient.glb']) {
      const fullPath = path.join(mapsDir, file);
      expect(fs.existsSync(fullPath)).toBe(true);
      const stat = fs.statSync(fullPath);
      expect(stat.size).toBeGreaterThan(100_000);
      expect(stat.size).toBeLessThan(12 * 1024 * 1024);
    }
  });

  it('supports bombSite ("A" | "B") pitch differentiation parameter on ProceduralAudio.playBombBeep', () => {
    const audio = new ProceduralAudio();
    expect(typeof audio.playBombBeep).toBe('function');
    expect(() => audio.playBombBeep(undefined, undefined, [], false, 'A')).not.toThrow();
    expect(() => audio.playBombBeep(undefined, undefined, [], true, 'B')).not.toThrow();
  });
});
