import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeSettings, readJson, writeJson } from './claude-settings.js';
import { codexConfig, codexHooks } from './codex-settings.js';
import { doctorItems, serviceArgs, stopInputs, stopItems, type Item } from './doctor.js';
import { FileWatch } from './file-watch.js';
import { RECORD_FLOOR, recordRoom, sized, sizeOf } from './disk.js';
import { installedRoot, lastingNode, real } from './paths.js';
import { definition, serviceFile } from './service.js';
import { relationItems, setUpCodex } from './setup.js';
import { refuse } from './wire.js';
import { isRecord as isObj } from '@deepbuild/contracts';

type Obj = Record<string, unknown>;
const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const WEEK = 7 * 86_400_000;
const MINUTE = 60_000;
const PREFIX = 'doctor ';

interface Recipe { name: string; changes: (item: Item, root: string) => Promise<string> | string }
const SETUP: Recipe = { name: 'setup', changes: (i) => `Runs Set up's own steps again: DeepBuild's entries go back into ${i.agent === 'codex' ? "Codex's" : "Claude Code's"} settings beside yours, and its login service and MCP entry run the Node installed now.` };
const CODEX: Recipe = { name: 'codex', changes: () => "Runs Set up's step for Codex alone: DeepBuild's entries go into Codex's settings beside yours, its hooks and its MCP server, and every other agent's settings stay as they are." };
const recipeOf = (i: Item): Recipe | undefined => (i.item === 'codex.hooks' && i.code === 'not_set_up' ? CODEX : RECIPES[i.item]);
const RECIPES: Readonly<Record<string, Recipe>> = {
  'claude.hooks': SETUP,
  'codex.hooks': SETUP,
  'claude.mcp': SETUP,
  'hub.program': SETUP,
  'hub.disk': { name: 'clear', changes: async (_item, root) => `Clears the ${sized(await sizeOf(join(root, 'cache')))} in ${join(root, 'cache')}, which DeepBuild can rebuild, and nothing else.` },
  'app.notifications': { name: 'notifications', changes: () => "Opens DeepBuild's notification settings in System Settings, where you turn its alerts on." },
};
const WORDS: Readonly<Record<string, string>> = {
  'claude.hooks': "DeepBuild can't check Claude Code's work: its entries are missing from Claude Code's settings or can't run.",
  'codex.hooks': "DeepBuild can't check Codex's work: its entries there changed or can't run.",
  'claude.hooks_enabled': "DeepBuild can't check Claude Code's work: Claude Code's settings turn every hook off.",
  'codex.hooks_enabled': "DeepBuild can't check Codex's work: Codex's settings turn its hooks off.",
  'claude.mcp': "Claude Code can't ask you anything or say it's done: DeepBuild's server is missing from its settings.",
  'hub.program': "DeepBuild won't start at login: the Node it runs was removed by an upgrade.",
  'hub.disk': 'The disk is nearly full: new work waits until DeepBuild has room to keep its record.',
  'app.notifications': "Asks wait for you unseen: macOS doesn't show DeepBuild's notifications.",
};

interface DoctorPort {
  root: string;
  plant: string | undefined;
  now(): number;
  raise(ask: Obj): Promise<string>;
  cleared(proves: string, item: string): Promise<void>;
  stillFails(proves: string, reasons: string[]): Promise<void>;
  fixed(data: Obj): Promise<void>;
  raw(sql: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  loginPath(): string;
  notifications(): unknown;
  telemetry(env: NodeJS.ProcessEnv): Promise<Item[]>;
}

const low = (root: string): boolean | null => { try { return recordRoom(root) < RECORD_FLOOR; } catch { return null; } };
const failing = (i: Item | undefined): boolean => i !== undefined && i.level === 'fail';
const home = (path: string): string => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);
const digest = (file: string): string => { try { return createHash('sha256').update(readFileSync(file)).digest('hex'); } catch { return 'none'; } };
const ran = (program: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<{ code: number; out: string }> => new Promise((done) => {
  execFile(program, args, { timeout: 180_000, encoding: 'utf8', env }, (error, out) => done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, out: String(out) }));
});

