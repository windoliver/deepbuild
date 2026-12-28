import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BODY, BUILD_MS, FLOOR_MS, FRAMES, ITER, LEAST_CALLS, LogicProcess, RUNS, STORES, TEST_MS, arr, bench, buildRelease, chromeRuns, judged,
  logicPiece, median, num, obj, openView, record, show, stepFuel, str, timed, writesProgram, type Run,
} from './helpers.ts';

const WRITES = '#3530.9355f915';
const METERING = '#3530.80a29246';
const TIMES_RECORD = 2;
const MARGIN = 0.5;

let logic: LogicProcess | undefined;
const running = (): LogicProcess => {
  if (!logic) throw Error('BLOCKED: no release deep-logic is running');
  return logic;
};

beforeAll(() => {
  buildRelease();
  logic = new LogicProcess();
// deadline: a cold release build of deep-logic with wasmtime and cranelift, then the binary's start
}, BUILD_MS);

afterAll(() => { logic?.stop(); });

describe(`${WRITES} #3445's twin that mostly writes, as a logic item's program, in the app`, () => {
  it(`${WRITES} #3445's twin that mostly writes (64 stores in the 203 instructions of an iteration, 23,600 iterations a step), as a logic item's program in a release deep-logic's live view, costs at most twice the record's ns per fuel unit, judged by judgeLimit on five runs`, async (ctx) => {
    const l = running();
    const about = await l.call({ call: 'about' });
    const recordApp = num(obj(about['ns_per_fuel'], 'about: ns_per_fuel')['app'], 'about: ns_per_fuel.app');
    expect(recordApp, `the record's ns per fuel unit in the app is a time: ${show(about)}`).toBeGreaterThan(0);

    const pieces = { bench: logicPiece(writesProgram(ITER)), twin: logicPiece(writesProgram(1)) };
    const fuel = [await stepFuel(l, pieces.bench, 'the writing twin'), await stepFuel(l, pieces.twin, 'its one-iteration twin')] as const;
    expect(fuel[0] - fuel[1], `the writing twin's step is charged ${BODY} fuel units an iteration over its one-iteration twin, ${STORES} stores among them, ${ITER} iterations against 1: ${show(fuel)}`).toBe(BODY * (ITER - 1));
    expect(fuel[0], `the writing twin's step stays under its fuel budget: ${fuel[0]}`).toBeLessThan(10_000_000);

    const runs: Run[] = [];
    for (let r = 0; r < RUNS; r++) {
      const views = [await openView(l, pieces.bench, 'the writing twin'), await openView(l, pieces.twin, 'its one-iteration twin')];
      runs.push(await timed(await bench(), async () => {
        const least = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
        let frames = 0;
        const t0 = performance.now();
        while (frames < FRAMES || performance.now() - t0 < FLOOR_MS) {
          for (const [k, session] of views.entries()) {
            const frame = await l.call({ call: 'frame', session, play: true });
            if (frame['ok'] !== true) throw Error(`a live frame of ${k ? 'the one-iteration twin' : 'the writing twin'} failed: ${show(frame)}`);
            const traps = arr(frame['traps'] ?? [], 'frame traps');
            if (traps.length) throw Error(`a live frame of ${k ? 'the one-iteration twin' : 'the writing twin'} trapped: ${show(traps)}`);
            const steps = num(frame['steps'], 'frame steps');
            if (steps >= 1) least[k] = Math.min(least[k]!, num(frame['eval_ns'], 'frame eval_ns') / steps);
          }
          frames++;
        }
        if (!Number.isFinite(least[0]!) || !Number.isFinite(least[1]!)) throw Error(`BLOCKED: ${frames} live frames ran no step of one of the programs`);
        return { value: (least[0]! - least[1]!) / (fuel[0] - fuel[1]), count: frames };
      }));
    }
    await judged(ctx, `${WRITES} the writing twin as a logic item's program in the app, against ${TIMES_RECORD} × the record's ${recordApp}`, TIMES_RECORD * recordApp, runs);
  // deadline: six runs of at least 120 live frames of each program, each frame a few ms, end within minutes
  }, TEST_MS);
});

describe(`${METERING} the metering benchmark against the record the merge base reads`, () => {
  it(`${METERING} the metering benchmark's ns per fuel unit in the app reads within its 50% margin of the record, judged by judgeLimit on five runs`, async (ctx) => {
    const l = running();
    const b = await bench();
    const about = await l.call({ call: 'about' });
    const held = record(about, b.fingerprint()['model']);
    const runs: Run[] = [];
    const fuelSeen: string[] = [];
    for (let r = 0; r < RUNS; r++) {
      runs.push(await timed(b, async () => {
        const readings: number[] = [];
        const t0 = performance.now();
        while (readings.length < LEAST_CALLS || performance.now() - t0 < FLOOR_MS) {
          const reply = await l.call({ call: 'metering' });
          if (reply['ok'] !== true) throw Error(`metering answered ${show(reply)}`);
          const fuel = arr(reply['fuel'], 'metering fuel').map((f) => num(f, 'metering fuel'));
          if (fuel[0] !== held.fuel[0] || fuel[1] !== held.fuel[1]) fuelSeen.push(show(fuel));
          readings.push(num(obj(reply['app'], 'metering app')['ns_per_fuel'], 'metering app.ns_per_fuel'));
        }
        return { value: median(readings), count: readings.length };
      }));
    }
    expect(fuelSeen, `the metering benchmark and its twin are charged the fuel the record holds, ${show(held.fuel)}`).toEqual([]);
    await judged(ctx, `${METERING} the metering benchmark in the app, against the record's ${held.app} (${held.model}) × ${1 + MARGIN}`, held.app * (1 + MARGIN), runs);
  // deadline: six runs of at least three metering readings, each a fraction of a second, end within minutes
  }, TEST_MS);

  it(`${METERING} the metering benchmark's ns per fuel unit in headless Chrome reads within its 50% margin of the record, judged by judgeLimit on five runs`, async (ctx) => {
    const l = running();
    const b = await bench();
    const about = await l.call({ call: 'about' });
    const held = record(about, b.fingerprint()['model']);
    const source = str((await l.call({ call: 'web_runner' }))['source'], 'web_runner source');
    const metering = await l.call({ call: 'metering' });
    expect(metering['ok'], `metering answers: ${show(metering)}`).toBe(true);
    const web = obj(metering['web'], 'metering web');
    const fuel = arr(metering['fuel'], 'metering fuel').map((f) => num(f, 'metering fuel'));
    expect(fuel, 'the metering benchmark and its twin are charged the fuel the record holds').toEqual(held.fuel);
    const page = await chromeRuns(b, source, { bench: web['bench'] ?? null, twin: web['twin'] ?? null }, num(metering['steps'], 'metering steps'), [held.fuel[0], held.fuel[1]]);
    console.log(`${METERING} headless Chrome: ${page.userAgent}`);
    expect(page.fuelSeen, `the web runner charges each bake the app's fuel, ${show(held.fuel)}`).toEqual([]);
    await judged(ctx, `${METERING} the metering benchmark in headless Chrome, against the record's ${held.web} (${held.model}) × ${1 + MARGIN}`, held.web * (1 + MARGIN), page.runs);
  // deadline: Chrome's start and six runs of at least three bake pairs end within minutes
  }, TEST_MS);
});
