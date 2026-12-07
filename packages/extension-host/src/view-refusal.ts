import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPlain } from './host-shared.js';
import type { Ext } from './host-types.js';
import type { Keymap } from './lifecycle.js';

const BOUND = /^reading:([a-z][a-z0-9_.-]*)(?:#(.+))?$/;
const NETWORK = /\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|\bnew\s+(XMLHttpRequest|WebSocket|EventSource)\b/;

export function viewRefusal(ext: Ext, args: unknown[], keymap: Keymap): string | null {
  const [name, panel, area, view] = args;
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_.-]*$/.test(name)) return `${String(name)} isn't a view name`;
  if (typeof area !== 'string' || !['sidebar', 'home', 'tab', 'line'].includes(area)) return `${name}'s area is the sidebar, home, tab or line, not ${String(area)}`;
  const dir = typeof panel === 'string' ? join(ext.folder, panel) : '';
  if (!dir.startsWith(`${ext.folder}/`) || !existsSync(join(dir, 'main.js'))) return `${name}'s panel ${String(panel)} is no folder of ${ext.entry.id} with a main.js`;
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(m?js|ts)$/.test(f)).sort()) {
    const lines = readFileSync(join(dir, file), 'utf8').split('\n');
    const at = lines.findIndex((line) => NETWORK.test(line));
    if (at >= 0) return `${name}'s panel calls the network itself, at ${panel}/${file}:${at + 1}: ${lines[at]!.trim().slice(0, 200)}; a panel shows what its sources read, which the hub fetches`;
  }
  const v = (isPlain(view) ? view : {}) as { pages?: unknown; commands?: unknown; binds?: unknown };
  if (v.binds !== undefined && !Array.isArray(v.binds)) return `${name}'s binds is a list of reading handles`;
  const own = (ext.manifest.sources ?? []).map((x) => x.name);
  for (const b of (v.binds as unknown[] | undefined) ?? []) {
    const m = typeof b === 'string' ? BOUND.exec(b) : null;
    if (!m || !own.includes(m[1]!)) return `${name} binds ${JSON.stringify(b)}, which isn't reading:<source> or reading:<source>#<series> of a source ${ext.entry.id}'s manifest declares`;
  }
  const pages = Array.isArray(v.pages) ? v.pages : [];
  const commands = Array.isArray(v.commands) ? v.commands : [];
  for (const page of pages) {
    if (!isPlain(page) || typeof page.name !== 'string' || !page.name || typeof page.param !== 'string' || !/^[a-z][a-z0-9_]*$/.test(page.param)) return `${name}'s page ${JSON.stringify(page)} isn't { name, param, values }`;
  }
  for (const command of commands) {
    if (!isPlain(command) || typeof command.name !== 'string' || !command.name) return `${name}'s command ${JSON.stringify(command)} isn't { name, action }`;
    if (!(ext.manifest.actions ?? []).includes(command.action as string)) return `${name}'s command ${command.name} runs ${String(command.action)}, which isn't an action ${ext.entry.id}'s manifest declares`;
  }
  return keymap.keysRefusal(ext, name, (view as { keys?: unknown } | undefined)?.keys);
}
