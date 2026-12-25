import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { copyFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { REPO, arr, liveReply, obj, requireMetal, useBuilds, useOut, type JsonObject } from '../379/helpers.ts';
import { asItem, box, checkCall, checked, figure, liveCall, loadPerCore, pass, payload, run, writeJson } from '../429/helpers.ts';

const builds = useBuilds(['default']);
const out = useOut();
const running = promisify(execFile);

const ID = '#6323.93f46346';
const STARTS = 30;
const COMPILERS = 4;
const SIZE: [number, number] = [1920, 1080];
const FRAMES = 12;
const WRITER = 'agent:alpha';
const METAL_PAGE_BYTES = 16_384;
const ONE_RGBA8_FRAME_BYTES = 1920 * 1080 * 4;

const bytes = (n: number): string => n.toLocaleString('en-US');
const signed = (n: number): string => `${n > 0 ? '+' : '−'}${bytes(Math.abs(n))}`;

function colorReader(nsPerPx: number): JsonObject {
  const color: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
  return pass('reader', {
    uv: { op: 'screen_uv@1', args: {} },
    c: { op: 'sample@1', args: { tex: 'src', uv: 'uv', lod: 0 } },
    x: { op: 'sample@1', args: { tex: 'a', uv: 'uv', lod: 0 } },
    y: { op: 'sample@1', args: { tex: 'b', uv: 'uv', lod: 0 } },
    s: { op: 'add@1', args: { a: 'x', b: 'y' } },
    k: { op: 'const@1', args: { value: [0.001, 0.001, 0.001, 0], type: 'vec4' } },
    m: { op: 'mul@1', args: { a: 's', b: 'k' } },
    out: { op: 'add@1', args: { a: 'c', b: 'm' } },
  }, { inputs: { src: color, a: color, b: color }, resolution: 'half', cost: { ns_per_px: nsPerPx } });
}

function redEmitter(nsPerPx: number): JsonObject {
  return {
    id: 'emitter', kind: 'material', origin: 'composed', about: 'Emits a linear [4, 0, 0] over a dark base color.', inputs: {},
    steps: {
      e: { op: 'const@1', args: { value: [4, 0, 0], type: 'vec3' } },
      k: { op: 'const@1', args: { value: [0.05, 0.05, 0.05], type: 'vec3' } },
    },
    outputs: { emission: 'e', base_color: 'k' },
    cost: { ns_per_px: nsPerPx },
  };
}

function writeNeitherFigure(dir: string): string {
  const [readerCost, emitterCost] = run(builds.bin(), dir, [colorReader(1000), redEmitter(1000)].map(checkCall))
    .map((reply) => Math.max(1.1 * checked(reply, 'check_operator').estimate!, 0.01));
  return writeJson(dir, 'neither.json', payload(figure('neither-6323', {
    b2: box([2, 0, 0], { material: 'emitm' }),
    emitter: asItem(redEmitter(emitterCost!)),
    emitm: { kind: 'material@1', params: { op: 'emitter' } },
    reader: asItem(colorReader(readerCost!)),
  }, { moving: true, cls: 'figure', size: SIZE })));
}

function writeRustSource(dir: string): string {
  const source = join(dir, 'load.rs');
  writeFileSync(source, Array.from({ length: 300 }, (_, n) =>
    `pub fn sorted_${n}(values: &mut Vec<u64>) -> Option<u64> { values.sort_by_key(|value| value.wrapping_mul(${2 * n + 3})); values.iter().map(|value| value.wrapping_add(${n})).max() }\n`).join(''));
  return source;
}

async function compile(dir: string, source: string, crate: string): Promise<void> {
  await running('rustc', ['--edition', '2024', '--crate-type', 'lib', '--crate-name', crate, '-C', 'opt-level=3', '--out-dir', dir, source], { cwd: REPO });
}

async function countOfAFreshCopy(dir: string, doc: string, name: string): Promise<number> {
  const copy = join(dir, name);
  await copyFile(builds.bin(), copy);
  const started = running(copy, ['run'], { cwd: REPO, maxBuffer: 2 ** 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const call = liveCall({ frames: FRAMES, sessions: [{ session: 's', writer: WRITER, doc, size: SIZE }], report: ['memory'] });
  started.child.stdin!.end(`${JSON.stringify({ out: dir, calls: [call] })}\n`);
  const answer = obj(JSON.parse((await started).stdout), `${name}: the answer`);
  await rm(copy);
  const live = liveReply(obj(arr(answer['replies'], `${name}: replies`)[0], `${name}: the live reply`), name);
  const held = live.frames.find((f) => f.frame === FRAMES)?.writers?.find((w) => w.writer === WRITER);
  expect(held, `${name}: frame ${FRAMES} reports ${WRITER}'s count; its session: ${JSON.stringify(live.sessions).slice(0, 1500)}`).toBeDefined();
  return held!.count_bytes;
}

async function countsWithACompileBeforeEachStart(dir: string, doc: string, source: string): Promise<number[]> {
  const counts: number[] = [];
  for (let n = 1; n <= STARTS; n++) {
    await compile(dir, source, 'between');
    counts.push(await countOfAFreshCopy(dir, doc, `deep-gpu-alone-${n}`));
  }
  return counts;
}

async function countsWhileCompiling(dir: string, doc: string, source: string): Promise<number[]> {
  let measuring = true;
  const compilers = Array.from({ length: COMPILERS }, async (_, n) => {
    while (measuring) await compile(dir, source, `beside_${n}`);
  });
  const counts: number[] = [];
  try {
    for (let n = 1; n <= STARTS; n++) counts.push(await countOfAFreshCopy(dir, doc, `deep-gpu-beside-compiles-${n}`));
  } finally {
    measuring = false;
    await Promise.all(compilers);
  }
  return counts;
}

const timesIn = (counts: number[], count: number): number => counts.filter((c) => c === count).length;
const mostFrequent = (counts: number[]): number => [...new Set(counts)].sort((a, b) => timesIn(counts, b) - timesIn(counts, a))[0]!;

function startsOff(when: string, counts: number[], common: number): string[] {
  const off = counts.filter((c) => c !== common);
  if (off.length === 0) return [];
  const by = [...new Set(off)].map((c) => `${signed(c - common)} B (${signed((c - common) / METAL_PAGE_BYTES)} pages) in ${timesIn(off, c)}`);
  return [`${when}: ${off.length} of ${counts.length} starts are off the most frequent count, ${bytes(common)} B, by ${by.join(', ')}`];
}

describe(`${ID} one document counts the same GPU memory at every start`, () => {
  it(`${ID} ${STARTS} starts of the neither figure at 1920 × 1080, each from a fresh copy of the program, count the same bytes with no compile of the test's beside them, and ${STARTS} more count those bytes while ${COMPILERS} compiles run`, async () => {
    requireMetal();
    const dir = out();
    const doc = writeNeitherFigure(dir);
    const source = writeRustSource(dir);
    const loadBefore = loadPerCore();
    const alone = await countsWithACompileBeforeEachStart(dir, doc, source);
    const loadBetween = loadPerCore();
    const besideCompiles = await countsWhileCompiling(dir, doc, source);
    const common = mostFrequent([...alone, ...besideCompiles]);
    const off = [...startsOff('with no compile beside them', alone, common), ...startsOff(`while ${COMPILERS} compiles run`, besideCompiles, common)];
    console.log(`most frequent count ${bytes(common)} B; load a core ${loadBefore.toFixed(2)} at the start, ${loadBetween.toFixed(2)} before the compiles, ${loadPerCore().toFixed(2)} at the end; ${off.join('; ') || 'no start is off'}`);
    expect(common, 'the count holds at least one 1920 × 1080 picture of 4 bytes a pixel').toBeGreaterThanOrEqual(ONE_RGBA8_FRAME_BYTES);
    expect(off, off.join('; ')).toEqual([]);
  }, 3_600_000);
});
