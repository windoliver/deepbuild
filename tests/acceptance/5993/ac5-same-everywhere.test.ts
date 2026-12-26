import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LINUX_ARM, matchFailures } from '../2012/helpers.ts';
import { AC, COLUMNS, HINGE, ROWS, SPEED, relaunchAt, repairAt } from './fixtures.ts';
import {
  TIMEOUT, ask, bakeCall, deepest, dentedRun, every, givenOf, givesOf, goldenCall, hashesOf, inconclusive, none, obj, offsetsOf, prebuild, seconds, seekCall,
  seekDiffers, show, undented, useTemp, verifyCall, type JsonObject,
} from './helpers.ts';

prebuild();
const temp = useTemp();

const COUNT = COLUMNS * ROWS;
const STEPS = 960;
const LAUNCHES = [relaunchAt(240), relaunchAt(720)];
const TRACK = [LAUNCHES[0]!, repairAt(600), LAUNCHES[1]!];
const SEEKS = [100, 190, 430, 670, 910];
const CHECKPOINTS = every(60, STEPS, 60);
const SPARK_REPLY = 'DEEP_5993_SPARK_GOLDEN_VERIFY';
const wholeRun = () => dentedRun({ speed: SPEED, latched: true }, undented({ speed: SPEED, latched: true }, STEPS, LAUNCHES).seat, STEPS, TRACK);

describe(`${AC[5]} one run with dents, a repair and a give is the same on both machines and under every seek`, () => {
  it(`${AC[5]} seeks to ${SEEKS.map(seconds).join(', ')} equal playing by every offset, the latch and the full-state hash`, () => {
    const store = temp();
    const run = wholeRun();
    const [played, ...sought] = ask([bakeCall(run, SEEKS, { store }), ...SEEKS.map((to) => seekCall(run, store, to))]);
    const what = 'the run with dents, a repair and a give';
    const straight = { hashes: hashesOf(played, what), offsets: offsetsOf(played, SEEKS, COUNT, what), given: givenOf(played, STEPS + 1, what) };
    const gives = givesOf(played!, what);
    expect(gives.map((g) => g.a), 'the latch gives once').toEqual([HINGE]);
    expect(gives[0]!.step > SEEKS[0]! && gives[0]!.step < SEEKS[1]!, `it gives between the first two seeks: ${show(gives[0]!.raw)}`).toBe(true);
    expect(SEEKS.map((k) => deepest(straight.offsets.get(k)!) > 0.05), 'the car is dented at every seek but the one after the repair').toEqual([true, true, true, false, true]);
    none(sought.flatMap((reply, k) => seekDiffers(straight, reply, SEEKS[k]!, COUNT)), 'the seeks against playing');
  }, TIMEOUT);

  it(`${AC[5]} its golden recorded on the reference Mac and its offsets at every checkpoint match on Spark; INCONCLUSIVE (cross-machine) until Spark has replied`, () => {
    if (process.platform !== 'darwin') inconclusive(`the run's golden is recorded on the reference Mac; this is ${process.platform}`);
    const run = wholeRun();
    const offsetsCall = bakeCall(run, CHECKPOINTS);
    const [recorded, here] = ask([goldenCall(run, temp(), LINUX_ARM), offsetsCall]);
    const golden = obj(recorded?.['golden'], `the golden: ${show(recorded)}`);
    expect(obj(golden['machine'], 'the golden: machine')['os'], 'the golden is recorded on macOS').toBe('macos');
    const proof = join(tmpdir(), 'deep-5993-proof');
    mkdirSync(proof, { recursive: true });
    writeFileSync(join(proof, 'crash.verify.jsonl'), `${[verifyCall(run, golden), offsetsCall].map((c) => JSON.stringify(c)).join('\n')}\n`);
    const file = process.env[SPARK_REPLY];
    if (!file) inconclusive(`(cross-machine) Spark has not replayed the run: ${SPARK_REPLY} names no file holding deep-physics' two reply lines there to the two calls kept in <tmp>/deep-5993-proof/crash.verify.jsonl`);
    const replies = readFileSync(file!, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
    expect(replies.length, 'Spark answers both calls').toBe(2);
    none(matchFailures(replies[0]!, golden, { target: LINUX_ARM, arch: 'aarch64', os: 'linux', machines: 'different' }, 'Spark\'s replay'), 'the golden matches on Spark step for step');
    const [mac, spark] = [offsetsOf(here, CHECKPOINTS, COUNT, 'the reference Mac'), offsetsOf(replies[1], CHECKPOINTS, COUNT, 'Spark')];
    none(CHECKPOINTS.filter((k) => JSON.stringify(mac.get(k)) !== JSON.stringify(spark.get(k))).map((k) => `the offsets at the checkpoint of ${seconds(k)} differ`), 'the offsets at every checkpoint');
  }, TIMEOUT);
});
