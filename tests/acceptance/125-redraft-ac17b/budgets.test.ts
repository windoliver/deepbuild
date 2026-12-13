import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packGlb, unpackGlb } from '../125/jobs/gltf.ts';
import { REPO, TIMEOUT, defaultScript, openWorld, sha256, stored, type World } from '../125/jobs/helpers.ts';
import { fiftyMegabytes, timedRun } from '../125/jobs/judges.ts';

const ID = 'AC17 #125.19f0b411';
const OVERHEAD_LIMIT_S = 1;
const STORE_LIMIT_S = 2;
const RUNS = 5;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

let world: Promise<World> | undefined;
const hub = (): Promise<World> => (world ??= openWorld());

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(name: string, limit: number, run: (take: number) => Promise<number>): Promise<void> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  await run(0);
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  const runs: number[] = [];
  for (let take = 1; take <= RUNS; take++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(await run(take));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${name}: five runs ${runs.map((x) => x.toFixed(3)).join(', ')} s against ${limit} s, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${ID} ${told}`);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`${v.status === 'BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE'}: ${told}; this is not a pass`);
}

async function overheadOfOneRun(w: World, take: number): Promise<number> {
  w.provider.script = defaultScript;
  const t = await timedRun(w, `a knight in plate armour, standing, take ${take}`);
  expect(t.done, `take ${take} of the mesh run for a character is done: ${t.text}`).toBe(true);
  return (t.wall - t.provider - t.downloads) / 1000;
}

function fiftyMegabyteResult(): (take: number) => Buffer {
  const { json, bin } = unpackGlb(fiftyMegabytes());
  return (take) => packGlb({ ...json, nodes: [{ ...json.nodes[0], name: `ground ${take}` }] }, bin);
}

async function storeOfOneRun(w: World, take: number, result: Buffer): Promise<number> {
  w.provider.script = () => ({ files: { glb: result } });
  const t = await timedRun(w, `a flat ground of a million vertices, take ${take}`);
  expect(t.done, `take ${take} of the mesh run whose provider delivers a ${result.length}-byte .glb is done: ${t.text}`).toBe(true);
  expect(stored(w, sha256(result))?.equals(result), `once deep_job replies to take ${take}, the evidence store holds the ${result.length}-byte result by its hash ${sha256(result)}`).toBe(true);
  return t.store / 1000;
}

describe(`${ID} budgets on the reference Mac: a generation job's overhead over the provider's own time, and the time it takes to store a 50 MB result, on a real hub with its loopback provider`, () => {
  it(`${ID} a mesh generation job adds under 1 s of overhead to the provider's own time: deep_job's request to its reply, less the provider's submit to its last succeeded poll and the downloads, five runs after a warm-up`, async () => {
    const w = await hub();
    await judged("a mesh run's overhead over the provider's own time", OVERHEAD_LIMIT_S, (take) => overheadOfOneRun(w, take));
  }, TIMEOUT);

  it(`${ID} a mesh generation job stores a 50 MB result in under 2 s: the download's last byte to deep_job's reply, the result then in the evidence store by its hash, five runs after a warm-up`, async () => {
    const w = await hub();
    const resultOf = fiftyMegabyteResult();
    await judged('storing a 50 MB result', STORE_LIMIT_S, (take) => storeOfOneRun(w, take, resultOf(take)));
  }, TIMEOUT);
});
