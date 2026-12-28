// #29's queue criteria on the hub's own gate runner, on a controlled clock (README: The surface). Each scenario is the
// issue's, on a real git repository, the real base-commit service, and GateRunner as core.ts builds it.
import { beforeAll, describe, expect, it } from 'vitest';
import { Bench, defCheck, SECOND, T0, type Behavior } from './bench.ts';

const J = 'journey:checkout';
const LONG = { timeout: 300_000 };
/** src/cart.ts at a version: the receipt's total, and a marker the typecheck fails on. */
const cart = (v: string, total = '$18.00', broken = false): string => `// ${v}\nexport const total = '${total}';\n${broken ? 'export const typo: number = BROKEN;\n' : ''}`;
const FILES = { 'src/cart.ts': cart('v0'), 'docs/guide.md': '# Guide\n\nThe cart shows its total.\n', 'package.json': '{ "name": "shop", "private": true }\n' };
const typecheckOf = (ms: number): Behavior => ({ ms, read: ['src/cart.ts'], fails: (f) => f('src/cart.ts').includes('BROKEN') });
const at = (ms: number | undefined): string => (ms === undefined ? 'never' : `${ms / SECOND} s`);

// ---- The four-stop run (AC27, AC29): two check slots, a 10 s fast-lane check and a 300 s journey on one ask; stops at
// 0 s green ending the turn, 60 s green answered "proceed", 120 s sent back on its typecheck, 180 s green ending the turn.
async function fourStops(journeyFailsOnFirst: boolean): Promise<{ b: Bench; claims: string[]; snaps: string[] }> {
  const b = await Bench.open(FILES, {
    typecheck: typecheckOf(10 * SECOND),
    [J]: { ms: 300 * SECOND, read: ['src/cart.ts'], ...(journeyFailsOnFirst ? { fails: (f) => f('src/cart.ts').includes('// v1') } : {}) },
  });
  const checks = [defCheck('typecheck', 10 * SECOND, 1), defCheck(J, 300 * SECOND, 2, { depth: 'journey' })];
  b.prompt();
  b.write('src/cart.ts', cart('v1'));
  const c1 = await b.stop(0, 'ends_turn', checks);
  await b.to(30 * SECOND);
  b.prompt();
  b.write('src/cart.ts', cart('v2'));
  const c2 = await b.stop(60 * SECOND, 'proceed', checks);
  b.write('src/cart.ts', cart('v3', '$18.00', true));
  const c3 = await b.stop(120 * SECOND, 'sent_back', checks);
  b.write('src/cart.ts', cart('v4'));
  const c4 = await b.stop(180 * SECOND, 'ends_turn', checks);
  await b.to(320 * SECOND);
  await b.until(() => b.runs.some((x) => x.check === J && x.claim === c4));
  await b.quiet();
  const claims = [c1, c2, c3, c4];
  return { b, claims, snaps: claims.map((c) => b.snap(c)) };
}

