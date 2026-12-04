import type { ConVarRegistry } from '@garam/shared';
import { settingsStore } from '../core/SettingsStore.js';

export interface DevConsoleLogEntry {
  level: 'info' | 'warn' | 'error' | 'cmd';
  text: string;
}

export interface DevConsoleCallbacks {
  onCommandAction?: (command: string, args: string[]) => string | void;
  onClose?: () => void;
}

export class DevConsoleUI {
  private registry: ConVarRegistry;
  private callbacks: DevConsoleCallbacks;
  private root: HTMLElement | null = null;
  private logEl: HTMLElement | null = null;
  private inputEl: HTMLInputElement | null = null;
  private suggestEl: HTMLElement | null = null;
  private entries: DevConsoleLogEntry[] = [];
  private commandHistory: string[] = [];
  private historyCursor = -1;
  public isOpen = false;

  constructor(registry: ConVarRegistry, callbacks: DevConsoleCallbacks = {}) {
    this.registry = registry;
    this.callbacks = callbacks;
    this.print('GARAM // Source 2 Developer Console ready. Type "help" or "cvarlist".', 'info');
  }

  public getEntries(): readonly DevConsoleLogEntry[] {
    return this.entries;
  }

  public print(text: string, level: DevConsoleLogEntry['level'] = 'info'): void {
    this.entries.push({ level, text });
    if (this.entries.length > 350) {
      this.entries.shift();
    }
    this.renderLog();
  }

  public clear(): void {
    this.entries = [];
    this.renderLog();
  }

  public toggle(force?: boolean): void {
    const next = force !== undefined ? force : !this.isOpen;
    if (next === this.isOpen) return;
    this.isOpen = next;
    if (next) {
      this.ensureDom();
      if (this.root) this.root.style.display = 'flex';
      this.renderLog();
      this.renderSuggestions();
      setTimeout(() => this.inputEl?.focus(), 0);
    } else {
      if (this.root) this.root.style.display = 'none';
      this.callbacks.onClose?.();
    }
  }

  public submit(rawLine: string): Array<{ level: 'info' | 'warn' | 'error'; text: string }> {
    const line = rawLine.trim();
    if (!line) return [];
    this.print(`] ${line}`, 'cmd');
    this.commandHistory.unshift(line);
    if (this.commandHistory.length > 80) this.commandHistory.pop();
    this.historyCursor = -1;

    const results = this.registry.execute(line, (cmd, args) => {
      if (cmd === 'clear') {
        this.clear();
        return '';
      }
      return this.callbacks.onCommandAction?.(cmd, args);
    });
    for (const r of results) {
      this.print(r.text, r.level);
    }
    this.renderSuggestions();
    return results;
  }

