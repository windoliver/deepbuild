import { existsSync, readFileSync, rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CLIP_RATE, CLIP_S, CORES, DOC, FLICKS, GIF_SCALE, HOUR_STEPS, MIB, PINNED, PINNED_LOAD, PLAY_S, RATE, SIZE, Show, UNLOADED,
  bench, fitReference, fixture, loadTrack, present, pressKey, readCards, readGif, releaseShow, repliesOf, scenario, scriptedTrack,
  shown, shownReadings, tempDir, timedRun, type Bench, type JsonObject, type JsonValue, type Reading,
} from './helpers.ts';

const CLIP_LIMIT_MS = 3000;
const TRACK_LIMIT_BYTES = 8 * MIB;
const RUNS = 5;
const lengthOf = (v: JsonValue | undefined): number | null => (Array.isArray(v) ? v.length : null);

function judgeReadsIdle(b: Bench): { status: string; reason: string } {
  const v = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: fitReference(b), loads: PINNED, idle: [2000, 2000, 2000, 2000, 2000] });
  return { status: v.status, reason: v.reason ?? '' };
}
function machineFit(b: Bench, fingerprint: Record<string, unknown>): { status: string; reason: string } {
  const v = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: UNLOADED, idle: [0, 1, 2, 3, 4].map(() => CORES * 1000) });
  return { status: v.status, reason: v.reason ?? '' };
}

