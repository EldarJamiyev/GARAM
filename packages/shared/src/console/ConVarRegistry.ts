export type ConVarValue = number | string | boolean;

export interface ConVarDef {
  name: string;
  defaultValue: ConVarValue;
  type: 'number' | 'string' | 'boolean';
  min?: number;
  max?: number;
  requiresCheats?: boolean;
  description: string;
  archive?: boolean;
}

export interface ConCommandDef {
  name: string;
  usage: string;
  description: string;
  requiresCheats?: boolean;
  handler: (args: string[], ctx: ConsoleCommandContext) => string | string[] | void;
}

export interface ConsoleCommandContext {
  print: (line: string, level?: 'info' | 'warn' | 'error') => void;
  getConVar: (name: string) => ConVarValue | undefined;
  setConVar: (name: string, raw: ConVarValue) => ConVarResult;
  onAction?: (command: string, args: string[]) => string | void;
}

export interface ConVarResult {
  ok: boolean;
  message: string;
  value?: ConVarValue;
}

export interface ConVarAutocompleteItem {
  name: string;
  kind: 'cvar' | 'cmd' | 'alias';
  summary: string;
  currentValue?: ConVarValue;
}

export const BUILTIN_CONVARS: readonly ConVarDef[] = [
  {
    name: 'sv_cheats',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 1,
    description: 'Allow server practice/cheat commands (noclip, bot_place, sv_showimpacts).',
  },
  {
    name: 'sensitivity',
    defaultValue: 2.2,
    type: 'number',
    min: 0.05,
    max: 15,
    archive: true,
    description: 'Primary hipfire mouse sensitivity.',
  },
  {
    name: 'zoom_sensitivity_ratio',
    defaultValue: 1.0,
    type: 'number',
    min: 0.1,
    max: 3.0,
    archive: true,
    description: 'Additional sensitivity multiplier while scoped.',
  },
  {
    name: 'viewmodel_fov',
    defaultValue: 65,
    type: 'number',
    min: 54,
    max: 68,
    archive: true,
    description: 'First-person weapon viewmodel FOV (54..68).',
  },
  {
    name: 'viewmodel_offset_x',
    defaultValue: 0,
    type: 'number',
    min: -2.0,
    max: 2.5,
    archive: true,
    description: 'Viewmodel horizontal offset (-2..2.5).',
  },
  {
    name: 'viewmodel_offset_y',
    defaultValue: 0,
    type: 'number',
    min: -2.0,
    max: 2.0,
    archive: true,
    description: 'Viewmodel vertical offset (-2..2).',
  },
  {
    name: 'viewmodel_offset_z',
    defaultValue: 0,
    type: 'number',
    min: -2.0,
    max: 2.0,
    archive: true,
    description: 'Viewmodel depth offset (-2..2).',
  },
  {
    name: 'cl_righthand',
    defaultValue: 1,
    type: 'number',
    min: 0,
    max: 1,
    archive: true,
    description: 'Use right-handed (1) or left-handed (0) viewmodel.',
  },
  {
    name: 'cl_crosshairsize',
    defaultValue: 8,
    type: 'number',
    min: 1,
    max: 20,
    archive: true,
    description: 'Crosshair arm length.',
  },
  {
    name: 'cl_crosshairthickness',
    defaultValue: 2,
    type: 'number',
    min: 1,
    max: 6,
    archive: true,
    description: 'Crosshair stroke thickness.',
  },
  {
    name: 'cl_crosshairgap',
    defaultValue: 4,
    type: 'number',
    min: -5,
    max: 16,
    archive: true,
    description: 'Crosshair center gap.',
  },
  {
    name: 'cl_crosshairdot',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 1,
    archive: true,
    description: 'Draw center dot on crosshair (0/1).',
  },
  {
    name: 'cl_crosshair_recoil',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 1,
    archive: true,
    description: 'CS2 Follow Recoil crosshair mode (0/1).',
  },
  {
    name: 'cl_hud_radar_scale',
    defaultValue: 1.0,
    type: 'number',
    min: 0.6,
    max: 1.8,
    archive: true,
    description: 'Minimap radar zoom scale.',
  },
  {
    name: 'fps_max',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 500,
    archive: true,
    description: 'Frame rate cap (0=unlimited/vsync, 120, 240).',
  },
  {
    name: 'sv_infinite_ammo',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 2,
    requiresCheats: true,
    description: '0=normal, 1=infinite magazine & utility, 2=infinite reserve.',
  },
  {
    name: 'sv_showimpacts',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 1,
    requiresCheats: true,
    description: 'Show client red & server blue bullet impact boxes.',
  },
  {
    name: 'bot_stop',
    defaultValue: 0,
    type: 'number',
    min: 0,
    max: 1,
    requiresCheats: true,
    description: 'Freeze all bot movement and firing (0/1).',
  },
  {
    name: 'noclip_speed',
    defaultValue: 12,
    type: 'number',
    min: 1,
    max: 40,
    description: 'Flight speed in meters/sec while noclip is active.',
  },
  {
    name: 'mp_freezetime',
    defaultValue: 15,
    type: 'number',
    min: 0,
    max: 60,
    description: 'Round start freeze-time seconds.',
  },
  {
    name: 'mp_startmoney',
    defaultValue: 800,
    type: 'number',
    min: 0,
    max: 16000,
    description: 'Starting cash for round 1.',
  },
];

