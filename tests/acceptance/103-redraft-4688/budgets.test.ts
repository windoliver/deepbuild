import { expect, test } from 'vitest';
import { admit, benchmark, fitOrSkip, judged, plantLoad, providers, recorded, scratch, user, world, type Pkg, type Run } from './helpers.ts';

const ID = '#103.84a93fb7';
const RUNS = 5;
const RUN_MS = 400;
const USERS = 200;
const BATCH = 1_000;
const CALLER = { writer: 'app', actor: 'you', scope: 'you' } as const;

test(`${ID} wiring a composition at install takes under 100 ms on the reference Mac, judged by the cores left idle, not the one-minute load`, async (ctx) => {
  recorded('composition-wire', 'wire');
  await fitOrSkip(ctx, 'wiring at install');
  const load = plantLoad();
  const { idleMark, idleSince } = await benchmark();
  const dir = scratch('wire');
  const given = providers(dir);
  const users: Pkg[] = Array.from({ length: USERS }, (_, n) => user(dir, n));
  const once = async (): Promise<Run> => {
    const w = await world(dir, given);
    for (const p of given) await admit(w.host, p);
    const start = load.read();
    const mark = idleMark();
    const t0 = performance.now();
    let installed = 0;
    while (installed < 20 || (installed < users.length && performance.now() - t0 < RUN_MS)) { // deadline: a run installs at least 20 users and goes on to 400 ms so the counters resolve it, never past the 200 users made
      const p = users[installed]!;
      const got = await w.host.install({ from: p.folder, builtBy: null });
      expect(got.id, `FAIL: ${p.id} did not install`).toBe(p.id);
      installed++;
    }
    const elapsed = performance.now() - t0;
    const idle = idleSince(mark);
    const end = load.read();
    await w.close();
    console.log(`${ID} wiring run: ${installed} installs, each with two typed uses, in ${elapsed.toFixed(1)} ms`);
    return { reading: elapsed / installed, idle, load: { start, end } };
  };
  await once();
  const runs: Run[] = [];
  for (let k = 0; k < RUNS; k++) runs.push(await once());
  const unplanted = runs.find((r) => r.load.start !== load.planted || r.load.end !== load.planted);
  if (unplanted) throw Error(`BLOCKED: the one-minute load read beside a run is ${JSON.stringify(unplanted.load)}, not the planted ${load.planted}`);
  await judged(ctx, 'ms to install and wire one user with two typed uses', 100, 'ms', runs);
}, 900_000); // deadline: six fresh hubs each installing up to 200 users, with room for a loaded machine

test(`${ID} a reading crossing an edge adds under 1 ms on the reference Mac, judged by the cores left idle, not the one-minute load`, async (ctx) => {
  recorded('composition-edge-read', 'edge-read');
  await fitOrSkip(ctx, 'a reading across an edge');
  const load = plantLoad();
  const { idleMark, idleSince } = await benchmark();
  const dir = scratch('edge');
  const given = providers(dir);
  const reader = user(dir, 0);
  const w = await world(dir, [...given, reader]);
  for (const p of [...given, reader]) await admit(w.host, p);
  const call = async (n: number): Promise<void> => {
    const out = await w.host.callAction({ action: 'ext.user0.reads', target: { handle: `ext:${reader.id}`, version: reader.version }, input: { n }, caller: CALLER });
    expect(out, `FAIL: the user did not read the provider's reading through its edge ${n} times`).toEqual({ status: 'done', output: { read: n } });
  };
  const once = async (): Promise<Run> => {
    const start = load.read();
    const mark = idleMark();
    const t0 = performance.now();
    let reads = 0;
    do {
      await call(BATCH);
      reads += BATCH;
    } while (performance.now() - t0 < RUN_MS); // deadline: a run reads in batches of 1,000 until 400 ms so the counters resolve it
    const elapsed = performance.now() - t0;
    const idle = idleSince(mark);
    const end = load.read();
    console.log(`${ID} edge run: ${reads} reads through the edge in ${elapsed.toFixed(1)} ms`);
    return { reading: elapsed / reads, idle, load: { start, end } };
  };
  await once();
  const runs: Run[] = [];
  for (let k = 0; k < RUNS; k++) runs.push(await once());
  const unplanted = runs.find((r) => r.load.start !== load.planted || r.load.end !== load.planted);
  if (unplanted) throw Error(`BLOCKED: the one-minute load read beside a run is ${JSON.stringify(unplanted.load)}, not the planted ${load.planted}`);
  await judged(ctx, 'ms one reading takes through an edge, from inside the user', 1, 'ms', runs);
}, 900_000); // deadline: six runs of at least 400 ms after one hub's start, with room for a loaded machine
