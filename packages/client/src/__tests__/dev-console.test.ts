import { describe, it, expect } from 'vitest';
import { ConVarRegistry } from '@garam/shared';
import { DevConsoleUI } from '../ui/DevConsoleUI.js';

describe('M2 DevConsoleUI & Console Command Dispatch', () => {
  it('submits commands, routes custom actions cleanly, and maintains history & clear()', () => {
    const reg = new ConVarRegistry();
    const actions: Array<{ cmd: string; args: string[] }> = [];
    const ui = new DevConsoleUI(reg, {
      onCommandAction: (cmd, args) => {
        actions.push({ cmd, args });
        return `executed ${cmd}`;
      },
    });

    ui.submit('sv_cheats 1; bot_place');
    expect(actions).toEqual([{ cmd: 'bot_place', args: [] }]);
    expect(ui.getEntries().some((e) => e.text.includes('executed bot_place'))).toBe(true);

    ui.submit('echo Hello Source 2');
    expect(ui.getEntries().some((e) => e.text === 'Hello Source 2')).toBe(true);

    ui.submit('clear');
    expect(ui.getEntries()).toHaveLength(0);
  });
});
