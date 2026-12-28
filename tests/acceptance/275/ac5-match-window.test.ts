import { describe, expect, it } from 'vitest';
import { budgetRun, hostVerdict, type Budgeted } from '../280/helpers.ts';
import { budgetOf as netBudgetOf, inconclusive, play, referenceMacProblem, sameHashes, trackFailures, trackLines } from '../551/helpers.ts';
import { FULL, useBuilds, useCertificate, useChildren, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import {
  AC, TIMEOUT, bins, exampleOf, fixtureOf, fixturePasses, guideOf, int, none, prebuild, runFixtures, sentencesOf, show, type Example,
} from './helpers.ts';
import { appAndWebArena, arenaDoc, arenaPlays, delayOfNet, netOf, playsFromRecord, rateOfNet } from './match.ts';

prebuild(() => { bins(); });
const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();
const STEPS = 600;
const LIVE_STEPS = 1200;

function statedWindow(ex: Example): number {
  const net = netOf(ex);
  expect(net['players'], 'the arena match seats two').toBe(2);
  const w = int(net['window'], 'match.window');
  expect(w >= 0 && w < 16, `the window the guide states, ${w}, is under 16`).toBe(true);
  return w;
}
const programs = (ex: Example): { name: string; bytes: Buffer; sha: string }[] => [{ name: 'arena', bytes: ex.program.bytes, sha: ex.program.sha }];
const budgetAt = (ex: Example, window: number, what: string): Promise<Budgeted> =>
  budgetRun(builds.show(), temp(), what, { document: arenaDoc(ex, { window }), steps: STEPS, plays: arenaPlays(STEPS), on: ['app', 'web'], programs: [ex.program.bytes] });

describe(`${AC[5]} the arena match at the window the guide states: the largest net.budget passes on app and web`, () => {
  it(`${AC[5]} at the stated window the arena match passes net.budget on app and web and net.rollback, one more fails net.budget naming the host and logic, and at window 0 it passes net.budget's lockstep form`, async () => {
    const ex = exampleOf('arena');
    const w = statedWindow(ex);
    expect(ex.program.sha, 'the served source assembles to the program arena names').toBe(ex.params['program']);
    const text = guideOf();
    expect(sentencesOf(text).some((s) => s.includes('net.budget') && /lockstep/.test(s)), 'a sentence of the guide gives net.budget and lockstep as the reason the window is what net.budget passes').toBe(true);
    const [rounds] = runFixtures([{ fixture: fixtureOf(text, 'arena_match_rounds').raw, assets: [ex.program.bytes] }], 'AC5');
    none(fixturePasses(rounds!, 'arena_match_rounds'), 'the arena match\'s fixture passes');

    const rollback = await play(builds.show(), temp(), `AC5 net.rollback at window ${w}`, {
      document: arenaDoc(ex, { window: w }), steps: STEPS, plays: arenaPlays(STEPS), relay: { seed: 275, ...(w > 0 ? { back: { up_to: w } } : {}) }, check: 'net.rollback', programs: programs(ex) as never,
    });
    expect([rollback.check!.verdict, rollback.check!.failures], `net.rollback passes the arena match at window ${w}: ${show(rollback.check!.raw, 900)}`).toEqual(['PASS', []]);

    const off = referenceMacProblem();
    if (off) inconclusive(`AC5: net.budget's timings count only on a reference Mac (${off})`);
    const at = await budgetAt(ex, w, `AC5 net.budget at window ${w}`);
    none([...hostVerdict(at, 'app', 'PASS', `AC5 window ${w} on app`), ...hostVerdict(at, 'web', 'PASS', `AC5 window ${w} on web`)], `net.budget passes the arena match at window ${w} on app and web`);
    const over = await budgetAt(ex, w + 1, `AC5 net.budget at window ${w + 1}`);
    if (over.check.verdict === 'INCONCLUSIVE') inconclusive(`AC5: net.budget at window ${w + 1} doesn't decide: ${show(over.raw, 600)}`);
    expect(over.check.verdict, `net.budget fails the arena match at window ${w + 1}: ${show(over.raw, 900)}`).toBe('FAIL');
    expect(over.check.failures.some((f) => (f['host'] === 'app' || f['host'] === 'web') && f['module'] === 'logic'), `a failure at window ${w + 1} names its host and the logic module: ${show(over.check.failures, 900)}`).toBe(true);
    const lock = await budgetAt(ex, 0, 'AC5 net.budget at window 0');
    none([...hostVerdict(lock, 'app', 'PASS', 'AC5 window 0 on app'), ...hostVerdict(lock, 'web', 'PASS', 'AC5 window 0 on web')], 'net.budget passes the arena match in lockstep on app and web');
    const lockRuns = netBudgetOf(lock.check, 'AC5 window 0').runs;
    expect([lock.raw['window'], lockRuns.filter((r) => r.windowMs !== 0).length], 'in lockstep net.budget measures one match step with no window').toEqual([0, 0]);
  }, TIMEOUT);

  it(`${AC[5]} the app's copy and headless Chrome's web player play the arena match at the stated window with held-back messages and reach the on-time run's full-state hashes and track`, async () => {
    const ex = exampleOf('arena');
    const w = statedWindow(ex);
    const net = netOf(ex);
    const [rate, delay] = [rateOfNet(net), delayOfNet(net)];
    const script = arenaPlays(LIVE_STEPS)['1']!;
    const { app, web } = await appAndWebArena({ builds, certs, temp, closing, ex, window: w, steps: LIVE_STEPS, plays: script, what: 'AC5 live' });
    const f: string[] = [];
    if (app.player !== 1 || web.player !== 2) f.push(`the app's copy is player ${app.player} and the web player's player ${web.player}, not 1 and 2`);
    if (!app.record || !web.record) { none([...f, 'a copy has no record'], 'AC5 the live arena match'); return; }
    const before = Math.min(app.record.confirmed, web.record.confirmed) + 1;
    if (before < LIVE_STEPS - 3 * Math.max(w, delay)) f.push(`the copies confirmed only ${before} of ${LIVE_STEPS} steps`);
    if (w > 0 && app.rollbacks + web.rollbacks === 0) f.push('neither copy rolled back, so the held-back messages made nothing late');
    const p2 = playsFromRecord(app, 2, before, rate, delay);
    const onTime = await play(builds.show(), temp(), 'AC5 every message on time', {
      document: arenaDoc(ex, { window: w, hash_every: 1 }), steps: LIVE_STEPS, plays: { '1': script, '2': p2 }, programs: programs(ex) as never,
    });
    const [o1, o2] = onTime.copies;
    const margin = before - 2 * Math.max(w, delay);
    f.push(...sameHashes(app, o1!, 'the app\'s copy and the on-time run', margin));
    f.push(...sameHashes(web, o2!, 'the web player\'s copy and the on-time run', margin));
    f.push(...sameHashes(app, web, 'the app\'s copy and the web player\'s', margin));
    const want = trackLines(o1!.record!.track, before, rate);
    f.push(...trackFailures(trackLines(app.record.track, before, rate), want, 'the app\'s record and the on-time run\'s'));
    f.push(...trackFailures(trackLines(web.record.track, before, rate), want, 'the web player\'s record and the on-time run\'s'));
    none(f, `net.rollback's web part: the app and the web player at window ${w} under held-back messages, against every message on time`);
  }, TIMEOUT);
});
