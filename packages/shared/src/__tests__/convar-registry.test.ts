import { describe, it, expect } from 'vitest';
import { ConVarRegistry, tokenizeConsoleLine } from '../console/ConVarRegistry.js';

describe('M2 Source 2 ConVarRegistry & Autoexec Engine', () => {
  it('tokenizes quotes, semicolons, and comments accurately', () => {
    const stmts = tokenizeConsoleLine('sv_cheats 1; bind "v" "noclip"; // ignored comment');
    expect(stmts).toEqual([
      ['sv_cheats', '1'],
      ['bind', 'v', 'noclip'],
    ]);
  });

  it('enforces sv_cheats 1 gating and clamps ConVar bounds', () => {
    const reg = new ConVarRegistry();
    const blocked = reg.execute('noclip');
    expect(blocked[0].level).toBe('warn');
    expect(blocked[0].text).toContain('sv_cheats');

    const clamped = reg.set('viewmodel_fov', 120);
    expect(clamped.ok).toBe(true);
    expect(clamped.value).toBe(68);

    reg.execute('sv_cheats 1');
    let noclipCalls = 0;
    const allowed = reg.execute('noclip', (cmd) => {
      if (cmd === 'noclip') noclipCalls++;
      return 'noclip toggled';
    });
    expect(noclipCalls).toBe(1);
    expect(allowed[0].text).toContain('noclip');
  });

  it('supports aliases, key binds, autocomplete suggestions, and autoexec.cfg roundtrip', () => {
    const reg = new ConVarRegistry();
    reg.execute('sensitivity 1.65; alias "+jumpthrow" "noclip"; bind v noclip');
    expect(reg.getBind('v')).toBe('noclip');
    expect(reg.getAliases()['+jumpthrow']).toBe('noclip');

    const suggestions = reg.suggest('view');
    expect(suggestions.some((s) => s.name === 'viewmodel_fov')).toBe(true);

    const script = reg.serializeAutoexec();
    expect(script).toContain('sensitivity "1.65"');
    expect(script).toContain('bind "v" "noclip"');

    const fresh = new ConVarRegistry();
    fresh.executeScript(script);
    expect(fresh.getNumber('sensitivity')).toBeCloseTo(1.65, 3);
    expect(fresh.getBind('v')).toBe('noclip');
  });
});
