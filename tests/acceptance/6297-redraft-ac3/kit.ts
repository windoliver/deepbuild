import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, release, tmpdir, type } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../1986/images.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const RECORD = fileURLToPath(new URL('./base-pixels.json', import.meta.url));
export const STUCK_SHOW = fileURLToPath(new URL('./stuck-show.ts', import.meta.url));
export const MACHINE = `${cpus()[0]?.model}, ${type()} ${release()}`;

export type Route = 'session' | 'hub';
export interface Drawn { pictures: string[]; refused: string[] }
export interface BaseDocument { by: Route; refused?: string[]; draws: string[] }
export interface Base { commit: string; machine: string; documents: Record<string, BaseDocument> }

interface Document { size: [number, number]; transport?: { span?: string }; layers?: object; items: Record<string, object> }
interface Script { document?: Document; packs?: Pack[]; items?: undefined }
interface Pack { id: string; dir: string }
interface KitDocument { name: string; document: Document; packs: Pack[] }
interface Fixture { name: string; document: Document | Script; record?: object }
interface Reply {
  outcome?: string;
  issues?: { code: string; severity: string }[];
  snapshots?: { sha256: string }[];
  fixtures?: Fixture[];
}

const FLICKS = 705_600_000;
const SHARES = [0, 0.25, 0.5, 0.75, 1];
const SESSION = 'sess-6297';
const AGENT = { pid: 4100, start: 1_000 };
const NOTHING = 'nothing';

export function baseRecord(): Base {
  const base = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) as Base : undefined;
  if (!Object.keys(base?.documents ?? {}).length) throw Error(`BLOCKED: ${RECORD} holds no record of what the base draws; this is not a pass`);
  return base!;
}

function run(program: string[], scenario: object): Reply[] {
  const [command, ...args] = program;
  const done = spawnSync(command!, [...args, 'run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
  if (done.status !== 0) throw Error(`deep-show run ended with ${done.status ?? done.signal}: ${done.error?.message ?? done.stderr.slice(-2000)}`);
  const answer = JSON.parse(done.stdout) as { ok: boolean; replies: Reply[] };
  if (!answer.ok) throw Error(`deep-show refused the scenario: ${done.stdout.slice(0, 2000)}`);
  return answer.replies;
}

function kitOf(program: string[], evidence: string): { documents: KitDocument[]; record: object } {
  const [, manifest, fixtures] = run(program, { evidence, calls: [{ call: 'kit', modules: [] }, { call: 'manifest' }, { call: 'fixtures' }] });
  const documents = manifest!.fixtures!.flatMap(({ name, document }) => {
    if (document.items) return [{ name, document, packs: [] }];
    return document.document ? [{ name, document: document.document, packs: document.packs ?? [] }] : [];
  });
  return { documents, record: Object.assign({}, ...fixtures!.fixtures!.map((f) => f.record)) as object };
}

function stamped(document: Document): Document {
  if (document.layers) return document;
  const items = Object.fromEntries(Object.entries(document.items).map(([id, item]) => [id, { ...item, layer: 'you-main' }]));
  return { ...document, layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } }, items };
}

function callsOn(doc: string, document: Document, by: Route): object[] {
  const seconds = Number.parseFloat(document.transport?.span ?? '') || 1;
  const frames = SHARES.map((share) => ({ call: 'eval', doc, t: share * seconds * FLICKS, pixels: true }));
  return by === 'hub' ? frames : [{ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, ...frames];
}

const idOf = (name: string): string => `01JB${createHash('sha256').update(name).digest('hex').slice(0, 22).toUpperCase()}`;

function picture(evidence: string, reply: Reply): string {
  const file = reply.snapshots?.[0]?.sha256;
  if (!file) return NOTHING;
  const { width, height, rgba } = decodePng(readFileSync(join(evidence, file.slice(0, 2), file.slice(2))));
  const pixels = Buffer.from(rgba);
  const first = pixels.subarray(0, 4);
  const flat = pixels.equals(Buffer.alloc(pixels.length, first));
  return `${width}x${height} ${flat ? `one color #${first.toString('hex')}` : createHash('sha256').update(pixels).digest('hex')}`;
}

function refusal({ outcome, issues }: Reply): string[] {
  if (outcome === 'presented') return [];
  return [...new Set(issues?.filter(({ severity }) => severity === 'error').map(({ code }) => code))];
}

function drawTogether(program: string[], evidence: string, record: object, documents: (KitDocument & { by: Route })[]): [string, Drawn][] {
  const held = documents.map(({ name, document, by }) => {
    const doc = idOf(name);
    return { doc, panel: name, rect: [0, 0, ...document.size], stored: by === 'hub' ? { document: stamped(document) } : {}, calls: callsOn(doc, document, by) };
  });
  const replies = run(program, {
    evidence, record,
    packs: documents[0]!.packs.map(({ id, dir }) => ({ id, dir: join(REPO, 'crates', 'deep-show', dir) })),
    sessions: { [SESSION]: { thread: 'thread-6297', name: 'Claude Code: canvas kit', process: AGENT } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { ...AGENT, ppid: 1 }],
    panels: Object.fromEntries(held.map(({ panel, rect }) => [panel, { rect }])),
    docs: Object.fromEntries(held.map(({ doc, panel, stored }) => [doc, { panel, ...stored }])),
    calls: held.flatMap(({ calls }) => calls),
  });
  return documents.map(({ name, by }, i) => {
    const mine = replies.splice(0, held[i]!.calls.length);
    const refused = by === 'session' ? refusal(mine.shift()!) : [];
    return [name, { pictures: mine.map((reply) => picture(evidence, reply)), refused }];
  });
}

export function drawKit(program: string[], routeOf: (name: string) => Route | undefined): Map<string, Drawn> {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-6297-'));
  try {
    const kit = kitOf(program, evidence);
    const wanted = kit.documents.flatMap((d) => { const by = routeOf(d.name); return by ? [{ ...d, by }] : []; });
    const plain = wanted.filter(({ packs }) => !packs.length);
    const packed = wanted.filter(({ packs }) => packs.length).map((d) => [d]);
    return new Map([plain, ...packed].filter((documents) => documents.length).flatMap((documents) => drawTogether(program, evidence, kit.record, documents)));
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function changed(base: Base, now: Map<string, Drawn>): { name: string; what: string }[] {
  return Object.entries(base.documents).flatMap(([name, { draws }]) => {
    const drawn = now.get(name);
    if (!drawn) return [{ name, what: 'the canvas kit no longer holds it' }];
    const at = SHARES.findIndex((_, i) => (draws[i] ?? draws[0]) !== drawn.pictures[i]);
    if (at < 0) return [];
    const refused = drawn.refused.length ? `, since a session refuses it: ${drawn.refused.join(', ')}` : '';
    return [{ name, what: `${SHARES[at]! * 100}% into its span the base drew ${draws[at] ?? draws[0]}, and this program draws ${drawn.pictures[at]}${refused}` }];
  });
}
