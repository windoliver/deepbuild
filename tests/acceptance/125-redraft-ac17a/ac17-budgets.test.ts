import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { character, packGlb, unpackGlb } from '../125/jobs/gltf.ts';
import { AC, REPO, TIMEOUT, openWorld, sha256, stored, type World } from '../125/jobs/helpers.ts';
import { fiftyMegabytes, timedRun, type Timed } from '../125/jobs/judges.ts';

const RUNS = 5;
const FIFTY_MB = 50_000_000;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

let opened: Promise<World> | undefined;
const world = (): Promise<World> => (opened ??= openWorld());

function withSceneNamed(glb: Buffer, name: string): Buffer {
  const { json, bin } = unpackGlb(glb);
  json.scenes[0].name = name;
  return packGlb(json, bin);
}

async function timedMeshRun(w: World, prompt: string, delivered: Buffer): Promise<Timed> {
  const sha = sha256(delivered);
  w.provider.script = () => ({ files: { glb: delivered } });
  const t = await timedRun(w, prompt);
  expect(t.done, `the mesh run for "${prompt}" is done: ${t.text}`).toBe(true);
  expect([t.wall, t.provider, t.downloads, t.store].every(Number.isFinite), `the provider got the run's own submit, answered a poll succeeded and served its download, so the run was no cache hit: ${JSON.stringify({ ...t, text: undefined })}`).toBe(true);
  expect(stored(w, sha)?.length, `the evidence store holds the ${delivered.length}-byte .glb the provider delivered for "${prompt}" by its hash ${sha}`).toBe(delivered.length);
  return t;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(what: string, limit: number, run: (k: number) => Promise<number>): Promise<void> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  await run(RUNS);
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(await run(k));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${what}: five runs ${runs.map((x) => x.toFixed(3)).join(', ')} s against ${limit} s, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(told);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
}

describe(`${AC[17]} budgets: a generation job's overhead over the provider's own time, and a 50 MB result stored, on a real hub, judged on the reference Mac by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC[17]} a generation job adds under 1 s of overhead to the provider's own time: deep_job's request to its reply, less the provider's submit to its last poll answered succeeded, less the downloads`, async () => {
    const w = await world();
    const delivered = character();
    await judged('a mesh run\'s overhead over the provider\'s own time', 1, async (k) => {
      const t = await timedMeshRun(w, `a figure for the overhead budget, run ${k}`, withSceneNamed(delivered, `overhead ${k}`));
      return (t.wall - t.provider - t.downloads) / 1000;
    });
  }, TIMEOUT);

  it(`${AC[17]} a generation job stores a 50 MB result in under 2 s: from the download's last byte to deep_job's reply`, async () => {
    const w = await world();
    const grid = fiftyMegabytes();
    expect(grid.length, 'the result the provider delivers is a .glb of at least 50 MB').toBeGreaterThanOrEqual(FIFTY_MB);
    await judged('a 50 MB mesh result stored', 2, async (k) => {
      const t = await timedMeshRun(w, `a ground plane for the store budget, run ${k}`, withSceneNamed(grid, `store ${k}`));
      return t.store / 1000;
    });
  }, TIMEOUT);
});
