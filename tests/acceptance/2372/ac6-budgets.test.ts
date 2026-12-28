import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, framesCall, framesOf as framesIn, presented, runShow, scenario, showCall, type JsonObject } from '../2386/helpers.ts';
import { CELL, PALETTE, WALK, WALK_LEGEND, bigJob, framePng } from './fixtures.ts';
import {
  AC, REPO, ROWS_TOOL, TIMEOUT, answered, answerOf, canvasCore, frameNames, framesOf, inconclusive, pixelsScenario, putEvidence, readsOnCore, releaseCore, rowsInput, runRows, show, toolEnv, useTemp,
} from './helpers.ts';

const temp = useTemp();
const RUNS = 5;
const WRITE_LIMIT_MS = 50;
const READ_LIMIT_MS = 5;
const READS = 100;
const DRAWN_FRAMES = 60;
const CLOCK = 'data:text/javascript,const t0=performance.now();process.on("exit",()=>process.stderr.write(`\\nrows-ms ${performance.now()-t0}\\n`));';
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2372 acceptance tests.' };

interface IdleMark { at: number; ticks: unknown }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): { status: string; reason?: string };
}

async function judged(what: string, limit: number, run: () => number): Promise<void> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  run();
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(run());
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${what}: five runs ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${limit} ms, cores idle ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${AC[6]} ${told}`);
  if (v.status === 'INCONCLUSIVE') inconclusive(told);
  expect(v.status, told).toBe('PASS');
}

function msToWrite(input: string): number {
  const r = spawnSync(process.execPath, ['--import', CLOCK, ROWS_TOOL], { cwd: dirname(ROWS_TOOL), input, encoding: 'utf8', maxBuffer: 1 << 28, env: toolEnv(), timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `sprite.rows exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  expect(frameNames(answerOf(r.stdout, 'the 64-frame job').outputs).length, 'the job writes 64 frames').toBe(64);
  const ms = /rows-ms ([0-9.]+)/.exec(r.stderr ?? '')?.[1];
  expect(ms, `the tool's own clock printed its time: ${(r.stderr ?? '').slice(-600)}`).toBeDefined();
  return Number(ms);
}

function msOnCore(bin: string, sc: JsonObject): number {
  const t0 = performance.now();
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  expect([r.status, /"ok":true/.test(r.stdout ?? '')], `deep-show run answers ok: ${(r.stdout ?? '').slice(0, 600)} ${(r.stderr ?? '').slice(-600)}`).toEqual([0, true]);
  return ms;
}

function film(id: string, assets: string[]): JsonObject {
  const page: [number, number] = [CELL[0] * assets.length, CELL[1]];
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [page[0] / 2, page[1] / 2, 0], view_width: page[0] } };
  const items = assets.map((asset, k) => ({
    id: `frame_${k}`, kind: 'image@1', name: `Frame ${k}`, order: `a${k + 1}`,
    params: { asset, box: [k * CELL[0], 0, CELL[0], CELL[1]], fit: 'fill', sampling: 'nearest', alt: `Frame ${k} of the walk.` },
  }));
  return {
    format: 1, id, profile: 'film', title: `#2372 ${id}`, description: `The #2372 acceptance piece ${id}.`, size: page, seed: 2372, camera: 'cam',
    transport: { span: '1s', frame_rate: [60, 1] },
    items: Object.fromEntries([cam, ...items].map((i) => [i.id, i])),
    assets: Object.fromEntries(assets.map((sha, k) => [`frame_${k}`, { sha256: sha, license: LICENSE }])),
  } as unknown as JsonObject;
}

describe(`${AC[6]} budgets`, () => {
  it(`${AC[6]} writing 64 frames of 64 × 64 px through sprite.rows takes under ${WRITE_LIMIT_MS} ms by the tool's own clock, five runs after a warm-up judged by judgeLimit`, async () => {
    const input = rowsInput(bigJob());
    await judged('sprite.rows writing 64 frames of 64 × 64 px, from the tool\'s first module to its exit', WRITE_LIMIT_MS, () => msToWrite(input));
  }, TIMEOUT);

  it(`${AC[6]} reading one 64 × 64 frame with deep_query what: pixels takes under ${READ_LIMIT_MS} ms on the release canvas core, as ${READS} more reads in one deep-show run over one read, five runs after a warm-up`, async () => {
    const ev = temp();
    const [first] = framesOf(runRows(bigJob()), 64, 'the 64-frame job');
    const read = { of: putEvidence(ev, first!), frame: 0, palette: PALETTE };
    answered(readsOnCore(await canvasCore(), ev, [read])[0]!, 'one 64 × 64 frame');
    const bin = releaseCore();
    const scenarioOf = (n: number): JsonObject => pixelsScenario(ev, Array.from({ length: n }, () => read)) as JsonObject;
    await judged(`deep_query what: pixels of one 64 × 64 frame, ${READS + 1} reads less 1 in deep-show run, over ${READS}`, READ_LIMIT_MS, () => Math.max(0, (msOnCore(bin, scenarioOf(READS + 1)) - msOnCore(bin, scenarioOf(1))) / READS));
  }, TIMEOUT);

  it(`${AC[6]} a piece that draws the walk's four frames made from rows runs no more operators and makes no more allocations in each of ${DRAWN_FRAMES} frames than one that draws the same frames from files`, async () => {
    const ev = temp();
    const fromRows = framesOf(runRows({ palette: PALETTE, cell: CELL, legend: WALK_LEGEND, frames: WALK }), WALK.length, 'the walk').map((b) => putEvidence(ev, b));
    const fromFiles = WALK.map((rows) => putEvidence(ev, framePng(rows, WALK_LEGEND)));
    expect(fromFiles.filter((sha, k) => sha === fromRows[k]).length, 'the files are other bytes than the rows job wrote').toBe(0);
    const bin = await canvasCore();
    const work = (id: string, assets: string[]): [number, number][] => {
      const doc = DOC(id === 'from-rows' ? 23721 : 23722);
      const [shown, played] = runShow(bin, scenario(ev, [{ doc, rect: [0, 0, 256, 64] }], [showCall(doc, film(id, assets)), framesCall(doc, DRAWN_FRAMES)]), `the piece ${id}, in a deep-show run of its own`);
      presented(shown!, `the piece ${id}`);
      return framesIn(played!, DRAWN_FRAMES, `the piece ${id}`).map((f) => [Number(f['ran']), Number(f['allocs'])]);
    };
    const [rows, files] = [work('from-rows', fromRows), work('from-files', fromFiles)];
    const more = rows.flatMap(([ran, allocs], k) => (ran > files[k]![0] || allocs > files[k]![1] || !Number.isFinite(ran + allocs) ? [`frame ${k}: from rows ran ${ran}, allocs ${allocs}; from files ran ${files[k]![0]}, allocs ${files[k]![1]}`] : []));
    expect(more.slice(0, 10), `no frame of the piece from rows does more work than the same frame from files: ${show(more.length)}`).toEqual([]);
  }, TIMEOUT);
});