describe('#29.f9217bc4 the four-stop run on a controlled clock: the first journey runs on to 310 s on its own snapshot, the second and third are never queued, the fourth is queued at 190 s and starts at 310 s', LONG, () => {
  let s: Awaited<ReturnType<typeof fourStops>>;
  beforeAll(async () => { s = await fourStops(false); }, 300_000);

  it('the stops are as the issue sets them: the third is sent back on its typecheck, the others green', () => {
    const { b, claims } = s;
    expect(b.standingOf(claims[2]!, 'typecheck')?.result, `the third stop's typecheck must FAIL (${b.shown()})`).toBe('FAIL');
    for (const i of [0, 1, 3]) expect(b.standingOf(claims[i]!, 'typecheck')?.result, `stop ${i + 1}'s typecheck must PASS`).toBe('PASS');
  });

  it("the first snapshot's journey starts at 10 s, runs on through the three later stops and finishes at 310 s, reporting on the first snapshot, labelled as its own", () => {
    const { b, claims, snaps } = s;
    const runs = b.runsOf(J, snaps[0]);
    const where = `snapshot ${b.short(snaps[0]!)} (${b.shown()})`;
    expect(runs.length, `one journey run on the first ${where}`).toBe(1);
    expect(runs[0]!.started, `the journey on the first ${where} must start when its fast-lane check ends, at 10 s`).toBe(10 * SECOND);
    expect(runs[0]!.ended, `the journey on the first ${where} must run on to 310 s, never stopped for a newer snapshot`).toBe(310 * SECOND);
    expect(runs[0]!.claim).toBe(claims[0]);
    expect(b.standingOf(claims[0]!, J)?.result, `the first claim's journey must report the run's PASS on ${where}`).toBe('PASS');
    expect(b.verdictOf(claims[0]!)?.commit, `the first claim's verdict is labelled with its own ${where}`).toBe(snaps[0]);
  });

  it('the second snapshot (answered "proceed") and the third (sent back) are never queued, and no journey runs on them', () => {
    const { b, snaps } = s;
    for (const [i, name] of [[1, 'second'], [2, 'third']] as const) {
      const where = `the ${name} snapshot ${b.short(snaps[i]!)}`;
      expect(b.heldOf(J, snaps[i]).map((e) => `queued at ${at(Number(e.data.held_at) - T0)}`), `${where} must never be queued (${b.shown()})`).toEqual([]);
      expect(b.runsOf(J, snaps[i]).map((x) => `${x.run} at ${at(x.started)}`), `no journey may run on ${where}`).toEqual([]);
    }
  });

  it('the fourth snapshot is queued at 190 s, when its fast-lane check ends, and its journey starts at 310 s', () => {
    const { b, snaps } = s;
    const where = `the fourth snapshot ${b.short(snaps[3]!)} (${b.shown()})`;
    const queued = b.heldOf(J, snaps[3]).map((e) => Number(e.data.held_at) - T0);
    expect(queued, `${where} must be queued at 190 s`).toContain(190 * SECOND);
    const runs = b.runsOf(J, snaps[3]);
    expect(runs.length, `one journey run on ${where}`).toBe(1);
    expect(runs[0]!.started, `the journey on ${where} starts at 310 s`).toBe(310 * SECOND);
  });
});

describe('#29.652fc1f7 a stale result is never delivered as current: the first snapshot\'s journey FAIL at 310 s is recorded on the first claim, which reads stale, while the fourth claim is the newest on its ask and nothing sends it back', LONG, () => {
  let s: Awaited<ReturnType<typeof fourStops>>;
  beforeAll(async () => { s = await fourStops(true); }, 300_000);

  it('the FAIL is recorded on the first claim, labelled with its snapshot, and that claim reads stale', () => {
    const { b, claims, snaps } = s;
    const where = `the first claim ${claims[0]} on ${b.short(snaps[0]!)} (${b.shown()})`;
    const runs = b.runsOf(J, snaps[0]);
    expect(runs.map((x) => `${x.outcome} at ${at(x.ended ?? undefined)}`), `the journey on ${where} fails at 310 s`).toEqual(['failed at 310 s']);
    const standing = b.standingOf(claims[0]!, J);
    expect(standing?.result, `the journey's FAIL is recorded on ${where}`).toBe('FAIL');
    expect(standing?.stale, `${where} reads stale: a newer claim changed the journey's inputs`).toBe(true);
    expect(b.verdictOf(claims[0]!)?.commit).toBe(snaps[0]);
  });

  it('the fourth claim is the newest on its ask, and the stale FAIL is not its result: its journey is still to land, nothing failed to send back', () => {
    const { b, claims, snaps } = s;
    const where = `the fourth claim ${claims[3]} on ${b.short(snaps[3]!)} (${b.shown()})`;
    expect(b.gate.claimsOn(b.task).at(-1), 'the fourth claim is the newest on the ask').toBe(claims[3]);
    expect(b.standingOf(claims[3]!, J)?.result, `the first snapshot's FAIL must not stand as ${where}'s journey result`).toBe('pending');
    expect(b.verdictOf(claims[3]!)?.outcome, `${where} must not read FAIL from a stale run`).not.toBe('FAIL');
    expect(b.gate.slowStanding(claims[3]!).failed, `nothing on ${where} is failed for a send-back`).toEqual([]);
  });
});

