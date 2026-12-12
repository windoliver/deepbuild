import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { LEVELS, RATE, bed, takes, wavF32 } from '../935/fixtures/synth.ts';
import {
  CLI, NODE, REPO, counted, done, events, job, lastPos, must, mustInstall, openWorld, sha256, type HubPlant, type Line, type Outcome, type Run, type World,
} from '../1922/helpers.ts';

export { counted, done, events, job, lastPos, must, mustInstall, sha256, type Line, type Outcome, type Run, type World };

export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #1064.8bfca6e1',
  2: 'AC2 #1064.0ebfe6aa',
  3: 'AC3 #1064.81b00290',
  4: 'AC4 #1064.d25095b8',
} as const;

export type HubTwin = 'gen-keeps-changed-prompt' | 'gen-downloads-again' | 'gen-asks-per-candidate';

export const SOUNDGEN = join(REPO, 'packages', 'jobs', 'soundgen');
export const STUB_ID = 'acceptance/soundstub';
export const PROMPT = 'a coin pickup';
export const SOFTER = 'a softer coin pickup';
export const DRIFTED = 'a shiny coin pickup';
export const LOOP_PROMPT = 'a hub level loop';
export const TAKES = [1, 2, 3].flatMap((l) => [1, 2, 3, 4].map((r) => `l${l}r${r}`));
export const BPM = 100;
export const BAR = Math.round(4 * (60 / BPM) * RATE);

export const show = (v: unknown, n = 800): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp, what: string): void {
  expect(failures.length, `${what}: the judge fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.test(f)), `${what}: a failure names ${named}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}

export type Files = Record<string, Uint8Array>;
const json = (v: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(v));
const EMPTY_RECORD = new TextEncoder().encode('{}');

export const madeBy = (prompt: string, seed: number, usd: number): Line => ({ made_by: { model: 'stub-model-1', prompt, seed, cost: { usd }, synthetic: true } });

let coinTakes: Float32Array[][] | undefined;
function padded(x: Float32Array, n: number): Float32Array {
  const y = new Float32Array(x.length + n);
  y.set(x);
  return y;
}
export const soundEntry = (files: Files): Line => ({
  kind: 'sound',
  variants: LEVELS.map((target, i) => ({ target, takes: [1, 2, 3, 4].map((r) => sha256(files[`l${i + 1}r${r}`]!)) })),
});
export function soundResult(o: { prompt: string; recordPrompt?: string; pad?: number; seed?: number; usd?: number }): Files {
  coinTakes ??= takes();
  const files: Files = {};
  TAKES.forEach((name, k) => { files[name] = wavF32(padded(coinTakes![Math.floor(k / 4)]![k % 4]!, o.pad ?? 0)); });
  files['sound'] = json(soundEntry(files));
  files['record'] = json(madeBy(o.recordPrompt ?? o.prompt, o.seed ?? 1064, o.usd ?? 0));
  return files;
}

export function beds(highBars: number): { low: Float32Array; high: Float32Array } {
  const half = bed(BPM, 8).mix;
  const low = new Float32Array(half.length * 2);
  low.set(half);
  low.set(half, half.length);
  return { low, high: bed(BPM, highBars).mix };
}
export function musicResult(highBars: number): Files {
  const { low, high } = beds(highBars);
  const files: Files = { 'bed.low': wavF32(low), 'bed.high': wavF32(high) };
  const level = (name: 'low' | 'high', frames: number): Line => ({ kind: 'music', asset: sha256(files[`bed.${name}`]!), tempo: BPM, meter: '4/4', loop: { start: 0, end: frames }, bus: 'music' });
  files['music'] = json({ low: level('low', low.length), high: level('high', high.length) });
  files['record'] = json(madeBy(LOOP_PROMPT, 1064, 0));
  return files;
}

export const shasOf = (files: Files): Record<string, string> => Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]));
export const canonicalHash = (outputs: Record<string, string>): string => sha256(JSON.stringify(Object.fromEntries(Object.keys(outputs).sort().map((k) => [k, outputs[k]]))));

const RUN = [
  "import { readFileSync } from 'node:fs';",
  'const chunks = [];',
  'for await (const chunk of process.stdin) chunks.push(chunk);',
  "const { params } = JSON.parse(Buffer.concat(chunks).toString('utf8'));",
  "const prompt = String(params?.prompt ?? '');",
  "const answers = JSON.parse(readFileSync(new URL('./answers.json', import.meta.url), 'utf8'));",
  'const found = answers[prompt];',
  'if (!found) { process.stderr.write(`no fixture answer for the prompt ${JSON.stringify(prompt)}\\n`); process.exit(2); }',
  'const n = Number.isInteger(params?.candidates) ? params.candidates : 1;',
  "const bytes = (sha) => readFileSync(new URL(`./files/${sha}`, import.meta.url)).toString('base64');",
  'const outputs = {};',
  'for (let i = 1; i <= n; i++) for (const [name, sha] of Object.entries(found[(i - 1) % found.length])) outputs[n > 1 ? `c${i}/${name}` : name] = bytes(sha);',
  'process.stdout.write(`${JSON.stringify({ outputs })}\\n`);',
  '',
].join('\n');

