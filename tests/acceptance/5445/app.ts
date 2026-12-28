type Props = Record<string, unknown>;
type Fn = (...args: never[]) => unknown;
interface Element { type: unknown; props: Props; key: unknown }
interface Contract { name: string; input?: { parse(value: unknown): unknown }; event?: { parse(value: unknown): unknown }; output?: { parse(value: unknown): unknown } }
export interface Host { type: string; props: Props; children: Node[] }
type Node = Host | { text: string };

export const FRAGMENT = Symbol.for('5445.fragment');
const element = (type: unknown, props: Props | null, key?: unknown): Element => ({ type, props: props ?? {}, key: key ?? null });
const createElement = (type: unknown, props: Props | null, ...children: unknown[]): Element =>
  element(type, { ...(props ?? {}), ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) }, props?.key);
export const jsxRuntime = { jsx: element, jsxs: element, jsxDEV: element, Fragment: FRAGMENT };

interface Cell { slots: unknown[]; app: Mounted }
interface EffectSlot { deps: unknown[] | undefined; cleanup: (() => void) | undefined }
let hooks: { cell: Cell; at: number } | undefined;
let pending: (() => void)[] = [];

function slot<T>(make: () => T): T {
  if (!hooks) throw Error('a hook was called outside a component');
  const { cell } = hooks;
  const at = hooks.at++;
  if (cell.slots.length <= at) cell.slots.push(make());
  return cell.slots[at] as T;
}
const changed = (before: unknown[] | undefined, now: unknown[] | undefined): boolean =>
  !before || !now || before.length !== now.length || before.some((d, i) => !Object.is(d, now[i]));

function useReducer<S, A>(reducer: (state: S, action: A) => S, initial: unknown, init?: (arg: unknown) => S): [S, (action: A) => void] {
  const app = hooks!.cell.app;
  const state = slot(() => {
    const s: { value: S; dispatch: (action: A) => void } = { value: (init ? init(initial) : initial) as S, dispatch: () => undefined };
    s.dispatch = (action) => {
      const next = reducer(s.value, action);
      if (Object.is(next, s.value)) return;
      s.value = next;
      app.render();
    };
    return s;
  });
  return [state.value, state.dispatch];
}
function useState<S>(initial: S | (() => S)): [S, (next: S | ((before: S) => S)) => void] {
  return useReducer<S, S | ((before: S) => S)>(
    (s, a) => (typeof a === 'function' ? (a as (before: S) => S)(s) : a),
    initial,
    (i) => (typeof i === 'function' ? (i as () => S)() : (i as S)),
  );
}
function useMemo<T>(make: () => T, deps?: unknown[]): T {
  const memo = slot<{ deps: unknown[] | undefined; value: T | undefined; set: boolean }>(() => ({ deps: undefined, value: undefined, set: false }));
  if (!memo.set || changed(memo.deps, deps)) { memo.value = make(); memo.deps = deps; memo.set = true; }
  return memo.value as T;
}
const useCallback = <T>(fn: T, deps?: unknown[]): T => useMemo(() => fn, deps);
const useRef = <T>(value: T): { current: T } => slot(() => ({ current: value }));
function useEffect(fn: () => unknown, deps?: unknown[]): void {
  const effect = slot<EffectSlot & { set: boolean }>(() => ({ deps: undefined, cleanup: undefined, set: false }));
  if (effect.set && !changed(effect.deps, deps)) return;
  effect.set = true;
  effect.deps = deps;
  pending.push(() => {
    effect.cleanup?.();
    const cleanup = fn();
    effect.cleanup = typeof cleanup === 'function' ? (cleanup as () => void) : undefined;
  });
}
const useId = (): string => slot(() => `id-${Math.random().toString(36).slice(2)}`);

export const react = {
  createElement, Fragment: FRAGMENT, useState, useReducer, useMemo, useCallback, useRef, useEffect, useLayoutEffect: useEffect, useId,
  memo: <T>(component: T): T => component,
};
export const reactModule = { ...react, default: react };

class Mounted {
  tree: Node[] = [];
  private cells = new Map<string, Cell>();
  private dirty = false;
  private rendering = false;
  constructor(private readonly component: () => unknown) {}

  render(): void {
    if (this.rendering) { this.dirty = true; return; }
    this.rendering = true;
    try {
      for (let round = 0; round === 0 || this.dirty; round++) {
        if (round > 100) throw Error('the view never settled: it rendered 100 times in a row');
        this.dirty = false;
        pending = [];
        const seen = new Set<string>();
        this.tree = this.node(element(this.component, {}), 'root', seen);
        for (const [path, cell] of this.cells) if (!seen.has(path)) { this.cells.delete(path); this.unmount(cell); }
        const effects = pending;
        pending = [];
        for (const run of effects) run();
      }
    } finally {
      this.rendering = false;
    }
  }

  unmountAll(): void {
    for (const cell of this.cells.values()) this.unmount(cell);
    this.cells.clear();
  }

  private unmount(cell: Cell): void {
    for (const s of cell.slots) if (s && typeof s === 'object' && 'cleanup' in s) (s as EffectSlot).cleanup?.();
  }

