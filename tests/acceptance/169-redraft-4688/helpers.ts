import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const BENCHMARK = join(REPO, 'scripts', 'benchmark.mjs');

export const SIZE: [number, number] = [1920, 1080];
export const RATE: [number, number] = [30, 1];
export const LIMIT_MS = 4 * 60 * 1000;
export const MOST_BYTES = 250_000_000;
export const MOST_PLAYER_BYTES = 100_000;
export const STATES = 24;
export const ONE_SECOND_EDGES = { least: 90, most: 150 };
export const HOUR_MS = 3_600_000;
export const RUN_TIMEOUT_MS = 30 * 60 * 1000;

const DOC = '01JB169R000000000000000001';

export interface Machine {
  model: string | null;
  chip: string | null;
  memoryBytes: number | null;
  power: string | null;
  lowPowerMode: boolean | null;
  thermalState: string | null;
  macosBuild: string | null;
}
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export interface Judged { status: string; reason?: string; limit: number; runs: number[]; margin?: number }
export interface Benchmark {
  fingerprint: () => Machine;
  references: Reference[];
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: Machine; loads: Array<{ start: number; end: number }>; idle: Array<number | null> }) => Judged;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
}

export async function benchmark(): Promise<Benchmark> {
  return (await import(BENCHMARK)) as Benchmark;
}

export function unfit(machine: Machine, references: Reference[]): string[] {
  const out: string[] = [];
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes))
    out.push(`model ${machine.model}, chip ${machine.chip}, memory ${machine.memoryBytes}: none of ${references.map((r) => r.name).join(', ')}`);
  if (machine.power !== 'ac') out.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) out.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') out.push(`thermal state is ${machine.thermalState}, not nominal`);
  if (!machine.macosBuild) out.push('the macOS build is missing');
  return out;
}

const rect = (id: string, box: [number, number, number, number], fill: string, k: number, extra: JsonObject = {}): JsonObject => ({
  id, kind: 'rect@1', name: `Part ${id}`, role: 'part', order: `a${String(k).padStart(4, '0')}`, params: { box, paint: { fill: { role: fill } } }, ...extra,
});
const second = { transition: { span: '1s', interp: { ease: { name: 'linear' } } } };

export function walkthrough(): JsonObject {
  const [w, h] = SIZE;
  const stages: JsonObject = Object.fromEntries(['one', 'two', 'three', 'four'].map((s) => [s, { label: `Stage ${s}` }]));
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } },
    rect('back', [0, 0, w, h], 'ground', 1, { role: 'decoration' }),
    rect('band', [0, 720, w, 360], 'ink', 2, { role: 'decoration' }),
    rect('base', [560, 540, 800, 180], 'muted', 3),
    rect('lid', [560, 0, 800, 150], 'accent', 4, { at: { pos: [0, 380, 0] } }),
    rect('marker', [0, 880, 320, 120], 'accent', 5, { at: { pos: [80, 0, 0] } }),
    rect('dot', [0, 60, 120, 120], 'ink', 6, { role: 'decoration', at: { pos: [0, 0, 0] } }),
  ];
  return {
    format: 1, id: DOC, profile: 'figure', title: 'Walkthrough budget', description: 'Four stages, an explode toggle and three finishes, looping every 3 s.', size: SIZE, camera: 'cam',
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    transport: { span: '3s', frame_rate: RATE, loop: 'wrap' },
    controls: {
      tour: { kind: 'stages', class: 'document', label: 'Tour', role: 'tablist', default: 'one', stages },
      explode: { kind: 'toggle', class: 'document', label: 'Explode', role: 'switch', default: false },
      finish: { kind: 'choice', class: 'document', label: 'Finish', role: 'radiogroup', variant: 'finish', default: 'muted' },
    },
    variants: { finish: { default: 'muted', options: ['muted', 'accent', 'ink'].map((r) => ({ name: r, label: r, patch: [{ op: 'set', path: 'items/base/params/paint/fill/role', value: r }] })) } },
    channels: {
      drift: { target: 'items/dot/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '3s', value: w - 120, interp: 'linear' } } },
      step: { target: 'items/marker/at/pos/0', type: 'f32', follow: { source: { control: 'tour', values: { one: 80, two: 560, three: 1040, four: 1520 } }, model: second } },
      lift: { target: 'items/lid/at/pos/1', type: 'f32', follow: { source: { control: 'explode', values: { false: 380, true: 120 } }, model: second } },
    },
  };
}

