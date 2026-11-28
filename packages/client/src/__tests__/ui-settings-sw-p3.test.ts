import { describe, it, expect } from 'vitest';
import { normalizeServerUrl, isValidPublicLobby } from '../ui/ServerBrowser.js';
import { isSoftwareRenderer, inspectRendererDiagnostics } from '../render/RendererDiagnostics.js';
import { setBuyProperty } from '../ui/BuyMenuUI.js';
import { CombatReportManager } from '../ui/CombatReportManager.js';
import { DEFAULT_KEY_BINDINGS, SettingsStore } from '../core/SettingsStore.js';

describe('P3: ServerBrowser, Buy Diffing, Renderer Diagnostics & SettingsStore Controls', () => {
  it('normalizes ws/wss URLs, enforces HTTPS upgrade security, and validates PublicLobby payloads', () => {
    expect(normalizeServerUrl('localhost:2567', false)).toEqual({ url: 'ws://localhost:2567' });
    expect(normalizeServerUrl('https://eu1.garam.example:2567', true)).toEqual({
      url: 'wss://eu1.garam.example:2567',
    });
    expect('error' in normalizeServerUrl('ws://remote.example:2567', true)).toBe(true);
    expect('error' in normalizeServerUrl('https://user:pass@remote.example', true)).toBe(true);

    expect(
      isValidPublicLobby({
        room: 'GRM-CITADEL',
        name: 'Official 5v5',
        mode: 'competitive',
        map: 'de_dust2',
        players: 2,
        capacity: 10,
        teams: { Vanguard: 1, Syndicate: 1 },
        phase: 'ROUND_LIVE',
      })
    ).toBe(true);

    expect(
      isValidPublicLobby({
        room: 'GRM-CITADEL',
        name: 'Corrupt',
        mode: 'casual',
        map: 'de_dust2',
        players: 99,
        capacity: 10,
      })
    ).toBe(false);
  });

  it('detects software WebGL renderers and performs idempotent DOM property diffing', () => {
    expect(isSoftwareRenderer('Google SwiftShader 4.0')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (NVIDIA GeForce RTX 4080)')).toBe(false);
    expect(inspectRendererDiagnostics(null).software).toBe(false);

    const mockEl = { textContent: '$800', disabled: false };
    setBuyProperty(mockEl, 'textContent', '$800');
    setBuyProperty(mockEl, 'disabled', true);
    expect(mockEl.disabled).toBe(true);
  });

  it('tracks damage exchange safely in Node & preserves full P3 keyBindings defaults', () => {
    const report = new CombatReportManager();
    report.recordDamageGiven('bot_1', 'Razor', 84, true);
    report.recordDamageTaken('bot_1', 'Razor', 100, false);
    report.show(); // safe no-op without DOM

    const store = SettingsStore.getInstance();
    expect(store.settings.keyBindings.forward).toBe(DEFAULT_KEY_BINDINGS.forward);
    expect(store.settings.keyBindings.radarOverview).toBe('KeyM');
    expect(store.settings.occlusionCulling).toBe(true);
    expect(store.settings.hudHue).toBe(198);
  });
});