describe('#29.922912ad which stops start slow runs: a "proceed" and a send-back on the typecheck or the reproduction check start no journey; a green stop whose reply ends the turn starts one when its fast-lane checks end', LONG, () => {
  const journey = defCheck(J, 300 * SECOND, 2, { depth: 'journey' });
  const open = () => Bench.open(FILES, { typecheck: typecheckOf(3 * SECOND), repro: { ms: 3 * SECOND, read: ['src/cart.ts'], fails: (f) => !f('src/cart.ts').includes('$18.01') }, [J]: { ms: 300 * SECOND, read: ['src/cart.ts'] } });

  it('a green stop answered "proceed", with a slot free, starts no journey', async () => {
    const b = await open();
    b.prompt();
    b.write('src/cart.ts', cart('v1'));
    const c = await b.stop(0, 'proceed', [defCheck('typecheck', 3 * SECOND, 1), journey]);
    await b.to(400 * SECOND);
    expect(b.standingOf(c, 'typecheck')?.result, 'the stop is green').toBe('PASS');
    expect(b.runsOf(J).map((x) => `${x.run} at ${at(x.started)}`), `the stop ${c} answered "proceed" must start no journey (${b.shown()})`).toEqual([]);
    expect(b.heldOf(J).length, `the stop ${c} answered "proceed" must queue no journey (${b.shown()})`).toBe(0);
  }, 300_000);

  it('a stop sent back on its typecheck starts no journey', async () => {
    const b = await open();
    b.prompt();
    b.write('src/cart.ts', cart('v1', '$18.00', true));
    const c = await b.stop(0, 'sent_back', [defCheck('typecheck', 3 * SECOND, 1), journey]);
    await b.to(400 * SECOND);
    expect(b.standingOf(c, 'typecheck')?.result, `the stop's typecheck must FAIL, which sends it back (${b.shown()})`).toBe('FAIL');
    expect(b.runsOf(J).map((x) => `${x.run} at ${at(x.started)}`), `the stop ${c} sent back on its typecheck must start no journey (${b.shown()})`).toEqual([]);
  }, 300_000);

  it('a stop sent back on its reproduction check starts no journey', async () => {
    const b = await open();
    b.prompt();
    b.write('src/cart.ts', cart('v1'));
    const c = await b.stop(0, 'sent_back', [defCheck('typecheck', 3 * SECOND, 1), defCheck('repro', 3 * SECOND, 3, { on_base: 'fails' }), journey]);
    await b.to(400 * SECOND);
    expect(b.standingOf(c, 'repro')?.result, `the stop's reproduction check must FAIL, which sends it back (${b.shown()})`).toBe('FAIL');
    expect(b.runsOf(J).map((x) => `${x.run} at ${at(x.started)}`), `the stop ${c} sent back on its reproduction check must start no journey (${b.shown()})`).toEqual([]);
  }, 300_000);

  it('a green stop whose reply ends the turn starts the journey when its fast-lane checks end, not beside them', async () => {
    const b = await open();
    b.prompt();
    b.write('src/cart.ts', cart('v1'));
    const c = await b.stop(0, 'ends_turn', [defCheck('typecheck', 3 * SECOND, 1), journey]);
    await b.until(() => b.runsOf(J).length > 0);
    const runs = b.runsOf(J);
    expect(runs.map((x) => at(x.started)), `the stop ${c}, green and ending the turn, starts one journey when its typecheck ends at 3 s (${b.shown()})`).toEqual(['3 s']);
  }, 300_000);
});