export function tokenizeConsoleLine(line: string): string[][] {
  const statements: string[][] = [];
  let current: string[] = [];
  let token = '';
  let inQuotes = false;

  const flushToken = () => {
    if (token.length > 0) {
      current.push(token);
      token = '';
    }
  };
  const flushStmt = () => {
    flushToken();
    if (current.length > 0) {
      statements.push(current);
      current = [];
    }
  };

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '/' && line[i + 1] === '/' && !inQuotes) {
      break; // Line comment
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === ';' || ch === '\n' || ch === '\r')) {
      flushStmt();
      continue;
    }
    if (!inQuotes && /\s/.test(ch)) {
      flushToken();
      continue;
    }
    token += ch;
  }
  flushStmt();
  return statements;
}

export class ConVarRegistry {
  private defs = new Map<string, ConVarDef>();
  private values = new Map<string, ConVarValue>();
  private commands = new Map<string, ConCommandDef>();
  private binds = new Map<string, string>();
  private aliases = new Map<string, string>();
  private onChangeListeners: Array<(name: string, val: ConVarValue) => void> = [];

  constructor() {
    for (const def of BUILTIN_CONVARS) {
      this.registerConVar(def);
    }
    this.registerBuiltinCommands();
  }

  public registerConVar(def: ConVarDef): void {
    const key = def.name.toLowerCase();
    this.defs.set(key, { ...def, name: key });
    if (!this.values.has(key)) {
      this.values.set(key, def.defaultValue);
    }
  }

  public registerCommand(def: ConCommandDef): void {
    const key = def.name.toLowerCase();
    this.commands.set(key, { ...def, name: key });
  }

  public onConVarChange(cb: (name: string, val: ConVarValue) => void): () => void {
    this.onChangeListeners.push(cb);
    return () => {
      const idx = this.onChangeListeners.indexOf(cb);
      if (idx >= 0) this.onChangeListeners.splice(idx, 1);
    };
  }

  public get(name: string): ConVarValue | undefined {
    return this.values.get(name.toLowerCase());
  }