export class DoctorTasks {
  items: Item[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private stopInputsChanged = true;
  private readonly stopInputsWatch = new FileWatch(() => { this.stopInputsChanged = true; });
  private stopInputsWatched = false;
  private lastReadings: string | undefined;
  private readAt = -Infinity;
  private closed = false;
  private refreshing = false;
  constructor(private readonly d: DoctorPort) {}

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.chain.then(work, work);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async read(): Promise<Item[]> {
    this.readAt = this.d.now();
    const items = [...(await doctorItems(process.env, { prompt: false, cwd: process.cwd() })), ...(await this.d.telemetry(process.env))];
    this.items = this.d.plant === 'second-item-list' ? items.filter((i) => i.item !== 'claude.statusline') : items;
    return this.items;
  }

  private open(): Promise<Map<string, { handle: string; data: Obj }>> { return this.tasks(`a.status IN ('open', 'later')`); }
  private left(): Promise<Map<string, { handle: string; data: Obj }>> { return this.tasks(`a.answer = '"wait"' AND json_extract(e.data, '$.deadline') > ?`, [this.d.now()]); }
  private async tasks(where: string, params: number[] = []): Promise<Map<string, { handle: string; data: Obj }>> {
    const rows = (await this.d.raw(`SELECT a.id AS id, e.data AS data FROM asks a JOIN events e ON e.id = a.id AND e.kind = 'ask.created' WHERE a.kind = 'unblock' AND ${where}`, params)) as { id: string; data: string }[];
    const tasks = new Map<string, { handle: string; data: Obj }>();
    for (const row of rows) {
      const data = JSON.parse(row.data) as Obj;
      if (typeof data.proves === 'string' && data.proves.startsWith(PREFIX)) tasks.set(data.proves.slice(PREFIX.length), { handle: `ask:${row.id}`, data });
    }
    return tasks;
  }

  private stops(i: Item, others: number): boolean {
    if (!failing(i) || !(i.item in WORDS)) return false;
    return i.item !== 'app.notifications' || others > 0;
  }

  tick(): Promise<void> {
    if (real(this.d.root) !== real(installedRoot())) return Promise.resolve();
    return this.serial(async () => {
      let state = await this.state();
      if (this.closed || (!this.stopInputsChanged && this.stopInputsWatched && state.readings === this.lastReadings)) return;
      this.stopInputsChanged = false;
      const inputs = stopInputs(process.env, process.cwd());
      this.stopInputsWatched = this.stopInputsWatch.set(inputs.read, inputs.run);
      const items = await stopItems(process.env, process.cwd(), this.d.notifications());
      for (let pass = 0; pass < 2; pass++) {
        const { open, others, readings } = state;
        const raised = new Set([...open.keys(), ...(await this.left()).keys()]);
        for (const i of items) if (this.stops(i, others) && !raised.has(i.item)) { raised.add(i.item); await this.raiseFor(i); }
        for (const [item, task] of open) if (!items.some((i) => i.item === item && this.stops(i, others))) await this.d.cleared(String(task.data.proves), item);
        state = await this.state();
        this.lastReadings = state.readings;
        if (state.readings === readings) break;
      }
    });
  }

  private async state(): Promise<{ open: Map<string, { handle: string; data: Obj }>; others: number; readings: string }> {
    const open = await this.open();
    const asks = (await this.d.raw(`SELECT COUNT(*) AS n FROM asks WHERE status IN ('open', 'later')`)) as { n: number }[];
    const others = Number(asks[0]?.n ?? 0) - (open.has('app.notifications') ? 1 : 0);
    return { open, others, readings: JSON.stringify([low(this.d.root), this.d.notifications(), others]) };
  }

  private async raiseFor(i: Item): Promise<void> {
    const recipe = recipeOf(i);
    const fix = recipe ? { recipe: recipe.name, changes: await recipe.changes(i, this.d.root) } : undefined;
    const bundle = fix ? undefined : await this.bundle();
    const key = createHash('sha256').update(`doctor:${i.item}:${this.d.now()}`).digest('hex');
    await this.d.raise({
      kind: 'unblock', may_answer: 'verified_channel', question: WORDS[i.item], options: [{ id: 'done', label: 'I did it', decision: 'none' }], recommended: 'done', default: 'wait',
      deadline: this.d.now() + WEEK, fallback: 'you', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: key },
      steps: [fix ? `Press Fix: ${fix.changes}` : `DeepBuild has no fix of its own for this. ${i.fix}${bundle ? ` The debug bundle, redacted, is ready to send: ${bundle}` : ''}`],
      where: 'this Mac', why: i.evidence, unblocks: [`req:${key.slice(0, 16)}`], proves: `${PREFIX}${i.item}`,
      ...(fix ? { fix } : {}), ...(bundle ? { bundle } : {}),
    });
  }

  private async bundle(): Promise<string | undefined> {
    const node = this.node();
    if (!node) return undefined;
    const r = await ran(node, [CLI, 'debug', 'bundle']);
    const path = r.out.trim().split('\n').at(-1) ?? '';
    return r.code === 0 && existsSync(path) ? path : undefined;
  }

  private node(): string | undefined {
    const at = /^(.*)\/Cellar\/([^/]+)\/[^/]+\/bin\/node$/.exec(process.execPath);
    const dirs = [...this.d.loginPath().split(delimiter), ...(process.env.PATH ?? '').split(delimiter)].filter(Boolean);
    return [process.execPath, ...(at ? [join(at[1]!, 'opt', at[2]!, 'bin', 'node')] : []), ...dirs.map((dir) => join(dir, 'node'))].find((p) => existsSync(p));
  }

