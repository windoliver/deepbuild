import { mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  STAND_IN, SUBJECT, Streamed, brief, cardDoc, docId, lightOf, loadBench, median, oneSnapshot, releaseShow, scenarioOf,
  type JsonObject, type Load,
} from './helpers.ts';

const LIMIT_MS = 20;
const RUNS = 5;
const ROUNDS = 20;
const CORES = os.cpus().length;
const PINNED = 2 * CORES + 1;
const realLoad = os.loadavg;
(os as unknown as { loadavg: () => number[] }).loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

const ZEROS = [0, 0, 0, 0, 0];
const UNLOADED: Load[] = ZEROS.map(() => ({ start: 0, end: 0 }));
const ALL_IDLE = ZEROS.map(() => CORES * 1000);
const load = (): number => os.loadavg()[0]!;
const proof = (label: string, value: unknown): void => { console.log(`PROOF #1939 ${label}: ${JSON.stringify(value)}`); };

const [ON, OFF] = [docId(11), docId(12)];
const onDoc = cardDoc(SUBJECT);
const offDoc = cardDoc(STAND_IN);

test('#1939.9c67dc55 the readings add under 20 ms to a render-back at 1936 × 1584 on the reference Mac: the release deep-show renders back the kept card with its readings and the kept hidden stand-in without, one picture, five runs after a warm-up judged by judgeLimit on the idle cores of each run', async (ctx) => {
  const bench = await loadBench();
  const before = bench.judgeLimit({ limit: 1, runs: ZEROS, fingerprint: bench.fingerprint(), loads: UNLOADED, idle: ALL_IDLE });
  if (before.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: the readings' added time is judged only on a fit reference Mac: ${before.reason ?? before.status}`);

  const dir = mkdtempSync(join(os.tmpdir(), 'deep-1939-redraft-'));
  const runs: number[] = [];
  const raw: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  const realLoads: Load[] = [];
  try {
    const built = releaseShow(dir);
    expect(built.error, 'deep-show builds for release').toBe('');
    const evidence = mkdtempSync(join(dir, 'evidence-'));
    const s = new Streamed(built.path);
    try {
      const once = async (doc: string, document: JsonObject, readings: boolean): Promise<{ ms: number; sha: string; snapshot: JsonObject }> => {
        const what = readings ? 'the render-back keeping the card' : 'the render-back keeping the hidden stand-in';
        const sent = await s.send(scenarioOf(evidence, doc, document));
        const snapshot = oneSnapshot(sent.replies[0], what);
        expect(lightOf(snapshot) !== null, `${what} ${readings ? 'carries' : 'carries no'} readings: ${brief(snapshot, 600)}`).toBe(readings);
        return { ms: sent.ms, sha: String(snapshot['sha256']), snapshot };
      };

      const on = await once(ON, onDoc, true);
      const off = await once(OFF, offDoc, false);
      proof('the render-backs at 1936 × 1584, with and without the readings', { on: on.snapshot, off: off.snapshot });
      expect(on.sha, 'on and off draw one picture, so their render-backs differ by the readings alone').toBe(off.sha);

      const added = async (): Promise<number> => {
        const diffs: number[] = [];
        for (let k = 0; k < ROUNDS; k++) {
          if (k % 2 === 0) {
            const a = await once(ON, onDoc, true);
            const b = await once(OFF, offDoc, false);
            diffs.push(a.ms - b.ms);
          } else {
            const b = await once(OFF, offDoc, false);
            const a = await once(ON, onDoc, true);
            diffs.push(a.ms - b.ms);
          }
        }
        return median(diffs);
      };

      await added();
      for (let r = 0; r < RUNS; r++) {
        const start = load();
        const realStart = realLoad()[0]!;
        const mark = bench.idleMark();
        const value = await added();
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: load() });
        realLoads.push({ start: realStart, end: realLoad()[0]! });
        raw.push(value);
        runs.push(Math.max(0, value));
      }
    } finally {
      s.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const machine = bench.fingerprint();
  const v = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const fit = bench.judgeLimit({ limit: 1, runs: ZEROS, fingerprint: machine, loads: UNLOADED, idle });
  const shown = `runs ${raw.map((x) => x.toFixed(3)).join(', ')} ms added (median of ${ROUNDS} paired rounds each), cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, the load the judge was given ${PINNED} on ${CORES} cores, the machine's own one-minute loads ${realLoads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}`;
  proof('the readings\' added time at 1936 × 1584', { verdict: v, fit, runs: raw, idle, judgedLoads: loads, machineLoads: realLoads, machine });
  expect(v.status, `the readings add under ${LIMIT_MS} ms to a render-back at 1936 × 1584: ${v.status} ${v.reason ?? ''}; ${shown}`).not.toBe('FAIL');
  if (v.status === 'PASS') return;
  if (fit.status === 'PASS') expect(v.status, `on a fit reference Mac with a core or more idle over every run the judge decides, so INCONCLUSIVE means it read the load: ${v.reason ?? ''}; ${shown}`).toBe('PASS');
  return ctx.skip(`INCONCLUSIVE: ${v.reason ?? v.status}; ${fit.reason ?? ''}; ${shown}`);
},
// deadline: a cold release build of deep-show (up to 15 minutes) and about 250 render-backs fail here instead of holding the lane
1_140_000);