  public getNumber(name: string, fallback = 0): number {
    const v = this.get(name);
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  public isCheatsEnabled(): boolean {
    return this.getNumber('sv_cheats', 0) >= 1;
  }

  public getBinds(): Record<string, string> {
    return Object.fromEntries(this.binds.entries());
  }

  public setBinds(binds: Readonly<Record<string, string>>): void {
    this.binds.clear();
    for (const [k, v] of Object.entries(binds)) {
      if (k && v) this.binds.set(k.toLowerCase(), v);
    }
  }

  public getBind(keyName: string): string | undefined {
    return this.binds.get(keyName.toLowerCase());
  }

  public getAliases(): Record<string, string> {
    return Object.fromEntries(this.aliases.entries());
  }

  public set(name: string, raw: ConVarValue, bypassCheatCheck = false): ConVarResult {
    const key = name.toLowerCase();
    const def = this.defs.get(key);
    if (!def) {
      return { ok: false, message: `Unknown command or ConVar: ${name}` };
    }
    if (def.requiresCheats && !bypassCheatCheck && !this.isCheatsEnabled()) {
      return {
        ok: false,
        message: `Can't change "${def.name}" without sv_cheats 1.`,
      };
    }

    let next: ConVarValue = raw;
    if (def.type === 'number') {
      const parsed = typeof raw === 'boolean' ? (raw ? 1 : 0) : Number(raw);
      if (!Number.isFinite(parsed)) {
        return { ok: false, message: `Invalid numeric value "${raw}" for ${def.name}` };
      }
      next = parsed;
      if (def.min !== undefined) next = Math.max(def.min, next);
      if (def.max !== undefined) next = Math.min(def.max, next);
    } else if (def.type === 'boolean') {
      const s = String(raw).toLowerCase();
      next = s === '1' || s === 'true' || s === 'yes' || s === 'on';
    } else {
      next = String(raw);
    }

    this.values.set(key, next);
    for (const listener of this.onChangeListeners) {
      listener(key, next);
    }
    return { ok: true, value: next, message: `"${def.name}" = "${next}"` };
  }

  public suggest(prefix: string, limit = 14): ConVarAutocompleteItem[] {
    const q = prefix.trim().toLowerCase();
    const out: ConVarAutocompleteItem[] = [];
    for (const [name, def] of this.defs) {
      if (!q || name.startsWith(q) || name.includes(q)) {
        out.push({
          name,
          kind: 'cvar',
          summary: def.description,
          currentValue: this.values.get(name),
        });
      }
    }
    for (const [name, cmd] of this.commands) {
      if (!q || name.startsWith(q) || name.includes(q)) {
        out.push({
          name,
          kind: 'cmd',
          summary: `${cmd.usage} — ${cmd.description}`,
        });
      }
    }
    for (const [name, target] of this.aliases) {
      if (!q || name.startsWith(q)) {
        out.push({
          name,
          kind: 'alias',
          summary: `alias -> "${target}"`,
        });
      }
    }
    out.sort((a, b) => {
      const aStarts = q ? (a.name.startsWith(q) ? 0 : 1) : 0;
      const bStarts = q ? (b.name.startsWith(q) ? 0 : 1) : 0;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.name.localeCompare(b.name);
    });
    return out.slice(0, limit);
  }

  public execute(
    rawInput: string,
    onAction?: (command: string, args: string[]) => string | void,
    depth = 0
  ): Array<{ level: 'info' | 'warn' | 'error'; text: string }> {
    if (depth > 8) {
      return [{ level: 'error', text: 'Recursion limit exceeded in alias/exec chain.' }];
    }
    const output: Array<{ level: 'info' | 'warn' | 'error'; text: string }> = [];
    const print = (text: string, level: 'info' | 'warn' | 'error' = 'info') => {
      output.push({ level, text });
    };

    const statements = tokenizeConsoleLine(rawInput);
    for (const tokens of statements) {
      const head = tokens[0]?.toLowerCase();
      if (!head) continue;
      const args = tokens.slice(1);

      const aliasTarget = this.aliases.get(head);
      if (aliasTarget) {
        output.push(...this.execute(aliasTarget, onAction, depth + 1));
        continue;
      }

      const cmd = this.commands.get(head);
      if (cmd) {
        if (cmd.requiresCheats && !this.isCheatsEnabled()) {
          print(`Can't use cheat command "${cmd.name}", unless server has sv_cheats set to 1.`, 'warn');
          continue;
        }
        const ctx: ConsoleCommandContext = {
          print,
          getConVar: (n) => this.get(n),
          setConVar: (n, v) => this.set(n, v),
          onAction,
        };
        const res = cmd.handler(args, ctx);
        if (typeof res === 'string' && res.length > 0) {
          print(res, 'info');
        } else if (Array.isArray(res)) {
          for (const l of res) print(l, 'info');
        }
        continue;
      }

      const def = this.defs.get(head);
      if (def) {
        if (args.length === 0) {
          print(`"${def.name}" = "${this.values.get(head)}" ( def. "${def.defaultValue}" ) — ${def.description}`);
        } else {
          const setRes = this.set(head, args[0]);
          print(setRes.message, setRes.ok ? 'info' : 'error');
        }
        continue;
      }

      print(`Unknown command "${tokens[0]}"`, 'error');
    }

    return output;
  }

  public executeScript(
    scriptText: string,
    onAction?: (command: string, args: string[]) => string | void
  ): Array<{ level: 'info' | 'warn' | 'error'; text: string }> {
    const out: Array<{ level: 'info' | 'warn' | 'error'; text: string }> = [];
    for (const rawLine of scriptText.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('//')) continue;
      out.push(...this.execute(trimmed, onAction));
    }
    return out;
  }

  public serializeAutoexec(): string {
    const lines: string[] = ['// GARAM CS2 autoexec.cfg'];
    for (const [name, def] of this.defs) {
      if (!def.archive) continue;
      const val = this.values.get(name);
      if (val !== undefined && val !== def.defaultValue) {
        lines.push(`${name} "${val}"`);
      }
    }
    for (const [key, cmd] of this.binds) {
      lines.push(`bind "${key}" "${cmd}"`);
    }
    for (const [alias, target] of this.aliases) {
      lines.push(`alias "${alias}" "${target}"`);
    }
    return lines.join('\n') + '\n';
  }