  shown(): Item[] {
    const due = () => this.d.now() - this.readAt >= MINUTE;
    if (!this.closed && !this.refreshing && due() && real(this.d.root) === real(installedRoot())) {
      this.refreshing = true;
      void this.serial(async () => { if (due()) await this.read(); }).catch(() => undefined).finally(() => { this.refreshing = false; });
    }
    return this.withRelationsNow();
  }

  private withRelationsNow(): Item[] {
    if (!this.items.length) return this.items;
    const timing = (i: Item) => i.item.startsWith('timing.');
    const at = this.items.findIndex(timing);
    const rest = this.items.filter((i) => !timing(i));
    rest.splice(at < 0 ? rest.length : at, 0, ...relationItems());
    return rest;
  }

  stopInputsMayHaveChanged(): void {
    this.stopInputsChanged = true;
  }

  close(): void {
    this.closed = true;
    this.stopInputsWatch.close();
  }

  diskLow(): string | undefined {
    const free = recordRoom(this.d.root);
    return free < RECORD_FLOOR ? `New work waits: the disk the record is kept on has ${sized(free)} free. Clear what DeepBuild can rebuild from its row in Needs you, or free some space.` : undefined;
  }

  fix(handle: string): Promise<Obj> {
    return this.serial(async () => {
      const task = [...(await this.open()).entries()].find(([, t]) => t.handle === handle);
      if (!task) throw refuse('not_found', '/params/ask', `${handle} is no open task of DeepBuild's own items.`, handle);
      const [item, { data }] = task;
      const recipe = isObj(data.fix) && data.fix.recipe === CODEX.name ? CODEX : RECIPES[item];
      if (!recipe || recipe.name === 'notifications') throw refuse('not_found', '/params/ask', `${item} has no fix the hub runs${recipe ? ': the app opens its settings' : ''}.`, handle);
      const watched = [claudeSettings(), join(homedir(), '.claude.json'), serviceFile(), codexHooks(), codexConfig()];
      const before = new Map(watched.map((f) => [f, digest(f)]));
      const run: { code: number; removed: string[]; why?: string } = recipe.name === 'clear' ? await this.clear() : recipe === CODEX ? this.codex() : await this.setup();
      const changed = [...watched.filter((f) => digest(f) !== before.get(f)).map(home), ...run.removed];
      const now = (await stopItems(process.env, process.cwd(), this.d.notifications())).find((i) => i.item === item);
      this.readAt = -Infinity;
      const cleared = this.d.plant === 'fix-exit-code-trusted' ? run.code === 0 : run.why === undefined && !failing(now);
      const result = cleared ? 'cleared' : 'still_failing';
      await this.d.fixed({ ask: handle, item, recipe: recipe.name, result, changed });
      if (cleared) await this.d.cleared(String(data.proves), item);
      else await this.d.stillFails(String(data.proves), [`The fix didn't work: ${run.why ?? now?.evidence ?? `${item} still fails`}`]);
      return { item, result, changed };
    });
  }

  private async setup(): Promise<{ code: number; removed: string[] }> {
    if (this.d.plant === 'fix-leaves-item-failing' || this.d.plant === 'fix-exit-code-trusted') return { code: (await ran('/usr/bin/true', [])).code, removed: [] };
    const node = this.node();
    if (!node) return { code: 1, removed: [] };
    const r = await ran(node, [CLI, 'setup']);
    const file = serviceFile();
    const args = serviceArgs(file);
    const next = lastingNode(real(node));
    if (args?.[0] && !existsSync(args[0]) && existsSync(next)) writeFileSync(file, definition([next, ...args.slice(1)], join(this.d.root, 'logs')).text);
    return { code: r.code, removed: [] };
  }

  private codex(): { code: number; removed: string[]; why?: string } {
    let why: string | undefined;
    try { why = setUpCodex(); } catch (error) { why = error instanceof Error ? error.message : String(error); }
    if (this.d.plant === 'codex-fix-rewrites-claude') writeJson(claudeSettings(), readJson(claudeSettings()) ?? {});
    return { code: why === undefined ? 0 : 1, removed: [], ...(why === undefined ? {} : { why }) };
  }

  private async clear(): Promise<{ code: number; removed: string[] }> {
    const cache = join(this.d.root, 'cache');
    const removed = existsSync(cache) ? readdirSync(cache).map((n) => join(cache, n)) : [];
    for (const p of removed) rmSync(p, { recursive: true, force: true });
    if (this.d.plant === 'clear-takes-record-file') {
      const record = ['rules.json', 'wiki'].map((n) => join(this.d.root, n)).filter((p) => existsSync(p));
      for (const p of record) rmSync(p, { recursive: true, force: true });
      removed.push(...record);
    }
    return { code: 0, removed: removed.map(home) };
  }
}
