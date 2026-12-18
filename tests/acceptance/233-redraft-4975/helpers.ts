import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type Reply = Record<string, any>;

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const FLICKS = 705_600_000;
export const SIZE: [number, number] = [1920, 1080];
export const DOC = '01JB233R000000000000004975';
export const SPAN_S = 5;
export const PACKS = ['math', 'verbs'].map((name) => ({ id: `deepbuild/${name}`, dir: join(root, 'packs', `${name}-1.0.0`) }));
export const INSTANCES: Record<string, string> = { ax: 'math.axes@1', curve: 'math.plot@1' };
export const PLANT = 'math_expands_each_frame';

const BUILD = ['build', '--locked', '--release', '--bin', 'deep-show', '--bin', 'deep-gpu'];
export const buildLine = `cargo ${BUILD.join(' ')}`;

export const shown = (value: unknown, max = 800): string => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > max ? `${text.slice(0, max)}...` : text;
};

const made: string[] = [];
export function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-233-budgets-'));
  made.push(dir);
  return dir;
}
export function cleanUp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function build(into: string): string {
  const r = spawnSync('cargo', BUILD, {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: a release build on a warm target takes minutes; past 15 the build hung
    timeout: 15 * 60_000,
  });
  if (r.error) return `${buildLine} could not finish: ${r.error.message}`;
  if (r.status !== 0) return `${buildLine} exited ${r.status}: ${String(r.stderr).split('\n').filter((l) => !/Compiling|Finished|Blocking|Download/.test(l)).join('\n').slice(-3000)}`;
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(root, process.env['CARGO_TARGET_DIR']) : join(root, 'target');
  for (const name of ['deep-show', 'deep-gpu']) copyFileSync(join(target, 'release', name), join(into, name));
  return '';
}

export interface Ran { replies: Reply[]; problem: string }

export function run(bin: string, scenario: Reply): Ran {
  const r = spawnSync(bin, ['run'], {
    cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one scenario takes seconds; ten minutes means the binary hung
    timeout: 10 * 60_000,
  });
  const name = `${bin.split('/').pop()} run`;
  if (r.error) return { replies: [], problem: `${name}: ${r.error.message}` };
  if (r.status !== 0) return { replies: [], problem: `${name} exited ${r.status} (${r.signal ?? 'no signal'}): ${String(r.stderr).slice(-1500)}` };
  const line = String(r.stdout).split('\n').filter((l) => l.trim() !== '').at(-1) ?? '';
  let answer: Reply;
  try {
    answer = JSON.parse(line) as Reply;
  } catch {
    return { replies: [], problem: `${name}: its answer is not JSON: ${line.slice(0, 300)}` };
  }
  if (answer['ok'] !== true || !Array.isArray(answer['replies'])) return { replies: [], problem: `${name} refused the scenario: ${shown(answer, 1500)}` };
  return { replies: answer['replies'] as Reply[], problem: '' };
}

export function mathDoc(): Reply {
  const items: Reply = {
    ax: { kind: 'math.axes@1', params: { x_range: [-3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5 } },
    curve: { kind: 'math.plot@1', params: { axes: 'ax', f: 'x^2' } },
    runner: { kind: 'rect@1', params: { box: [0, 0, 48, 48], paint: { fill: { role: 'ink' } } }, at: { pos: [120, 960, 0] } },
  };
  return {
    format: 1, profile: 'figure', title: 'A parabola on math@1 axes', description: 'Axes, x squared on them, and a square a channel slides across.',
    size: SIZE, transport: { span: `${SPAN_S}s` }, packs: ['deepbuild/math@1.0.0'],
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, ...item }])),
    channels: { slide: { target: 'items/runner/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 120, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: 1680 } } } },
  };
}

export function handDoc(doc: Reply, expansions: Reply[]): Reply {
  const items: Reply = { ...doc['items'] };
  const channels: Reply = { ...doc['channels'] };
  for (const row of expansions) {
    delete items[row['instance']];
    for (const [id, item] of Object.entries((row['derived'] ?? {}) as Reply)) {
      const written: Reply = { ...(item as Reply), id };
      delete written['layer'];
      items[id] = written;
    }
    Object.assign(channels, row['channels'] ?? {});
  }
  const out: Reply = { ...doc, title: 'The same figure, its expansion written out', items, channels };
  delete out['packs'];
  return out;
}