describe('#1250 budgets on the reference Mac, judged on each run\'s idle cores (#4609)', () => {
  it('#1250.7b1c7063 a 10 s clip of the 256 x 192 indexed fixture is written within 3 s of the key: Save clip pressed after 40 s of a scripted play writes its 300-frame GIF, timed from the key to the written card, in five runs after a warm-up', async (ctx) => {
    const b = await bench();
    const guard = judgeReadsIdle(b);
    expect(guard.status, `the judge decides by each run's idle cores: on a fit reference Mac with two cores idle in every run it passes, beside a one-minute load pinned at ${PINNED_LOAD}, above this machine's ${CORES} cores: ${guard.reason}`).toBe('PASS');
    const fit = machineFit(b, b.fingerprint());
    if (fit.status !== 'PASS') ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${fit.reason}`);

    const fx = fixture();
    const play = scriptedTrack(PLAY_S * RATE);
    const now = PLAY_S * FLICKS;
    const show = new Show(releaseShow());
    const readings: Reading[] = [];
    try {
      for (let k = 0; k <= RUNS; k++) {
        const state = tempDir();
        const reading = await timedRun(b, async () => {
          const plain = await show.ask(scenario(fx, state, [present(fx), loadTrack(play), readCards(now)]));
          const keyed = await show.ask(scenario(fx, state, [present(fx), loadTrack(play), pressKey(now)]));
          const [shownA, loadedA, cards] = repliesOf(plain.reply);
          const [shownB, loadedB, clipped] = repliesOf(keyed.reply);
          expect(plain.reply['ok'], `the play without the key is answered: ${shown(plain.reply)}`).toBe(true);
          expect(keyed.reply['ok'], `the play with the key is answered: ${shown(keyed.reply)}`).toBe(true);
          for (const [what, r] of [['without the key', shownA], ['with the key', shownB]] as const) {
            expect(r?.['outcome'], `the fixture is presented ${what}: ${shown(r)}`).toBe('presented');
          }
          for (const [what, r] of [['without the key', loadedA], ['with the key', loadedB]] as const) {
            expect(lengthOf(r?.['track']), `the scripted play's ${play.length} entries are on the track ${what}: ${shown(r)}`).toBe(play.length);
          }
          expect(cards?.['clips'], `nothing was saved without the key: ${shown(cards)}`).toEqual([]);
          const card = (clipped?.['clip'] ?? null) as JsonObject | null;
          expect(card?.['outcome'], `Save clip wrote its clip: ${shown(clipped)}`).toBe('written');
          expect(card?.['format'], 'an indexed look\'s clip is a GIF').toBe('gif');
          expect(card?.['range'], `the clip is the last ${CLIP_S} s of the play`).toEqual([(PLAY_S - CLIP_S) * FLICKS, PLAY_S * FLICKS]);
          const file = String(card?.['file'] ?? '');
          expect(existsSync(file), `the clip is a file: ${file}`).toBe(true);
          expect(file, 'in the piece\'s exports folder').toContain(DOC);
          const gif = readGif(readFileSync(file));
          expect(gif, `the clip is a GIF of ${CLIP_S * CLIP_RATE} frames at ${SIZE[0] * GIF_SCALE} x ${SIZE[1] * GIF_SCALE}`).toEqual({ width: SIZE[0] * GIF_SCALE, height: SIZE[1] * GIF_SCALE, frames: CLIP_S * CLIP_RATE });
          rmSync(file, { force: true });
          return { value: Math.max(0, keyed.ms - plain.ms), shown: `${keyed.ms.toFixed(0)} ms with the key, ${plain.ms.toFixed(0)} ms without` };
        });
        if (k > 0) readings.push(reading);
      }
    } finally {
      await show.close();
    }

    const fingerprint = b.fingerprint();
    const verdict = b.judgeLimit({ limit: CLIP_LIMIT_MS, runs: readings.map((r) => r.value), fingerprint, loads: readings.map((r) => r.load), idle: readings.map((r) => r.idle) });
    const said = `Save clip to written, ms: ${shownReadings(readings, 'ms')}`;
    console.log(`${said}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
    if (verdict.status === 'INCONCLUSIVE') {
      const judgeable = machineFit(b, fingerprint).status === 'PASS' && readings.every((r) => r.idle !== null && r.idle >= 1000);
      if (!judgeable) ctx.skip(`INCONCLUSIVE: ${verdict.reason ?? ''}; ${said}`);
      expect(verdict.status, `on a fit reference Mac with a core or more idle in every run the clip budget is decided, never set aside by the one-minute load pinned at ${PINNED_LOAD}: ${verdict.reason ?? ''}; ${said}`).toBe('PASS');
    }
    expect(verdict.status, `a 10 s clip is written within ${CLIP_LIMIT_MS} ms of the key in each of five runs: ${verdict.reason ?? ''}; ${said}`).toBe('PASS');
  }, 600_000); // deadline: six pairs of 40 s plays after the build, each clip drawn on the GPU and written as a GIF

  it('#1250.7b1c7063 keeping the input track of a 60-minute play costs under 8 MiB: a scripted play of the fixture with an entry every step, 216,000 entries, loaded whole, holds under 8 MiB by the app\'s count, in five runs after a warm-up', async (ctx) => {
    const b = await bench();
    const guard = judgeReadsIdle(b);
    expect(guard.status, `the judge decides by each run's idle cores: on a fit reference Mac with two cores idle in every run it passes, beside a one-minute load pinned at ${PINNED_LOAD}, above this machine's ${CORES} cores: ${guard.reason}`).toBe('PASS');
    const fit = machineFit(b, b.fingerprint());
    if (fit.status !== 'PASS') ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${fit.reason}`);

    const fx = fixture();
    const hour = scriptedTrack(HOUR_STEPS);
    const show = new Show(releaseShow());
    const readings: Reading[] = [];
    try {
      for (let k = 0; k <= RUNS; k++) {
        const state = tempDir();
        const reading = await timedRun(b, async () => {
          const answer = await show.ask(scenario(fx, state, [present(fx), loadTrack(hour)]));
          const [presented, track] = repliesOf(answer.reply);
          expect(answer.reply['ok'], `the hour's track is answered: ${shown(answer.reply)}`).toBe(true);
          expect(presented?.['outcome'], `the fixture is presented: ${shown(presented)}`).toBe('presented');
          expect(lengthOf(track?.['track']), `all ${HOUR_STEPS} entries of the hour are kept: ${shown(track)}`).toBe(HOUR_STEPS);
          const kept = track?.['kept_bytes'];
          expect(typeof kept === 'number' && Number.isSafeInteger(kept) && kept > 0, `the app counts the bytes it keeps for the track: ${shown(kept)}`).toBe(true);
          return { value: Number(kept), shown: `${(Number(kept) / MIB).toFixed(2)} MiB` };
        });
        if (k > 0) readings.push(reading);
      }
    } finally {
      await show.close();
    }

    const fingerprint = b.fingerprint();
    const verdict = b.judgeLimit({ limit: TRACK_LIMIT_BYTES, runs: readings.map((r) => r.value), fingerprint, loads: readings.map((r) => r.load), idle: readings.map((r) => r.idle) });
    const said = `the hour's track kept, bytes: ${shownReadings(readings, 'bytes')}`;
    console.log(`${said}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
    if (verdict.status === 'INCONCLUSIVE') {
      const judgeable = machineFit(b, fingerprint).status === 'PASS' && readings.every((r) => r.idle !== null && r.idle >= 1000);
      if (!judgeable) ctx.skip(`INCONCLUSIVE: ${verdict.reason ?? ''}; ${said}`);
      expect(verdict.status, `on a fit reference Mac with a core or more idle in every run the track budget is decided, never set aside by the one-minute load pinned at ${PINNED_LOAD}: ${verdict.reason ?? ''}; ${said}`).toBe('PASS');
    }
    expect(verdict.status, `the track of a 60-minute play is kept in under ${TRACK_LIMIT_BYTES} bytes in each of five runs: ${verdict.reason ?? ''}; ${said}`).toBe('PASS');
  }, 600_000); // deadline: six loads of an hour's track after the build, each answered with its 216,000 entries
});