describe('#29.c990cb51 checks run on the claim\'s snapshot, never the live worktree: a 30 s slow check reports its snapshot\'s result though the agent rewrote src/cart.ts meanwhile; the next claim runs it again and carries the check whose inputs exclude src/cart.ts', LONG, () => {
  let b: Bench;
  let c1: string, c2: string, s1: string, s2: string;
  beforeAll(async () => {
    b = await Bench.open(FILES, {
      docs: { ms: 2 * SECOND, read: ['docs/guide.md'] },
      [J]: { ms: 30 * SECOND, read: ['src/cart.ts'], fails: (f) => f('src/cart.ts').includes('$18.01') },
    });
    const checks = [defCheck('docs', 2 * SECOND, 1), defCheck(J, 30 * SECOND, 2, { depth: 'journey' })];
    b.prompt();
    b.write('src/cart.ts', cart('v1'));
    c1 = await b.stop(0, 'ends_turn', checks);
    // While the journey runs on the first snapshot, a new turn: the agent rewrites src/cart.ts so the check would fail.
    await b.to(10 * SECOND);
    b.prompt();
    b.write('src/cart.ts', cart('v2', '$18.01'));
    await b.to(35 * SECOND);
    c2 = await b.stop(40 * SECOND, 'ends_turn', checks);
    await b.to(120 * SECOND);
    s1 = b.snap(c1);
    s2 = b.snap(c2);
  }, 300_000);

  it("the check's result is the snapshot's: the journey that ran while src/cart.ts was rewritten passes, and the verdict names the snapshot commit", () => {
    const runs = b.runsOf(J, s1);
    const where = `the first claim's journey on ${b.short(s1)} (${b.shown()})`;
    expect(runs.length, where).toBe(1);
    expect(runs[0]!.cwd, `${where} must run in the claim's checkout, not the live worktree`).not.toBe(b.repo);
    expect(b.standingOf(c1, J)?.result, `${where} reads $18.00 on its snapshot and must PASS, never the rewritten file's failure`).toBe('PASS');
    expect(b.verdictOf(c1)?.commit, 'the verdict names the snapshot commit').toBe(s1);
    expect(s2, 'the next stop takes a new snapshot of the rewritten file').not.toBe(s1);
  });

  it("the next stop's claim runs the journey again on its own snapshot, where it reads the rewritten file", () => {
    const runs = b.runsOf(J, s2);
    expect(runs.map((x) => x.outcome), `the journey runs again on the next snapshot ${b.short(s2)} and reads $18.01 (${b.shown()})`).toEqual(['failed']);
    expect(b.standingOf(c2, J)?.result).toBe('FAIL');
  });

  it("the check whose inputs don't include src/cart.ts is carried to the next claim, not run again", () => {
    const docs1 = b.runsOf('docs', s1);
    expect(docs1.length, 'docs ran once on the first snapshot').toBe(1);
    expect(b.runsOf('docs', s2).map((x) => `${x.run} at ${at(x.started)}`), `the check docs reads only docs/guide.md, which ${b.short(s2)} didn't change: it must not run again (${b.shown()})`).toEqual([]);
    expect(b.standingOf(c2, 'docs')?.result, 'docs carries its PASS to the next claim').toBe('PASS');
    expect(b.verdictOf(c2)?.reasons.join('\n') ?? '', `the next claim's verdict says docs carried ${docs1[0]!.run} from the first snapshot`).toContain(docs1[0]!.run);
  });
});

