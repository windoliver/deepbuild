import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const AC8 = '#420.34e8fe7a';
const REPO = resolve(fileURLToPath(new URL('../../..', import.meta.url)));

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export interface Kind {
  kind: string;
  module: string;
  params: Obj;
  dirty: { [path: string]: string };
  fixture: { document: Obj; item: string } | null;
  sweep: { [path: string]: [Json, Json] };
}

export interface Case {
  kind: string;
  path: string;
  document: Obj;
  item: string;
  from: Json;
  to: Json;
  assets?: Buffer[] | undefined;
  tied?: [string, string, Json][] | undefined;
}

export interface Outcome {
  kind: string;
  path: string;
  verdict: 'equal' | 'differs' | 'unswept';
  detail: string;
}

export function deepShowBinary(): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied) {
    const bin = join(resolve(supplied), 'deep-show');
    if (!existsSync(bin)) throw Error(`BLOCKED: DEEP_BIN_DIR holds no deep-show (${bin})`);
    return bin;
  }
  const built = spawnSync(join(REPO, 'scripts/lease'), ['cargo', 'build', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (built.status !== 0) throw Error(`BLOCKED: deep-show did not build:\n${(built.stderr ?? '').slice(-3000)}`);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  return join(target, 'debug', 'deep-show');
}

function run(bin: string, scenario: Obj): Obj[] {
  const out = execFileSync(bin, ['run'], { input: JSON.stringify(scenario), maxBuffer: 1 << 29, env: { ...process.env, NO_COLOR: '1' } }).toString();
  const reply = JSON.parse(out) as Obj;
  if (!Array.isArray(reply['replies'])) throw Error(`deep-show run gave no replies: ${out.slice(0, 2000)}`);
  return reply['replies'] as Obj[];
}

export function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function stage(evidence: string, bytes: Buffer): void {
  const hash = sha256(bytes);
  mkdirSync(join(evidence, hash.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, hash.slice(0, 2), hash.slice(2)), bytes);
}

export function sceneKinds(bin: string, planted?: string): Kind[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-420-5806b-'));
  try {
    const [reply] = run(bin, { evidence, ...(planted ? { planted } : {}), calls: [{ call: 'kinds' }] });
    return (reply!['kinds'] as unknown as Kind[]).filter((k) => k.module === 'scene3d' || k.module === 'building');
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function schemaPaths(bin: string, kinds: Kind[]): Map<string, string[]> {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-420-5806b-'));
  try {
    const replies = run(bin, { evidence, calls: kinds.map((k) => ({ call: 'deep_kinds', op: 'field', path: k.kind })) });
    return new Map(kinds.map((k, n) => {
      const fields = ((replies[n]!['lines'] ?? []) as Obj[]).map((line) => String(line['name'])).filter((name) => !/[.[]/.test(name));
      return [k.kind, [...new Set([...Object.keys(k.dirty), ...fields.map((name) => `params/${name}`)])]];
    }));
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const isUnset = (v: Json | undefined): boolean => v === null || v === undefined;

export function baseCase(k: Kind, path: string): Case | null {
  const pair = k.sweep[path];
  const fixture = k.fixture;
  if (!fixture || !pair || (isUnset(pair[0]) && isUnset(pair[1])) || JSON.stringify(pair[0]) === JSON.stringify(pair[1])) return null;
  const item = fixture.document['items'] as Obj | undefined;
  if (!item || !item[fixture.item]) return null;
  return { kind: k.kind, path, document: fixture.document, item: fixture.item, from: pair[0], to: pair[1] };
}

function setAt(item: Obj, path: string, value: Json): void {
  const parts = path.split('/');
  let at: Obj = item;
  for (const part of parts.slice(0, -1)) {
    if (typeof at[part] !== 'object' || at[part] === null) at[part] = {};
    at = at[part] as Obj;
  }
  if (isUnset(value)) delete at[parts.at(-1)!];
  else at[parts.at(-1)!] = value;
}

const opOf = (id: string, path: string, value: Json): Obj =>
  isUnset(value) ? { op: 'unset', id, path: `items/${id}/${path}` } : { op: 'set', id, path: `items/${id}/${path}`, value };

interface Node { operator: string; item: string | null; key: string; result: string }

const nodeLines = (reply: Obj): string[] =>
  ((reply['nodes'] ?? []) as unknown as Node[]).map((n) => `${n.operator} ${n.item ?? '-'} ${n.key} ${n.result}`).sort();

const runAsync = promisify(execFile);

async function sweepOne(bin: string, c: Case, planted?: string): Promise<Outcome> {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-420-5806b-'));
  try {
    for (const bytes of c.assets ?? []) stage(evidence, bytes);
    const document = structuredClone(c.document);
    setAt((document['items'] as Obj)[c.item] as Obj, c.path, c.from);
    const ops = [opOf(c.item, c.path, c.to), ...(c.tied ?? []).map(([id, path, value]) => opOf(id, path, value))];
    const scenario = {
      evidence,
      ...(planted ? { planted } : {}),
      sessions: { s: { thread: 'sweep', name: 'sweep', process: { pid: 4242, start: 0 } } },
      panels: { p: { rect: [0, 0, 480, 360] } },
      docs: { d: { panel: 'p' } },
      calls: [
        { call: 'deep_show', session: 's', doc: 'd', document },
        { call: 'eval', doc: 'd', t: 0 },
        { call: 'deep_show', session: 's', doc: 'd', patch: { patch: '01JF0000000000000000000001', doc: 'd', base: 1, reason: `sweep ${c.kind} ${c.path}`, ops } },
        { call: 'eval', doc: 'd', t: 0 },
        { call: 'eval', doc: 'd', t: 0, clean: true },
      ],
    };
    const child = runAsync(bin, ['run'], { maxBuffer: 1 << 29, env: { ...process.env, NO_COLOR: '1' } });
    child.child.stdin!.end(JSON.stringify(scenario));
    const replies = (JSON.parse((await child).stdout) as Obj)['replies'] as Obj[];
    const [shown, first, patched, incremental, clean] = replies;
    const said = (why: string): Outcome => ({ kind: c.kind, path: c.path, verdict: 'unswept', detail: why });
    if (shown!['outcome'] !== 'presented' || (shown!['issues'] as Json[]).some((i) => (i as Obj)['severity'] === 'error'))
      return said(`the fixture at ${JSON.stringify(c.from)} was not presented: ${JSON.stringify(shown!['issues']).slice(0, 600)}`);
    if (first!['outcome'] !== 'evaluated') return said(`the first frame was ${JSON.stringify(first).slice(0, 300)}`);
    if (patched!['outcome'] !== 'applied') return said(`the patch to ${JSON.stringify(c.to)} was ${patched!['outcome']}: ${JSON.stringify(patched!['issues']).slice(0, 600)}`);
    if (incremental!['outcome'] !== 'evaluated' || clean!['outcome'] !== 'evaluated' || incremental!['rev'] !== patched!['rev'] || clean!['rev'] !== patched!['rev'])
      return said(`the frames after the patch were ${incremental!['outcome']} at rev ${incremental!['rev']} and ${clean!['outcome']} at rev ${clean!['rev']}`);
    const a = nodeLines(incremental!), b = nodeLines(clean!);
    const onlyA = a.filter((l) => !b.includes(l)), onlyB = b.filter((l) => !a.includes(l));
    if (a.length === 0 || onlyA.length || onlyB.length)
      return { kind: c.kind, path: c.path, verdict: 'differs', detail: `incremental only: ${onlyA.join('; ')} | clean only: ${onlyB.join('; ')}` };
    return { kind: c.kind, path: c.path, verdict: 'equal', detail: '' };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export async function sweep(bin: string, cases: Case[], planted?: string): Promise<Outcome[]> {
  const out: Outcome[] = new Array(cases.length);
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < cases.length) {
      const n = next++;
      out[n] = await sweepOne(bin, cases[n]!, planted);
    }
  };
  await Promise.all(Array.from({ length: 4 }, lane));
  return out;
}