export function scenario(evidence: string, out: string): JsonObject {
  const document = walkthrough();
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const calls: JsonObject[] = [
    { call: 'deep show', peer, doc: DOC, document },
    { call: 'export', doc: DOC, out, video: { codec: 'page' }, size: SIZE, frame_rate: RATE },
  ];
  return { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
}

export function build(): { bin: string; dir: string } {
  const args = ['build', '--locked', '--release', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    // deadline: a cold release build of deep-show with every module takes tens of minutes; two hours is past any healthy one
    timeout: 2 * HOUR_MS,
  });
  if (r.error) throw Error(`BLOCKED: cargo ${args.join(' ')} could not run: ${r.error.message}`);
  if (r.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} exited ${r.status}:\n${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|Download/.test(l)).join('\n').slice(-4000)}`);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const built = join(target, 'release', 'deep-show');
  if (!existsSync(built)) throw Error(`BLOCKED: cargo built no ${built}`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-169-budget-bin-'));
  const bin = join(dir, 'deep-show');
  copyFileSync(built, bin);
  return { bin, dir };
}

function bytesUnder(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.size;
  return readdirSync(path).reduce((sum, name) => sum + bytesUnder(join(path, name)), 0);
}

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface Run {
  ms: number;
  processMs: number;
  idle: number | null;
  load: { start: number; end: number };
  finished: boolean;
  timedOut: boolean;
  error: string;
  states: number;
  loops: number;
  edges: number;
  oneSecondEdges: number;
  bytes: number;
  receiptBytes: number | null;
  playerBytes: number;
}

export function exportOnce(bin: string, b: Benchmark, loadavg: () => number[]): Run {
  const work = mkdtempSync(join(tmpdir(), 'deep-169-budget-'));
  const out = join(work, 'page');
  try {
    const input = `${JSON.stringify(scenario(join(work, 'evidence'), out))}\n`;
    const start = loadavg()[0] ?? Number.NaN;
    const mark = b.idleMark();
    const began = performance.now();
    const r = spawnSync(bin, ['run'], {
      cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, killSignal: 'SIGKILL',
      // deadline: thirty minutes is seven and a half times the 4-minute limit; a run still going then is read as its elapsed time, well over the limit
      timeout: RUN_TIMEOUT_MS,
    });
    const processMs = performance.now() - began;
    const idle = b.idleSince(mark);
    const end = loadavg()[0] ?? Number.NaN;
    const run: Run = { ms: processMs, processMs, idle, load: { start, end }, finished: false, timedOut: false, error: '', states: 0, loops: 0, edges: 0, oneSecondEdges: 0, bytes: 0, receiptBytes: null, playerBytes: 0 };
    const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
    if (timedOut) return { ...run, timedOut: true, error: `deep-show run was still exporting after ${RUN_TIMEOUT_MS} ms` };
    if (r.error) return { ...run, error: `deep-show run could not run: ${r.error.message}` };
    const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    let answer: JsonValue = null;
    try {
      answer = JSON.parse(lines[lines.length - 1] ?? 'null') as JsonValue;
    } catch {
      answer = null;
    }
    const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'] : [];
    const reply = replies[1];
    const receipt = isObject(reply) && reply['outcome'] === 'exported' && isObject(reply['receipt']) ? reply['receipt'] : null;
    const timing = receipt && isObject(receipt['timing']) ? receipt['timing'] : null;
    const wall = timing && typeof timing['wall'] === 'number' ? timing['wall'] : null;
    if (r.status !== 0 || !receipt || wall === null || !existsSync(join(out, 'manifest.json')))
      return { ...run, error: `the walkthrough wasn't exported as a page: exit ${r.status}; the show replied ${JSON.stringify(replies[0] ?? null).slice(0, 1000)}; the export replied ${JSON.stringify(reply ?? answer).slice(0, 2000)}; stderr ${(r.stderr ?? '').slice(-1500)}` };
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as JsonValue;
    const states = isObject(manifest) && Array.isArray(manifest['states']) ? manifest['states'].filter(isObject) : [];
    const edges = isObject(manifest) && Array.isArray(manifest['edges']) ? manifest['edges'].filter(isObject) : [];
    return {
      ...run,
      ms: wall * 1000,
      finished: true,
      states: states.length,
      loops: states.filter((s) => typeof s['loop'] === 'string').length,
      edges: edges.length,
      oneSecondEdges: edges.filter((e) => typeof e['clip'] === 'string' && typeof e['span'] === 'number' && e['span'] >= 0.9 && e['span'] <= 1.1).length,
      bytes: bytesUnder(out),
      receiptBytes: typeof receipt['bytes'] === 'number' ? receipt['bytes'] : null,
      playerBytes: bytesUnder(join(out, 'player')),
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function shapeProblem(run: Run): string | null {
  if (!run.finished) return null;
  const wrong: string[] = [];
  if (run.states !== STATES) wrong.push(`${run.states} states, not ${STATES}`);
  if (run.loops !== run.states) wrong.push(`${run.loops} of ${run.states} states hold a 3 s loop`);
  if (run.oneSecondEdges < ONE_SECOND_EDGES.least || run.oneSecondEdges > ONE_SECOND_EDGES.most)
    wrong.push(`${run.oneSecondEdges} of ${run.edges} edges play a clip of about 1 s, not ${ONE_SECOND_EDGES.least} to ${ONE_SECOND_EDGES.most}`);
  return wrong.length ? wrong.join('; ') : null;
}

export const reading = (k: string, run: Run): string =>
  `${k}: ${run.finished ? `export ${(run.ms / 1000).toFixed(2)} s` : `not exported (${run.error.slice(0, 1500)})`}, process ${(run.processMs / 1000).toFixed(2)} s, idle ${run.idle === null ? 'not read' : `${run.idle} thousandths of a core`}, load ${run.load.start} at its start and ${run.load.end} at its end, ${run.states} states (${run.loops} looping), ${run.edges} edges (${run.oneSecondEdges} of about 1 s), ${run.bytes} bytes on disk (receipt ${run.receiptBytes}), player ${run.playerBytes} bytes`;
