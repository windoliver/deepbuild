import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PINNED_LOAD, SIZE, STAND_IN, SUBJECT, Streamed, benchmark, brief, buildRelease, docId, frameFillingDoc, hasReadings, kernelLoad, median,
  oneMinuteLoad, pinLoad, renderBack, snapshotsOf, type JsonObject,
} from './helpers.ts';

const ID = '#2513.ea6f22ea';
const LIMIT_MS = 20;
const RUNS = 5;
const ROUNDS = 20;
const [ON, OFF] = [docId(1), docId(2)];
const onDoc = frameFillingDoc(SUBJECT);
const offDoc = frameFillingDoc(STAND_IN);

const shownIdle = (idle: readonly (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} the readings' added time on a render-back of the frame-filling subject at 1936 × 1584`, () => {
  it(`${ID} with the frame-filling subject, the readings add under 20 ms to a render-back at 1936 × 1584, on against off in one release deep-show, judged by judgeLimit on each run's idle cores`, async (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: a render-back of a 3D revision draws on macOS's Metal device and is timed on a reference Mac; this is ${process.platform}`);
    const realAtStart = kernelLoad();
    pinLoad();
    const b = await benchmark();
    const machine = b.fingerprint();
    const cores = cpus().length;
    const fit = b.judgeLimit({
      limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine,
      loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
      idle: Array.from({ length: RUNS }, () => cores * 1000),
    });
    if (fit.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: this machine can't judge a budget (the judge on five zero runs with every core idle reads ${fit.status}: ${fit.reason ?? ''})`);

    const dir = mkdtempSync(join(tmpdir(), 'deep-2513-redraft-'));
    try {
      const built = buildRelease(dir);
      expect(built.error, 'deep-show builds for release').toBe('');
      const evidence = join(dir, 'evidence');
      mkdirSync(evidence);
      const s = new Streamed(built.path);
      try {
        const once = async (doc: string, document: JsonObject): Promise<{ reply: JsonObject | undefined; ms: number }> => {
          const sent = await s.send(renderBack(evidence, doc, document));
          return { reply: sent.replies[0], ms: sent.ms };
        };

        const [on, off] = [await once(ON, onDoc), await once(OFF, offDoc)];
        const onSnaps = snapshotsOf(on.reply, 'the render-back keeping the frame-filling subject');
        const offSnaps = snapshotsOf(off.reply, 'the render-back keeping the invisible stand-in');
        expect(onSnaps.map((x) => [x['w'], x['h']]), 'the render-back keeping the subject returns one snapshot of 1936 × 1584 px').toEqual([[SIZE[0], SIZE[1]]]);
        expect(offSnaps.map((x) => [x['w'], x['h']]), 'the render-back keeping the stand-in returns one snapshot of 1936 × 1584 px').toEqual([[SIZE[0], SIZE[1]]]);
        const [onSnap, offSnap] = [onSnaps[0]!, offSnaps[0]!];
        expect(hasReadings(onSnap), `the render-back keeping the subject carries the readings: ${brief(onSnap, 600)}`).toBe(true);
        expect(hasReadings(offSnap), `the render-back keeping the stand-in, which shows no px, carries none: ${brief(offSnap, 600)}`).toBe(false);
        expect(onSnap['sha256'], 'both render-backs draw the same picture, so they differ by the readings alone').toBe(offSnap['sha256']);

        const added = async (): Promise<number> => {
          const [ons, offs]: [number[], number[]] = [[], []];
          for (let k = 0; k < ROUNDS; k++) {
            const pair = k % 2 === 0 ? [true, false] : [false, true];
            for (const reading of pair) {
              const t = await once(reading ? ON : OFF, reading ? onDoc : offDoc);
              snapshotsOf(t.reply, reading ? 'a timed render-back keeping the subject' : 'a timed render-back keeping the stand-in');
              (reading ? ons : offs).push(t.ms);
            }
          }
          return Math.max(0, median(ons) - median(offs));
        };

        await added();
        const runs: number[] = [];
        const loads: { start: number; end: number }[] = [];
        const idle: (number | null)[] = [];
        for (let r = 0; r < RUNS; r++) {
          const start = oneMinuteLoad();
          const mark = b.idleMark();
          runs.push(await added());
          idle.push(b.idleSince(mark));
          loads.push({ start, end: oneMinuteLoad() });
        }
        const v = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
        const told = `the readings' added time at 1936 × 1584, five runs of ${ROUNDS} rounds (ms): ${runs.map((x) => x.toFixed(3)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${shownIdle(idle)} of ${cores}; the one-minute load pinned at ${PINNED_LOAD} (the kernel's read ${realAtStart.toFixed(1)} at the start, ${kernelLoad().toFixed(1)} now): ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
        console.log(`PROOF #2513 ${told}`);
        expect(v.status, told).not.toBe('FAIL');
        if (v.status === 'PASS') return;
        if (idle.every((c) => c !== null && c >= 1000)) {
          expect(v.status, `on a fit reference Mac with a core or more idle over every run, the judge decides by the idle cores, not the one-minute load: ${told}`).toBe('PASS');
        }
        return ctx.skip(`INCONCLUSIVE: ${told}`);
      } finally {
        s.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  // deadline: a warm release build (12 minutes at most) and 242 render-backs of about 0.1 s each, inside the lane's 20-minute cap
  }, 960_000);
});
