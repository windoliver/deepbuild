import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import {
  CORES, Pool, RUNS, TAG, bake, bench, coreIdle, crawler, fitReference, judge, pinned, plugin, reading, releaseBin, timed, told,
  type CheckResult, type Obj, type Timed, type Verdict,
} from './helpers.ts';

const CRAWLER_S = 300;
const LEGAL_S = 60;
const REACH_S = 1;
const FLOORS = 200;
const STEPS = 4000;

function settle(verdicts: Verdict[], fit: boolean, skip: (note: string) => void): void {
  for (const v of verdicts) {
    expect(pinned(v), `the one-minute load the judge could read is pinned above the ${CORES} cores: ${reading(v)}`).toBe(true);
    expect(v.judged.status, `${TAG} ${reading(v)}`).not.toBe('FAIL');
    expect(v.judged.status, `${TAG} ${reading(v)}`).not.toBe('BLOCKED');
  }
  const open = verdicts.filter((v) => v.judged.status !== 'PASS');
  for (const v of open.filter((o) => fit && coreIdle(o))) {
    expect(v.judged.status, `${TAG} on a fit reference Mac with every run leaving a core or more idle, the judge reads ${v.judged.status}, not PASS, so it read the load: ${reading(v)}`).toBe('PASS');
  }
  if (open.length) skip(`INCONCLUSIVE: ${open.map(reading).join('; ')}`);
}

