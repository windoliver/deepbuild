import { readFileSync } from 'node:fs';
import { askAt, driveBinary, OPEN_ASK, Replica, sessionAt, SESSIONS } from '../1460/helpers.ts';

export { askAt, OPEN_ASK, sessionAt, SESSIONS };
export const TAG = '#5873.9c63f7e4';
export const MIN = 60_000;

type Obj = Record<string, unknown>;

export const PLAY_CONTEXT = 'play';
export const KEYS_ITEM = 'dd5873-keys-field';
export const LOOK_ITEM = 'dd5873-look-field';

function piece(title: string, item: string, control: Obj): Obj {
  return {
    format: 1,
    profile: 'figure',
    title,
    description: `${title}, a field that an actions control reads keys over.`,
    size: [640, 360],
    seed: 7,
    camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] },
    requires: { modules: { input: '^1', marks2d: '^1' } },
    controls: { pad: { kind: 'actions', class: 'document', label: 'Pad', role: 'application', ...control } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
      [item]: { id: item, kind: 'rect@1', name: `${title} field`, order: 'a1', params: { box: [0, 0, 640, 360], paint: { fill: { role: 'muted' } } } },
    },
  };
}

export const KEYS_PIECE = piece('Jump pad', KEYS_ITEM, {
  actions: { jump: { keys: ['Space'] } },
  contexts: { [PLAY_CONTEXT]: ['jump'] },
});

export const LOOK_PIECE = piece('Look pad', LOOK_ITEM, {
  actions: { jump: { keys: ['Space'] } },
  contexts: { [PLAY_CONTEXT]: ['jump'] },
  look: { buttons: ['primary'] },
});

export interface Row extends Obj { serial?: unknown; kind?: unknown; target?: unknown; delivered_to?: unknown; control?: unknown; action?: unknown; context?: unknown; entry?: unknown; dropped?: unknown; why?: unknown }
export interface Reason { name: string; fields: Obj }

export const isNone = (v: unknown): boolean => v === null || v === 'none';

export function reasonOf(why: unknown): Reason {
  if (typeof why === 'string') return { name: why, fields: {} };
  if (why && typeof why === 'object' && !Array.isArray(why)) {
    const o = why as Obj;
    for (const key of ['reason', 'code', 'kind', 'name']) if (typeof o[key] === 'string') return { name: o[key] as string, fields: o };
    const keys = Object.keys(o);
    if (keys.length === 1) {
      const inner = o[keys[0]!];
      return { name: keys[0]!, fields: inner && typeof inner === 'object' ? (inner as Obj) : {} };
    }
  }
  return { name: JSON.stringify(why ?? null), fields: {} };
}

export function inputRowsIn(value: unknown, into: Row[] = []): Row[] {
  if (Array.isArray(value)) for (const v of value) inputRowsIn(v, into);
  else if (value && typeof value === 'object') {
    const o = value as Obj;
    if ('delivered_to' in o && 'dropped' in o && 'why' in o) into.push(o as Row);
    else for (const v of Object.values(o)) inputRowsIn(v, into);
  }
  return into;
}

export const described = (rows: readonly Row[]): string => rows.length ? JSON.stringify(rows).slice(0, 1500) : 'no input rows';

export class Router {
  private constructor(readonly replica: Replica) {}

  static async launch(): Promise<Router> {
    if (process.platform !== 'darwin') throw Error('INCONCLUSIVE: the replica drives keys and pointers on macOS only; this test is read on the reference Mac');
    return new Router(await Replica.on(await driveBinary()));
  }

  async show(session: string, document: Obj): Promise<void> {
    const r = await this.replica.must(`show of "${String(document.title)}" as session ${session}'s deep_show`, { call: 'show', show: { session, document } });
    if (typeof r.doc !== 'string' || typeof r.hash !== 'string') throw Error(`show of "${String(document.title)}" answers no {doc, rev, hash}: ${JSON.stringify(r).slice(0, 400)}`);
  }

  async openSessionShowing(session: string, item: string): Promise<void> {
    await this.replica.open(sessionAt(session));
    const seen = await this.replica.drive.call({ call: 'wait_for', locator: { item }, wait_for: { state: 'visible' }, timeout: 10_000 });
    if (seen.ok !== true) {
      const window = await this.replica.drive.call({ call: 'see', see: { scope: 'window', include: ['items'] } });
      throw Error(`after open ${sessionAt(session)}, wait_for {item: "${item}"} visible answered ${JSON.stringify(seen.error ?? seen).slice(0, 400)}; the window's items are ${JSON.stringify(window.snapshot?.items ?? null).slice(0, 800)}`);
    }
  }

  async clickItem(item: string): Promise<void> {
    await this.replica.must(`a click on {item: "${item}"}`, { call: 'act', locator: { item }, act: { kind: 'click' } });
  }

  async hoverItem(item: string): Promise<void> {
    await this.replica.must(`a hover over {item: "${item}"}`, { call: 'act', locator: { item }, act: { kind: 'hover' } });
  }

  async press(keys: string): Promise<void> {
    await this.replica.press(keys);
  }

  async openAsk(handle: string): Promise<void> {
    await this.replica.open(askAt(handle));
  }

  async closeAndReadInputRows(): Promise<Row[]> {
    const closed = await this.replica.drive.call({ call: 'close' });
    const path = (closed.trace as Obj | undefined)?.path;
    const rows = inputRowsIn(closed);
    if (typeof path === 'string') inputRowsIn(JSON.parse(readFileSync(path, 'utf8')), rows);
    else if (!rows.length) throw Error(`close answers no trace path and no input rows: ${JSON.stringify(closed).slice(0, 600)}`);
    return [...new Map(rows.map((row) => [JSON.stringify(row), row])).values()];
  }

  stop(): Promise<void> { return this.replica.stop(); }
}