  private registerBuiltinCommands(): void {
    this.registerCommand({
      name: 'help',
      usage: 'help [cvar_or_cmd]',
      description: 'Show help for a ConVar/command or list core commands.',
      handler: (args, ctx) => {
        const target = args[0]?.toLowerCase();
        if (!target) {
          return 'Commands: help, find, cvarlist, differences, bind, unbind, alias, echo, clear, exec, sv_cheats, noclip, bot_place, sv_rethrow_last_grenade, mp_restartgame, cl_apply_crosshair_code';
        }
        const def = this.defs.get(target);
        if (def) {
          return `${def.name} = "${ctx.getConVar(target)}" (default "${def.defaultValue}") — ${def.description}`;
        }
        const cmd = this.commands.get(target);
        if (cmd) return `${cmd.usage} — ${cmd.description}`;
        return `No help found for "${target}".`;
      },
    });

    this.registerCommand({
      name: 'echo',
      usage: 'echo <text>',
      description: 'Echo text to console.',
      handler: (args) => args.join(' '),
    });

    this.registerCommand({
      name: 'clear',
      usage: 'clear',
      description: 'Clear the console output buffer.',
      handler: (_, ctx) => ctx.onAction?.('clear', []) ?? '',
    });

    this.registerCommand({
      name: 'find',
      usage: 'find <substring>',
      description: 'Find ConVars and commands containing substring.',
      handler: (args) => {
        const q = (args[0] ?? '').toLowerCase();
        if (!q) return 'Usage: find <substring>';
        const matches = this.suggest(q, 24);
        return matches.length > 0
          ? matches.map((m) => `${m.name}${m.currentValue !== undefined ? ` = ${m.currentValue}` : ''} : ${m.summary}`)
          : [`No ConVars or commands match "${q}".`];
      },
    });

    this.registerCommand({
      name: 'cvarlist',
      usage: 'cvarlist',
      description: 'List all registered ConVars with current values.',
      handler: () =>
        Array.from(this.defs.values()).map(
          (d) => `${d.name.padEnd(26)} = ${String(this.values.get(d.name)).padEnd(8)} // ${d.description}`
        ),
    });

    this.registerCommand({
      name: 'differences',
      usage: 'differences',
      description: 'List all ConVars modified from their defaults.',
      handler: () => {
        const changed: string[] = [];
        for (const [name, def] of this.defs) {
          const val = this.values.get(name);
          if (val !== def.defaultValue) {
            changed.push(`"${name}" = "${val}" ( def. "${def.defaultValue}" )`);
          }
        }
        return changed.length > 0 ? changed : ['All ConVars are at default values.'];
      },
    });

    this.registerCommand({
      name: 'bind',
      usage: 'bind <key> "<command>"',
      description: 'Bind a physical key (e.g. v, KeyV, mwheelup) to a console command.',
      handler: (args, ctx) => {
        if (args.length < 1) return 'Usage: bind <key> "<command>"';
        const key = args[0].toLowerCase();
        if (args.length === 1) {
          const cur = this.binds.get(key);
          return cur ? `"${key}" = "${cur}"` : `"${key}" is not bound.`;
        }
        const cmdText = args.slice(1).join(' ');
        this.binds.set(key, cmdText);
        ctx.onAction?.('bind_changed', [key, cmdText]);
        return `Bound "${key}" -> "${cmdText}"`;
      },
    });

    this.registerCommand({
      name: 'unbind',
      usage: 'unbind <key>',
      description: 'Remove console bind from a key.',
      handler: (args, ctx) => {
        const key = args[0]?.toLowerCase();
        if (!key) return 'Usage: unbind <key>';
        const existed = this.binds.delete(key);
        if (existed) ctx.onAction?.('bind_changed', [key, '']);
        return existed ? `Unbound "${key}".` : `"${key}" was not bound.`;
      },
    });

    this.registerCommand({
      name: 'alias',
      usage: 'alias <name> "<command>"',
      description: 'Create a command alias or multi-command macro.',
      handler: (args) => {
        if (args.length < 2) return 'Usage: alias <name> "<command>"';
        const name = args[0].toLowerCase();
        const body = args.slice(1).join(' ');
        this.aliases.set(name, body);
        return `Alias "${name}" = "${body}"`;
      },
    });

    this.registerCommand({
      name: 'noclip',
      usage: 'noclip',
      description: 'Toggle collision-free 3D flight (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (_, ctx) => ctx.onAction?.('noclip', []) ?? 'noclip toggled.',
    });

    this.registerCommand({
      name: 'bot_place',
      usage: 'bot_place',
      description: 'Teleport a bot directly onto your crosshair aim point (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (_, ctx) => ctx.onAction?.('bot_place', []) ?? 'bot_place executed.',
    });

    this.registerCommand({
      name: 'sv_rethrow_last_grenade',
      usage: 'sv_rethrow_last_grenade',
      description: 'Replay your exact last thrown grenade lineup (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (_, ctx) => ctx.onAction?.('sv_rethrow_last_grenade', []) ?? 'Rethrew last grenade.',
    });

    this.registerCommand({
      name: 'mp_restartgame',
      usage: 'mp_restartgame [seconds]',
      description: 'Restart the current match & reset round scores.',
      handler: (args, ctx) => ctx.onAction?.('mp_restartgame', args) ?? 'Restarting game...',
    });

    this.registerCommand({
      name: 'bot_kick',
      usage: 'bot_kick',
      description: 'Kill/clear active round bots.',
      handler: (args, ctx) => ctx.onAction?.('bot_kick', args) ?? 'Kicked bots.',
    });

    this.registerCommand({
      name: 'give',
      usage: 'give <weapon_id>',
      description: 'Grant weapon or utility immediately (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (args, ctx) => ctx.onAction?.('give', args) ?? `Given ${args[0] ?? 'item'}.`,
    });

    this.registerCommand({
      name: 'impulse',
      usage: 'impulse 101',
      description: 'Grant max cash ($16,000) & full utility (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (args, ctx) => ctx.onAction?.('impulse', args) ?? 'Impulse executed.',
    });

    this.registerCommand({
      name: 'exec',
      usage: 'exec [autoexec.cfg]',
      description: 'Execute saved autoexec.cfg script.',
      handler: (args, ctx) => ctx.onAction?.('exec', args) ?? 'Executed config.',
    });

    this.registerCommand({
      name: 'cl_apply_crosshair_code',
      usage: 'cl_apply_crosshair_code <CSGO-...>',
      description: 'Import and apply a CS2 crosshair share code directly.',
      handler: (args, ctx) => ctx.onAction?.('cl_apply_crosshair_code', args) ?? 'Applied crosshair code.',
    });

    this.registerCommand({
      name: 'callvote',
      usage: 'callvote <timeout|changelevel|kick|scramble|surrender> [target]',
      description: 'Start a Panorama F1/F2 match vote.',
      handler: (args, ctx) => ctx.onAction?.('callvote', args) ?? 'Called vote.',
    });

    this.registerCommand({
      name: 'broadcast_hud',
      usage: 'broadcast_hud',
      description: 'Toggle the Esports Broadcast Observer HUD overlay.',
      handler: (args, ctx) => ctx.onAction?.('broadcast_hud', args) ?? 'Toggled broadcast HUD.',
    });

    this.registerCommand({
      name: 'gsi_endpoint',
      usage: 'gsi_endpoint [http://localhost:port/gsi]',
      description: 'Configure Valve GSI JSON POST endpoint for OBS/tournaments.',
      handler: (args, ctx) => ctx.onAction?.('gsi_endpoint', args) ?? 'GSI endpoint updated.',
    });

    this.registerCommand({
      name: 'bot_mimic_record',
      usage: 'bot_mimic_record [start|stop]',
      description: 'Record local 128Hz player movement for a training mimic bot (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (args, ctx) => ctx.onAction?.('bot_mimic_record', args) ?? 'Toggled bot_mimic_record.',
    });

    this.registerCommand({
      name: 'bot_mimic_play',
      usage: 'bot_mimic_play [start|stop]',
      description: 'Replay recorded 128Hz player movement on a training bot (requires sv_cheats 1).',
      requiresCheats: true,
      handler: (args, ctx) => ctx.onAction?.('bot_mimic_play', args) ?? 'Toggled bot_mimic_play.',
    });

    this.registerCommand({
      name: 'cstv_replay',
      usage: 'cstv_replay',
      description: 'Open CSTV .cs2dem overhead replay scrubber & kill heatmap.',
      handler: (args, ctx) => ctx.onAction?.('cstv_replay', args) ?? 'Opened CSTV replay.',
    });

    this.registerCommand({
      name: 'nade_annotations',
      usage: 'nade_annotations <0|1>',
      description: 'Toggle 3D pro grenade lineup stand rings & sky reticles.',
      handler: (args, ctx) => ctx.onAction?.('nade_annotations', args) ?? 'Toggled nade annotations.',
    });
  }
}