describe("#556.eb50d272 the playtest plug-in's budgets on the reference Mac", () => {
  it("#556.eb50d272 the clean crawler's 80 runs of 4,000 steps and their replays finish under 5 minutes on two replicas, rules.legal over them adds under 1 minute, and the crawler with no play interface does no work its own logic doesn't", async (ctx) => {
    const drive = releaseBin('deep-drive', 'deep-replica');
    const logic = releaseBin('deep-logic', 'deep-logic');
    const b = await bench();
    const c = crawler();
    const pool = await Pool.open(2, drive);

    const bare = await pool.call({ call: 'play', piece: c.piece, assets: c.assets, seed: c.piece['seed'], span: { steps: 600 }, values: [], frames: [] });
    expect(bare['ok'], `the crawler plays with no play interface and no bot: ${JSON.stringify(bare['error'] ?? null)}`).toBe(true);
    const played = ((bare['fuel'] as Record<string, number[]> | undefined)?.['crawler']) ?? [];
    const baked = bake(logic, { call: 'bake', piece: { ...c.piece, assets: c.assets }, track: [], steps: bare['steps'] });
    const own = ((baked['steps'] as { items?: Record<string, { fuel?: number }> }[] | undefined) ?? []).map((s) => s.items?.['crawler']?.fuel);
    expect(played.length, 'the replica meters the crawler\'s fuel at every step').toBeGreaterThan(0);
    expect(own.length, `deep-logic's own bake of the crawler covers the same ${played.length} steps`).toBe(played.length);
    const extra = played.flatMap((f, k) => (f === own[k] ? [] : [`step ${k}: ${f} played, ${String(own[k])} baked`]));
    expect(extra, 'a piece with no play interface gains no work per frame: every step\'s fuel equals the logic module\'s own').toEqual([]);

    const { checks, lockPlay } = await plugin((_piece, run) => pool.play(c, run));
    const input: Obj = { piece: 'crawler@1', play: lockPlay(c.play), ...c.playtest, piece_seed: 'run' };
    const runs = Number(c.playtest['runs']) * (c.playtest['bots'] as unknown[]).length;
    expect(runs, 'the clean fixture\'s playtest is 4 bots of 20 runs').toBe(80);
    expect(c.playtest['span'], 'each run is 4,000 steps').toEqual({ steps: STEPS });

    const once = async (): Promise<{ crawler: Timed; legal: Timed }> => {
      pool.counted = { plays: 0, bots: 0, replays: 0, spans: [] };
      const got: { ran?: CheckResult; legal?: CheckResult } = {};
      const crawlerRun = await timed(async () => {
        const at = performance.now();
        got.ran = await checks.get('playtest')!({ play: input });
        return (performance.now() - at) / 1000;
      }, b);
      expect(got.ran!.testsRun, `the playtest counts its 80 runs: ${told(got.ran!)}`).toBe(80);
      expect(pool.counted.bots, 'the replicas played 80 runs by their bots').toBe(80);
      expect(new Set(pool.counted.spans), 'each run played 4,000 steps').toEqual(new Set([JSON.stringify({ steps: STEPS })]));
      expect(pool.counted.replays, 'each of the 80 runs was replayed from its track').toBeGreaterThanOrEqual(80);
      expect(got.ran!.failures.filter((f) => f.message.startsWith('playtest.replay')), 'every replay reaches its run\'s hashes').toEqual([]);
      const legalRun = await timed(async () => {
        const at = performance.now();
        got.legal = await checks.get('rules.legal')!({ legal: { playtest: 'crawler', seed: 556 }, play: input });
        return (performance.now() - at) / 1000;
      }, b);
      expect(got.legal!.testsRun, `rules.legal reads the 80 runs: ${told(got.legal!)}`).toBe(80);
      return { crawler: crawlerRun, legal: legalRun };
    };

    await once();
    const crawlerRuns: Timed[] = [];
    const legalRuns: Timed[] = [];
    for (let n = 0; n < RUNS; n++) {
      const r = await once();
      crawlerRuns.push(r.crawler);
      legalRuns.push(r.legal);
    }
    const fingerprint = b.fingerprint();
    const fit = await fitReference(b, fingerprint);
    const verdicts = [
      judge(b, 'the clean crawler\'s 80 runs of 4,000 steps and their replays on two replicas', CRAWLER_S, crawlerRuns, fingerprint),
      judge(b, 'rules.legal over the 80 runs', LEGAL_S, legalRuns, fingerprint),
    ];
    for (const v of verdicts) console.log(`${TAG} ${reading(v)}`);
    settle(verdicts, fit, (note) => ctx.skip(note));
  }, 4 * 60 * 60 * 1000); // deadline: a warm-up and five readings of up to 6 minutes each, longer when over budget

  it('#556.eb50d272 grid.reach over 200 recorded floors of the clean crawler takes under 1 s', async (ctx) => {
    const drive = releaseBin('deep-drive', 'deep-replica');
    const b = await bench();
    const c = crawler();
    const pool = await Pool.open(2, drive);
    const recorded = new Map<string, string>();
    let replaying = false;
    let misses = 0;
    const { checks, lockPlay } = await plugin(async (piece, run) => {
      const key = JSON.stringify([piece, run]);
      const kept = recorded.get(key);
      if (replaying && kept !== undefined) return JSON.parse(kept) as Obj;
      if (replaying) misses++;
      const reply = await pool.play(c, run);
      recorded.set(key, JSON.stringify(reply));
      return reply;
    });
    const input: Obj = { piece: 'crawler@1', play: lockPlay(c.play), bots: [c.descender], runs: FLOORS, seed: 556, span: { steps: 2 }, goals: [], piece_seed: 'run' };
    const spec: Obj = { reach: { playtest: 'crawler', goals: ['exit'], every: ['open'], depths: [1] }, play: input };
    const check = async (): Promise<CheckResult> => {
      const r = await checks.get('grid.reach')!(spec);
      expect(r.outcome, `grid.reach passes the clean crawler's floors: ${told(r)}`).toBe('passed');
      expect(r.reach?.floors.length, `grid.reach records ${FLOORS} floors, one a run`).toBe(FLOORS);
      expect(r.reach?.coverage['1'], `grid.reach counts ${FLOORS} runs at depth 1`).toBe(FLOORS);
      return r;
    };

    await check();
    replaying = true;
    const at = performance.now();
    await check();
    const one = performance.now() - at;
    const repeat = Math.min(500, Math.max(3, Math.ceil(500 / Math.max(one, 1))));
    const run = async (): Promise<Timed> => timed(async () => {
      const t0 = performance.now();
      for (let k = 0; k < repeat; k++) await check();
      return (performance.now() - t0) / repeat / 1000;
    }, b);

    await run();
    const runs: Timed[] = [];
    for (let n = 0; n < RUNS; n++) runs.push(await run());
    const fingerprint = b.fingerprint();
    const fit = await fitReference(b, fingerprint);
    const verdict = judge(b, `grid.reach over ${FLOORS} recorded floors (each run ${repeat} checks, divided; ${misses} plays missed the record)`, REACH_S, runs, fingerprint);
    console.log(`${TAG} ${reading(verdict)}`);
    settle([verdict], fit, (note) => ctx.skip(note));
  }, 60 * 60 * 1000); // deadline: 200 plays of 2 steps and six readings of repeated checks over recorded floors
});