const INDEX = [
  "import { readFileSync } from 'node:fs';",
  '',
  'interface Tool { tool: string; kind: string; dir: string; usd?: number }',
  "const tools: Tool[] = JSON.parse(readFileSync(new URL('./tools.json', import.meta.url), 'utf8'));",
  '',
  'export default async function (deep: any): Promise<void> {',
  "  for (const t of tools) await deep.registerJobTool(t.kind, { tool: t.tool, params: { type: 'object' }, run: { dir: t.dir, entry: 'run.mjs' }, ...(t.usd ? { cost: { usd: t.usd } } : {}) });",
  '}',
  '',
].join('\n');

export interface StubTool { tool: string; kind: 'sound' | 'music'; usd?: number; answers: Record<string, Files[]> }
export function stubPlugin(dir: string, tools: StubTool[]): string {
  mkdirSync(dir, { recursive: true });
  const listed = tools.map((t) => {
    const at = join('tools', t.tool.replace('@', '-'));
    mkdirSync(join(dir, at, 'files'), { recursive: true });
    writeFileSync(join(dir, at, 'run.mjs'), RUN);
    const answers: Record<string, Record<string, string>[]> = {};
    for (const [prompt, candidates] of Object.entries({ '': [{ record: EMPTY_RECORD }], ...t.answers })) {
      answers[prompt] = candidates.map((files) => Object.fromEntries(Object.entries(files).map(([name, bytes]) => {
        const sha = sha256(bytes);
        writeFileSync(join(dir, at, 'files', sha), bytes);
        return [name, sha];
      })));
    }
    writeFileSync(join(dir, at, 'answers.json'), `${JSON.stringify(answers)}\n`);
    return { tool: t.tool, kind: t.kind, dir: at, ...(t.usd ? { usd: t.usd } : {}) };
  });
  writeFileSync(join(dir, 'tools.json'), `${JSON.stringify(listed)}\n`);
  writeFileSync(join(dir, 'index.ts'), INDEX);
  const manifest: Line = {
    id: STUB_ID, version: '1.0.0', digest: `d1:${'0'.repeat(64)}`,
    job_tools: tools.map((t) => ({ kind: t.kind, tool: t.tool })),
    requires: { preview: ['deep.registerJobTool'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest['digest'] = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export async function soundWorld(tools: StubTool[], plant?: HubTwin): Promise<World> {
  expect(existsSync(join(SOUNDGEN, 'deepbuild.json')), `deepbuild/soundgen is the plug-in at packages/jobs/soundgen: there is no ${join(SOUNDGEN, 'deepbuild.json')}`).toBe(true);
  const w = await openWorld((plant as string | undefined) as HubPlant | undefined);
  await mustInstall(w, SOUNDGEN);
  await mustInstall(w, stubPlugin(join(w.tmp, 'stub'), tools));
  return w;
}

export const evidenceOf = (w: World): string => join(w.home, '.deepbuild', 'evidence');
const pathOf = (w: World, sha: string): string => join(evidenceOf(w), sha.slice(0, 2), sha.slice(2));
export const kept = (w: World, sha: string): boolean => existsSync(pathOf(w, sha));
export function read(w: World, sha: string | undefined, what: string): Buffer {
  expect(typeof sha === 'string' && kept(w, sha), `${what}: the evidence store holds ${String(sha)}`).toBe(true);
  return readFileSync(pathOf(w, sha!));
}

export const soundArgs = (tool: string, prompt: string, more: Line = {}): Line => ({ op: 'run', kind: 'sound', tool, params: JSON.stringify({ prompt, duration: 0.3, ...more }), inputs: [] });
export const musicArgs = (tool: string): Line => ({
  op: 'run', kind: 'music', tool, params: JSON.stringify({ prompt: LOOP_PROMPT, duration: 38.4, tempo: BPM, meter: '4/4', intensity: ['low', 'high'] }), inputs: [],
});
export const shaOf = (o: Outcome, name: string): string | undefined => o.value.outputs?.[name]?.sha256;
export const outputShas = (o: Outcome | Line): Record<string, string> => Object.fromEntries(Object.entries(('value' in o ? o.value.outputs : o.outputs) ?? {}).map(([n, v]) => [n, (v as Line)?.sha256]));
export const reasonOf = (v: Line): string => [v['reason']].flat().map((x) => (typeof x === 'string' ? x : JSON.stringify(x ?? null))).join('\n');
export const brief = (r: Run): string => `${r.started} process${r.started === 1 ? '' : 'es'} started; reply ${r.outcome.text.slice(0, 900)}`;

export interface Ask { handle: string; data: Line; text: string }
export async function asksAfter(w: World, pos: number): Promise<Ask[]> {
  return (await events(w, pos)).filter((e) => e.kind === 'ask.created').map((e) => {
    const data = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data ?? {}) as Line;
    return { handle: `ask:${String(e.id)}`, data, text: JSON.stringify({ ...e, data }) };
  });
}

export function answerAsk(w: World, handle: string, option: string): Promise<{ code: number | null; said: string }> {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) && key !== 'NODE_OPTIONS') env[key] = value;
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, 'inbox', 'answer', handle, option], {
      cwd: w.project, env: { ...env, HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), PATH: `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let said = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (said += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (said += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, said }); });
  });
}

const PROOF_DIR = join(tmpdir(), 'deep-1064-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
