import { FileWatch } from './file-watch.js';
import type { Obj } from './hub-shared.js';

export interface PushSources {
  agents: () => Obj;
  watched: () => { read: string[]; run: string[] };
  cells: (session: string, appearance: string | undefined) => Promise<Obj>;
  played: (listener: (call: Obj) => void) => void;
  feed: (session: string) => number;
  push: (sub: string, json: string) => void;
}

const READS = new Set(['cells', 'cell', 'updates', 'tab', 'revisions', 'find', 'module', 'messages', 'stream_read']);
const ROWS = ['text', 'runs', 'glyphs'];
const FEED_TICK_MS = 250;
const FEED_READS = 240;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const listOf = (grid: Obj, key: string): unknown[] => (Array.isArray(grid[key]) ? grid[key] : []);

export function changedKeys(before: Obj, after: Obj, skip: readonly string[] = []): Obj {
  const changed: Obj = {};
  for (const [key, value] of Object.entries(after)) if (!skip.includes(key) && !same(before[key], value)) changed[key] = value;
  for (const key of Object.keys(before)) if (!skip.includes(key) && !(key in after)) changed[key] = null;
  return changed;
}

export function changedCells(before: Obj, after: Obj): Obj | undefined {
  const reshaped = ROWS.some((key) => listOf(before, key).length !== listOf(after, key).length);
  const changed = changedKeys(before, after, reshaped ? ['rows'] : ['rows', ...ROWS]);
  const rows = reshaped ? [] : listOf(after, 'text').flatMap((_, y) => (ROWS.every((key) => same(listOf(before, key)[y], listOf(after, key)[y])) ? [] : [{ y, ...Object.fromEntries(ROWS.map((key) => [key, listOf(after, key)[y]])) }]));
  if (!rows.length && !Object.keys(changed).length) return undefined;
  return { revision: after.revision, cursor: after.cursor, ...changed, rows };
}

export class Pushes {
  private readonly agents = new Map<string, Obj>();
  private readonly terminals = new Map<string, { session: string; appearance: string | undefined; grid: Obj }>();
  private readonly feedReads = new Map<string, number>();
  private readonly waiting = new Map<string, object>();
  private readonly files = new FileWatch(() => {
    this.watchAgents();
    setImmediate(() => this.agentsMoved()).unref();
  });
  private listening = false;
  private moving: Promise<void> | undefined;
  private again = false;

  constructor(private readonly o: PushSources) {}

  subscribeAgents(sub: string): Obj {
    this.replaces(sub, 'agents.subscribe');
    const model = this.o.agents();
    this.agents.set(sub, model);
    this.watchAgents();
    return { subscribed: true, agents: model };
  }

  async subscribeTerminal(sub: string, session: string | null, appearance?: string): Promise<Obj> {
    if (!this.listening) {
      this.listening = true;
      this.o.played((call) => { if (!READS.has(String(call.call))) this.terminalsMoved(); });
    }
    this.replaces(sub, 'terminal.subscribe');
    if (session === null) return { subscribed: false };
    this.terminals.delete(sub);
    const turn = {};
    this.waiting.set(sub, turn);
    const grid = await this.o.cells(session, appearance);
    if (this.waiting.get(sub) !== turn) return { subscribed: true, cells: grid };
    this.waiting.delete(sub);
    this.terminals.set(sub, { session, appearance, grid });
    if (this.o.feed(session) > Number(grid.revision)) this.feedLater();
    return { subscribed: true, cells: grid };
  }

  unsubscribe(sub: string): void {
    this.agents.delete(sub);
    this.terminals.delete(sub);
    this.waiting.delete(sub);
    if (!this.agents.size) this.files.close();
  }

  private replaces(sub: string, method: string): void {
    const at = sub.indexOf(`:${method}:`);
    if (at < 0) return;
    const caller = sub.slice(0, at + method.length + 2);
    for (const held of [...this.agents.keys(), ...this.terminals.keys(), ...this.waiting.keys()]) if (held !== sub && held.startsWith(caller)) this.unsubscribe(held);
  }

  private watchAgents(): void {
    if (!this.agents.size) return;
    const { read, run } = this.o.watched();
    this.files.set(read, run);
  }

  agentsMoved(): void {
    if (!this.agents.size) return;
    const now = this.o.agents();
    for (const [sub, was] of this.agents) {
      this.agents.set(sub, now);
      const changed = changedKeys(was, now);
      if (Object.keys(changed).length) this.o.push(sub, JSON.stringify({ agents: changed }));
    }
  }

  private terminalsMoved(): void {
    if (!this.terminals.size) return;
    if (this.moving) {
      this.again = true;
      return;
    }
    this.moving = this.readTerminals().finally(() => {
      this.moving = undefined;
      if (this.again) {
        this.again = false;
        this.terminalsMoved();
      }
    });
  }

  private async readTerminals(): Promise<void> {
    let feeding = false;
    for (const [sub, held] of [...this.terminals]) {
      const grid = await this.o.cells(held.session, held.appearance).catch(() => undefined);
      if (!grid || this.terminals.get(sub) !== held) continue;
      const cells = changedCells(held.grid, grid);
      held.grid = grid;
      if (cells) this.o.push(sub, JSON.stringify({ cells }));
      const reads = this.feedReads.get(held.session) ?? 0;
      const fed = Number(grid.revision) >= this.o.feed(held.session) && !cells;
      if (fed || reads >= FEED_READS) this.feedReads.delete(held.session);
      else {
        this.feedReads.set(held.session, reads + 1);
        feeding = true;
      }
    }
    if (feeding) this.feedLater();
  }

  private feedLater(): void {
    setTimeout(() => this.terminalsMoved(), FEED_TICK_MS).unref();
  }
}