export const TIMES = Array.from({ length: 20 }, (_, k) => Math.round(((k * SPAN_S) / 20) * FLICKS));

export function showScenario(dir: string, document: Reply, planted?: string): Reply {
  return {
    evidence: dir, sessions: {}, panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [DOC]: { panel: 'main' } }, packs: PACKS,
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    calls: [{ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document, include: ['issues'] }, ...TIMES.map((t) => ({ call: 'eval', doc: DOC, t }))],
    ...(planted ? { planted } : {}),
  };
}

export interface Shown { presented: Reply; frames: Reply[]; problem: string }

export function present(bin: string, document: Reply, planted?: string): Shown {
  const dir = scratch();
  const ran = run(bin, showScenario(dir, document, planted));
  const [presented = {}, ...frames] = ran.replies;
  if (ran.problem) return { presented, frames, problem: ran.problem };
  if (presented['outcome'] !== 'presented') return { presented, frames, problem: `deep show didn't present the document: ${shown(presented, 2000)}` };
  const unevaluated = frames.map((f, k) => [f, k] as const).filter(([f]) => f['outcome'] !== 'evaluated');
  if (frames.length !== TIMES.length || unevaluated.length) return { presented, frames, problem: `${TIMES.length} evals asked, ${frames.length} answered, these not evaluated: ${shown(unevaluated, 1500)}` };
  return { presented, frames, problem: '' };
}

const ranAt = (frame: Reply): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const n of (frame['nodes'] ?? []) as Reply[]) {
    if (n['run'] !== 'ran') continue;
    const key = JSON.stringify([n['operator'], n['module'], n['phase'], n['item'] ?? null]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

export const ranCount = (frame: Reply): number => [...ranAt(frame).values()].reduce((a, b) => a + b, 0);

export function recipeOf(item: unknown, expansions: Reply[]): string {
  if (typeof item !== 'string') return 'no recipe: a node on no item';
  const row = expansions.find((e) => e['instance'] === item || Object.hasOwn((e['derived'] ?? {}) as Reply, item));
  return row ? `recipe ${row['kind']}` : 'no recipe';
}

export interface FrameVerdict { status: 'PASS' | 'FAIL'; reason: string; extra: number[] }

export function judgeFrames(math: Reply[], hand: Reply[], expansions: Reply[]): FrameVerdict {
  const lines: string[] = [];
  const extra = math.map((frame, k) => {
    const mine = ranAt(frame);
    const theirs = ranAt(hand[k] ?? {});
    let more = 0;
    for (const [key, n] of mine) {
      const over = n - (theirs.get(key) ?? 0);
      if (over <= 0) continue;
      more += over;
      const [operator, module, , item] = JSON.parse(key) as [string, string, string, string | null];
      lines.push(`at ${(TIMES[k] ?? 0) / FLICKS} s ${operator} (${module}) ran ${over} more on ${item ?? 'no item'} than the hand-written expansion's frame: ${recipeOf(item, expansions)}`);
    }
    return more;
  });
  return lines.length
    ? { status: 'FAIL', reason: `the math@1 document did work per frame beyond the items it expands into: ${lines.slice(0, 12).join('; ')}${lines.length > 12 ? `; and ${lines.length - 12} more` : ''}`, extra }
    : { status: 'PASS', reason: '', extra };
}

export const writeJson = (path: string, value: unknown): string => {
  writeFileSync(path, JSON.stringify(value));
  return path;
};

export const cleanLook = (): Reply => JSON.parse(readFileSync(join(root, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')) as Reply;

export interface Bench {
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Reply;
  judgeLimit(input: Reply): { status: string; reason?: string; limit?: number; margin?: number };
}

export async function bench(): Promise<Bench> {
  return (await import(pathToFileURL(join(root, 'scripts/benchmark.mjs')).href)) as Bench;
}