  private ensureDom(): void {
    if (this.root || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'cs2-dev-console';
    el.style.cssText =
      'position:fixed;top:0;left:0;right:0;height:46vh;min-height:280px;max-height:540px;' +
      'z-index:320;display:none;flex-direction:column;' +
      'background:rgba(10,14,22,0.94);backdrop-filter:blur(8px);' +
      'border-bottom:2px solid rgba(56,189,248,0.5);box-shadow:0 16px 48px rgba(0,0,0,0.85);' +
      'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#e2e8f0;';

    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 14px;background:rgba(15,23,42,0.92);border-bottom:1px solid rgba(148,163,184,0.2);">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;color:#38bdf8;">GARAM SOURCE 2 CONSOLE [~ / BACKQUOTE]</div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="dev-console-save-autoexec" style="background:#0f172a;border:1px solid rgba(56,189,248,0.45);color:#7dd3fc;padding:4px 9px;border-radius:4px;font-size:10px;cursor:pointer;font-weight:700;">SAVE AUTOEXEC.CFG</button>
          <button type="button" id="dev-console-run-autoexec" style="background:#0f172a;border:1px solid rgba(34,197,94,0.45);color:#4ade80;padding:4px 9px;border-radius:4px;font-size:10px;cursor:pointer;font-weight:700;">EXEC AUTOEXEC</button>
          <button type="button" id="dev-console-clear" style="background:#0f172a;border:1px solid rgba(148,163,184,0.3);color:#cbd5e1;padding:4px 9px;border-radius:4px;font-size:10px;cursor:pointer;">CLEAR</button>
          <button type="button" id="dev-console-close" style="background:none;border:none;color:#94a3b8;font-size:15px;cursor:pointer;">✕</button>
        </div>
      </div>
      <div id="dev-console-log" style="flex:1;overflow-y:auto;padding:10px 14px;font-size:12px;line-height:1.45;"></div>
      <div id="dev-console-suggest" style="display:flex;gap:6px;flex-wrap:wrap;padding:4px 14px;background:rgba(2,6,23,0.72);border-top:1px solid rgba(148,163,184,0.12);font-size:11px;"></div>
      <div style="display:flex;align-items:center;gap:8px;padding:8px 14px;background:rgba(2,6,23,0.95);border-top:1px solid rgba(56,189,248,0.3);">
        <span style="color:#38bdf8;font-weight:800;">]</span>
        <input id="dev-console-input" type="text" autocomplete="off" spellcheck="false"
          placeholder="Type ConVar or command (sv_cheats 1; noclip; bot_place; sensitivity 1.8)..."
          style="flex:1;background:transparent;border:none;outline:none;color:#f8fafc;font-family:inherit;font-size:12px;">
        <button type="button" id="dev-console-submit" style="background:#38bdf8;color:#082f49;border:none;border-radius:4px;padding:5px 12px;font-weight:800;font-size:11px;cursor:pointer;">SUBMIT</button>
      </div>
    `;
    document.body.appendChild(el);
    this.root = el;
    this.logEl = el.querySelector('#dev-console-log');
    this.inputEl = el.querySelector('#dev-console-input');
    this.suggestEl = el.querySelector('#dev-console-suggest');

    el.querySelector('#dev-console-close')?.addEventListener('click', () => this.toggle(false));
    el.querySelector('#dev-console-clear')?.addEventListener('click', () => this.clear());
    el.querySelector('#dev-console-save-autoexec')?.addEventListener('click', () => {
      const cfg = this.registry.serializeAutoexec();
      settingsStore.update('autoexecScript', cfg);
      this.print(`Saved autoexec.cfg (${cfg.split('\n').length - 1} lines).`, 'info');
    });
    el.querySelector('#dev-console-run-autoexec')?.addEventListener('click', () => {
      const script = settingsStore.settings.autoexecScript;
      if (!script) {
        this.print('autoexec.cfg is empty. Save ConVars or binds first.', 'warn');
        return;
      }
      const res = this.registry.executeScript(script, this.callbacks.onCommandAction);
      for (const r of res) this.print(r.text, r.level);
    });
    el.querySelector('#dev-console-submit')?.addEventListener('click', () => {
      if (!this.inputEl) return;
      this.submit(this.inputEl.value);
      this.inputEl.value = '';
      this.renderSuggestions();
    });

    this.inputEl?.addEventListener('input', () => this.renderSuggestions());
    this.inputEl?.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.toggle(false);
        return;
      }
      if (e.code === 'Enter') {
        e.preventDefault();
        if (!this.inputEl) return;
        this.submit(this.inputEl.value);
        this.inputEl.value = '';
        this.renderSuggestions();
        return;
      }
      if (e.code === 'Tab') {
        e.preventDefault();
        const firstToken = (this.inputEl?.value ?? '').trim().split(/\s+/)[0] ?? '';
        const matches = this.registry.suggest(firstToken, 1);
        if (matches[0] && this.inputEl) {
          this.inputEl.value = `${matches[0].name} `;
          this.renderSuggestions();
        }
        return;
      }
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        if (this.commandHistory.length === 0 || !this.inputEl) return;
        this.historyCursor = Math.min(this.commandHistory.length - 1, this.historyCursor + 1);
        this.inputEl.value = this.commandHistory[this.historyCursor];
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        if (!this.inputEl) return;
        this.historyCursor = Math.max(-1, this.historyCursor - 1);
        this.inputEl.value =
          this.historyCursor >= 0 ? this.commandHistory[this.historyCursor] : '';
      }
    });
  }

  private renderLog(): void {
    if (!this.logEl) return;
    this.logEl.innerHTML = this.entries
      .map((entry) => {
        const color =
          entry.level === 'error'
            ? '#f87171'
            : entry.level === 'warn'
              ? '#fbbf24'
              : entry.level === 'cmd'
                ? '#38bdf8'
                : '#cbd5e1';
        const esc = entry.text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        return `<div style="color:${color};white-space:pre-wrap;">${esc}</div>`;
      })
      .join('');
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  private renderSuggestions(): void {
    if (!this.suggestEl) return;
    const raw = (this.inputEl?.value ?? '').trim();
    const head = raw.split(/\s+/)[0] ?? '';
    const items = this.registry.suggest(head, 7);
    this.suggestEl.innerHTML = items
      .map((item) => {
        const val = item.currentValue !== undefined ? ` <span style="color:#94a3b8;">(${item.currentValue})</span>` : '';
        return `<button type="button" data-suggest="${item.name}" style="background:#0f172a;border:1px solid rgba(56,189,248,0.25);color:#e2e8f0;padding:2px 7px;border-radius:3px;font-size:10px;cursor:pointer;">${item.name}${val}</button>`;
      })
      .join('');
    this.suggestEl.querySelectorAll('[data-suggest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = (btn as HTMLElement).dataset.suggest;
        if (name && this.inputEl) {
          this.inputEl.value = `${name} `;
          this.inputEl.focus();
          this.renderSuggestions();
        }
      });
    });
  }
}