  private node(n: unknown, path: string, seen: Set<string>): Node[] {
    if (n === null || n === undefined || typeof n === 'boolean') return [];
    if (typeof n === 'string' || typeof n === 'number') return [{ text: String(n) }];
    if (Array.isArray(n)) return n.flatMap((c, i) => this.node(c, `${path}.${(c as Element | null)?.key ?? i}`, seen));
    const e = n as Element;
    if (e.type === FRAGMENT) return this.node(e.props.children, `${path}~`, seen);
    if (typeof e.type === 'function') {
      const at = `${path}:${(e.type as Fn).name}`;
      seen.add(at);
      let cell = this.cells.get(at);
      if (!cell) this.cells.set(at, (cell = { slots: [], app: this }));
      const outer = hooks;
      hooks = { cell, at: 0 };
      let out: unknown;
      try { out = (e.type as (props: Props) => unknown)(e.props); } finally { hooks = outer; }
      return this.node(out, `${at}>`, seen);
    }
    const { children, ...props } = e.props;
    return [{ type: String(e.type), props, children: this.node(children, `${path}/${String(e.type)}`, seen) }];
  }
}

export const ui = new Proxy({}, {
  get: (_target, key) => (typeof key === 'string' && key !== 'then' ? key : undefined),
  has: (_target, key) => typeof key === 'string' && key !== 'then',
});

export interface Call { name: string; input: { thread_key: string; option: string; revision: number }; settle(reply: unknown): Promise<void> }

const boundary = {
  listeners: new Map<string, (event: unknown) => void>(),
  calls: [] as Call[],
};
export const paseoClient = {
  useSubscription(contract: Contract, _input: unknown, onEvent: (event: unknown) => void): void {
    boundary.listeners.set(contract.name, (event) => onEvent(contract.event ? contract.event.parse(event) : event));
  },
  useRpc(contract: Contract): (input: unknown) => Promise<unknown> {
    return (input) => new Promise((resolve) => {
      boundary.calls.push({
        name: contract.name,
        input: (contract.input ? contract.input.parse(input) : input) as Call['input'],
        settle: async (reply) => { resolve(contract.output ? contract.output.parse(reply) : reply); await settled(); },
      });
    });
  },
};

export async function settled(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise<void>((done) => setImmediate(done));
}

export interface Action { label: string; press: () => void }
export interface Screen { texts: string[]; actions: Action[]; hosts: string[] }

function read(nodes: Node[], into: Screen): Screen {
  for (const n of nodes) {
    if ('text' in n) { into.texts.push(n.text); continue; }
    into.hosts.push(n.type);
    const words = ['title', 'label', 'hint', 'description', 'text', 'message']
      .map((k) => n.props[k]).filter((v): v is string | number => typeof v === 'string' || typeof v === 'number').map(String);
    into.texts.push(...words);
    const press = ['onPress', 'onClick', 'onSelect'].map((k) => n.props[k]).find((v) => typeof v === 'function') as (() => void) | undefined;
    if (press && n.props.disabled !== true) {
      const inner = read(n.children, { texts: [], actions: [], hosts: [] });
      into.actions.push({ label: [...words, ...inner.texts].join(' '), press });
    }
    read(n.children, into);
  }
  return into;
}

export interface Item { thread_key: string; summary: string; link: string; answerable: string; options: { id: string; label: string }[]; revision: number; refused: string | null }

export interface Sidebar {
  screen(): Screen;
  shown(): string;
  deliver(items: Item[]): Promise<void>;
  choose(label: string): Promise<Call>;
  close(): void;
}

let opened: Mounted | undefined;

export async function openSidebar(client: string): Promise<Sidebar> {
  opened?.unmountAll();
  boundary.listeners.clear();
  boundary.calls.length = 0;
  const plugin = (await import(client)) as { default: (host: { addSidebarView(view: { id: string; Component: () => unknown }): () => void }) => () => void };
  let component: (() => unknown) | undefined;
  plugin.default({ addSidebarView: (view) => { if (view.id === 'needs-you') component = view.Component; return () => undefined; } });
  if (!component) throw Error('the published client added no needs-you sidebar view');
  const app = new Mounted(component);
  opened = app;
  app.render();
  await settled();
  const screen = (): Screen => read(app.tree, { texts: [], actions: [], hosts: [] });
  return {
    screen,
    shown: () => { const s = screen(); return `texts ${JSON.stringify(s.texts)}; actions ${JSON.stringify(s.actions.map((a) => a.label))}`; },
    async deliver(items) {
      const listen = boundary.listeners.get('needs_you.items');
      if (!listen) throw Error('the view never subscribed to needs_you.items');
      listen({ items });
      await settled();
    },
    async choose(label) {
      const action = screen().actions.find((a) => a.label.includes(label));
      if (!action) throw Error(`no action offers ${label}: ${screen().actions.map((a) => a.label).join(' | ')}`);
      const before = boundary.calls.length;
      action.press();
      await settled();
      const call = boundary.calls[before];
      if (!call || call.name !== 'needs_you.answer') throw Error(`choosing ${label} made no needs_you.answer call`);
      return call;
    },
    close: () => app.unmountAll(),
  };
}
