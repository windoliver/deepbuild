import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { openRecord } from '../../../../packages/record/src/index.ts';
import type { RecordStore } from '../../../../packages/record/src/index.ts';
import { agentStop, app, claimMade, hook, judge, makeClock, removeRoots, SECOND, seqAt, sessionStart, T0, tempRoot, toolAfter, ulidAt, userAsk } from '../helpers.ts';

afterEach(removeRoots, 120_000);

const FULL = process.env.DEEP_RECORD_FULL === '1';
const REPLAY_EVENTS = FULL ? 1_000_000 : 100_000;
const REPLAY_LIMIT_S = FULL ? 60 : 6;
const REFERENCE_MACS = fileURLToPath(new URL('../../../../crates/deep-show/reference-macs.json', import.meta.url));

const read = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
function referenceMacs(): string[] {
  const listed: unknown = JSON.parse(readFileSync(REFERENCE_MACS, 'utf8'));
  if (!Array.isArray(listed) || !listed.every((m) => typeof m === 'string')) throw new Error(`${REFERENCE_MACS} is not a list of model identifiers`);
  return listed;
}
function environmentProblem(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  let macs: string[];
  try {
    macs = referenceMacs();
  } catch (e) {
    return `cannot read the reference Macs: ${(e as Error).message}`;
  }
  let model: string, batt: string, power: string, therm: string;
  try {
    model = read('sysctl', '-n', 'hw.model');
    batt = read('pmset', '-g', 'batt');
    power = read('pmset', '-g');
    therm = read('pmset', '-g', 'therm');
  } catch (e) {
    return `cannot read the machine: ${(e as Error).message}`;
  }
  if (!macs.includes(model)) return `not a reference Mac (${macs.join(', ')}): this machine is ${model || 'unknown'}`;
  if (!/'AC Power'/.test(batt)) return `not on mains power: ${batt.split('\n')[0]}`;
  const lpm = /^\s*lowpowermode\s+(\d)/m.exec(power);
  if (!lpm) return 'Low Power Mode state unknown (no lowpowermode line in pmset -g)';
  if (lpm[1] !== '0') return 'Low Power Mode is on';
  const limited = [...therm.matchAll(/_Limit\s*=\s*(\d+)/g)].some((m) => Number(m[1]) < 100);
  if (limited || !/No thermal warning level/.test(therm)) return `thermal state not nominal: ${therm.replace(/\s+/g, ' ')}`;
  return null;
}
const problem = environmentProblem();

async function open(): Promise<{ record: RecordStore; clock: ReturnType<typeof makeClock> }> {
  const clock = makeClock();
  const record = await openRecord({ path: `${tempRoot()}/record.db`, now: clock.now });
  return { record, clock };
}
async function fire(record: RecordStore, session: string, from: number, count: number, group: number): Promise<number> {
  const started = performance.now();
  for (let i = 0; i < count; i += group) {
    const batch = [];
    for (let j = i; j < Math.min(count, i + group); j++) {
      const at = from + j;
      batch.push(record.append(hook(session), toolAfter(at, 'read', [`src/${j % 500}.ts`], null, seqAt(at))));
    }
    await Promise.all(batch);
  }
  return performance.now() - started;
}

describe('AC4 writes batch in WAL mode at 5,000 events a second or more', () => {
  it('#14.2094ad3f AC4 20,000 stream events, fired 200 at a time, append at 5,000/s or more on a reference Mac', async (ctx) => {
    if (problem) ctx.skip(`INCONCLUSIVE (reading only): ${problem}`);
    const { record, clock } = await open();
    const S = ulidAt(T0 - SECOND);
    await record.append(hook(S), sessionStart(T0 - SECOND, S));
    await record.append(hook(S), userAsk(T0, 1, 'go'));
    const warm = await fire(record, S, clock.tick(SECOND), 4000, 200);
    console.log(`warm-up: ${(4000 / (warm / 1000)).toFixed(0)} events/s (discarded)`);
    const runs: number[] = [];
    for (let r = 0; r < 5; r++) {
      const ms = await fire(record, S, clock.tick(10 * SECOND), 4000, 200);
      runs.push(4000 / (ms / 1000));
    }
    await record.close();
    judge(ctx, 'AC4 appends per second', runs, 5000, false);
  }, 300_000);
});

describe('AC17 budgets on the reference Mac', () => {
  it('#14.5cc639cf AC17 an awaited stream append takes under 2 ms at p95', async (ctx) => {
    if (problem) ctx.skip(`INCONCLUSIVE (reading only): ${problem}`);
    const { record, clock } = await open();
    const S = ulidAt(T0 - SECOND);
    await record.append(hook(S), sessionStart(T0 - SECOND, S));
    await record.append(hook(S), userAsk(T0, 1, 'go'));
    const p95 = async (count: number): Promise<number> => {
      const samples: number[] = [];
      for (let i = 0; i < count; i++) {
        const at = clock.tick(1);
        const t0 = performance.now();
        await record.append(hook(S), toolAfter(at, 'read', [`src/${i % 500}.ts`], null, seqAt(at)));
        samples.push(performance.now() - t0);
      }
      samples.sort((a, b) => a - b);
      return samples[Math.min(samples.length - 1, Math.ceil(samples.length * 0.95) - 1)]!;
    };
    console.log(`warm-up p95 ${(await p95(2000)).toFixed(3)} ms (discarded)`);
    const runs: number[] = [];
    for (let r = 0; r < 5; r++) runs.push(await p95(2000));
    await record.close();
    judge(ctx, 'AC17 append p95 (ms)', runs, 2);
  }, 300_000);

  it(`#14.5cc639cf AC17 replaying ${REPLAY_EVENTS.toLocaleString('en-US')} events rebuilds every projection in under ${REPLAY_LIMIT_S} s, with working memory under 100 MB${FULL ? '' : ' (scaled by 10; DEEP_RECORD_FULL=1 runs the issue\'s million)'}`, async (ctx) => {
    if (problem) ctx.skip(`INCONCLUSIVE (reading only): ${problem}`);
    const { record, clock } = await open();
    const SESSIONS = 50;
    const perSession = Math.floor(REPLAY_EVENTS / SESSIONS);
    for (let s = 0; s < SESSIONS; s++) {
      const S = ulidAt(clock.tick(SECOND));
      await record.append(hook(S), sessionStart(clock.now(), S));
      await record.append(hook(S), userAsk(clock.tick(SECOND), 1, `part ${s}`));
      await fire(record, S, clock.tick(SECOND), perSession - 4, 500);
      await record.append(hook(S), agentStop(clock.tick(SECOND), S, 1));
      await record.append(app(S), claimMade(clock.tick(1), 'task:01K74FX2B4D6F8H0K2M4P6R8T0', 1));
    }
    const sample = await record.read({ after: 0, limit: 1 });
    expect(sample).toHaveLength(1);
    if (global.gc) global.gc();
    const rssBefore = process.memoryUsage().rss;
    const started = performance.now();
    await record.rebuild();
    const seconds = (performance.now() - started) / 1000;
    const rssGrowthMb = (process.memoryUsage().rss - rssBefore) / 1e6;
    await record.close();
    console.log(`AC17 replay of ${REPLAY_EVENTS} events: ${seconds.toFixed(1)} s; resident set grew ${rssGrowthMb.toFixed(0)} MB`);
    expect(rssGrowthMb, 'the record\'s working memory stays under 100 MB').toBeLessThan(100);
    judge(ctx, `AC17 replay of ${REPLAY_EVENTS} events (s)`, [seconds], REPLAY_LIMIT_S);
  }, 1_800_000);
});