describe("#29.6c04964a a check whose inputs a newer snapshot doesn't change isn't queued again: a 90 s docs check running when a stop changes only src/cart.ts gets no place, and its result becomes the new claim's, marked carried with its run on the earlier snapshot", LONG, () => {
  let b: Bench;
  let c1: string, c2: string, s1: string, s2: string;
  beforeAll(async () => {
    b = await Bench.open(FILES, { typecheck: typecheckOf(3 * SECOND), docs: { ms: 90 * SECOND, read: ['docs/guide.md'] } });
    const checks = [defCheck('typecheck', 3 * SECOND, 1), defCheck('docs', 90 * SECOND, 2, { depth: 'integration' })];
    b.prompt();
    b.write('src/cart.ts', cart('v1'));
    c1 = await b.stop(0, 'ends_turn', checks);
    await b.to(20 * SECOND);
    b.prompt();
    b.write('src/cart.ts', cart('v2', '$18.01'));
    c2 = await b.stop(30 * SECOND, 'ends_turn', checks);
    await b.to(200 * SECOND);
    s1 = b.snap(c1);
    s2 = b.snap(c2);
  }, 300_000);

  it('the docs check is running (3-93 s) when the stop that changes only src/cart.ts comes at 30 s; the stop queues nothing for it, and docs runs once in all', () => {
    const runs = b.runsOf('docs', s1);
    expect(runs.map((x) => `${at(x.started)}-${at(x.ended ?? undefined)}`), `docs runs 3-93 s on ${b.short(s1)}`).toEqual(['3 s-93 s']);
    expect(b.heldOf('docs', s2).map((e) => `queued at ${at(Number(e.data.held_at) - T0)}`), `docs must take no queued place on ${b.short(s2)} (${b.shown()})`).toEqual([]);
    expect(b.runsOf('docs').length, `docs must run once, not twice (${b.shown()})`).toBe(1);
  });

  it("its result becomes the new claim's, marked carried and listing its run on the earlier snapshot", () => {
    const run = b.runsOf('docs', s1)[0]!;
    expect(b.standingOf(c2, 'docs')?.result, `the new claim ${c2} gets docs's result (${b.shown()})`).toBe('PASS');
    const reasons = b.verdictOf(c2)?.reasons.join('\n') ?? '';
    expect(reasons, `the new claim's verdict marks docs carried`).toMatch(/carried/);
    expect(reasons, `the new claim's verdict lists docs's run ${run.run} on the earlier snapshot`).toContain(run.run);
  });
});

describe('#29.27dd7706 a 3-run check whose first run is going when a newer claim changes its inputs finishes that run, starts no second on the older snapshot, and starts its runs on the newer one once that stop has ended its turn green', LONG, () => {
  const E = 'e2e:checkout';
  let b: Bench;
  let s1: string, s2: string;
  beforeAll(async () => {
    b = await Bench.open(FILES, { typecheck: typecheckOf(3 * SECOND), [E]: { ms: 20 * SECOND, read: ['src/cart.ts'] } });
    const checks = [defCheck('typecheck', 3 * SECOND, 1), defCheck(E, 20 * SECOND, 2, { depth: 'integration', runs: 3, source: 'spec' })];
    b.prompt();
    b.write('src/cart.ts', cart('v1'));
    const c1 = await b.stop(0, 'ends_turn', checks);
    await b.to(8 * SECOND);
    b.prompt();
    b.write('src/cart.ts', cart('v2'));
    const c2 = await b.stop(10 * SECOND, 'ends_turn', checks);
    await b.to(300 * SECOND);
    s1 = b.snap(c1);
    s2 = b.snap(c2);
  }, 300_000);

  it('the run going on the older snapshot finishes, and no second run starts there', () => {
    const runs = b.runsOf(E, s1);
    expect(runs.length, `the first run on ${b.short(s1)} finishes and none follows it there: ${runs.map((x) => `${x.run} ${at(x.started)}-${at(x.ended ?? undefined)}`).join('; ')} (${b.shown()})`).toBe(1);
    expect(runs[0]!.outcome).toBe('passed');
  });

  it("its runs start on the newer snapshot once that snapshot's stop has ended its turn green, after the older run ends", () => {
    const older = b.runsOf(E, s1)[0];
    const runs = b.runsOf(E, s2);
    expect(runs.length, `three runs on the newer snapshot ${b.short(s2)} (${b.shown()})`).toBe(3);
    for (const x of runs) {
      expect(x.started, `${x.run} on ${b.short(s2)} must start after its stop's turn ended at 13 s`).toBeGreaterThanOrEqual(13 * SECOND);
      if (older) expect(x.started, `${x.run} on ${b.short(s2)} must start after the older snapshot's run ${older.run} ended`).toBeGreaterThanOrEqual(older.ended ?? Infinity);
    }
    expect(runs[0]!.started, `the newer snapshot's first run starts when the older run frees its slot, at 23 s (${b.shown()})`).toBe(23 * SECOND);
  });
});
