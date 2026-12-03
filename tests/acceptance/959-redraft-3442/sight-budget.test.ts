import { beforeAll, describe, expect, it } from 'vitest';
import { arr, bins, int, isObject, obj, show, str, type JsonObject } from '../546/helpers.ts';
import {
  FUEL_CAP, INTERVALS, ITEM, PLANTED_STEPS, PLAYERS, SEEN, SPREAD, STEPS, UNITS,
  bakeCall, baked, budgetCall, driverProgram, firstDifference, heldCeilings, ownBit, pieceFor, playbackCall, playedArrays,
  playerState, run, senseLibrary, shortestRangeOverWeb, type Held,
} from './sense.ts';

beforeAll(() => {
  try { bins(); driverProgram(); senseLibrary(); } catch { return; }
// deadline: a cold debug build of deep-logic, deep-show and the relocatable-object assembler on a loaded Mac
}, 900_000);

interface Ceiling { rule: string; item: string | null; step: number | null; host: string | null; ceiling: number | null }
function budgetReport(reply: JsonObject, what: string): { verdict: string; failures: Ceiling[]; raw: JsonObject[]; blocked: string[]; held: JsonObject } {
  expect(reply['ok'], `${what} ran (ok: true): ${show(reply, 800)}`).toBe(true);
  expect(reply['kind'], `${what} is logic.budget`).toBe('logic.budget');
  const raw = arr(reply['failures'], `${what}.failures`).map((f, i) => obj(f, `${what}.failures[${i}]`));
  const opt = (v: unknown): number | null => (typeof v === 'number' ? v : null);
  const failures = raw.map((f) => ({
    rule: String(f['rule']), item: typeof f['item'] === 'string' ? f['item'] : null, step: opt(f['step']),
    host: typeof f['host'] === 'string' ? f['host'] : null, ceiling: opt(f['ceiling']),
  }));
  const blocked = arr(reply['blocked'] ?? [], `${what}.blocked`).map((b, i) => String(obj(b, `${what}.blocked[${i}]`)['host']));
  const report = isObject(reply['report']) ? reply['report'] : {};
  const items = isObject(report['items']) ? report['items'] : {};
  const row = isObject(items[ITEM]) ? items[ITEM] : {};
  const held = isObject(row['ceiling']) ? row['ceiling'] : {};
  return { verdict: str(reply['verdict'], `${what}.verdict`), failures, raw, blocked, held };
}

function rangeAndCeilings(): { held: Held; range: number; whole: number } {
  const held = heldCeilings();
  expect(held.web < FUEL_CAP, `a data_view item at 30 Hz is held on the web to twice the 60 Hz ceiling, ${held.web}, below the fuel budget's cap ${FUEL_CAP}`).toBe(true);
  const found = shortestRangeOverWeb(held.web);
  return { held, range: found.range, whole: found.busiest };
}

describe(`#959.5f8a3deb sense.lib@1 on a 1,025² plate: logic.budget on [app, web] from the bake's fuel, rebuilt over 3 steps and over 1`, () => {
  it(`#959.5f8a3deb 300 units with eye sensors on a 1,025² plate, rebuilt over 3 steps at 30 Hz, pass logic.budget on [app, web] at every step from the bake's fuel, held to twice the 60 Hz ceiling within the fuel budget's cap, and two copies agree on every grid and every seen bit at each 60-step hash interval`, () => {
    const { held, range, whole } = rangeAndCeilings();
    const p = pieceFor(range, SPREAD);
    const [budgetReply, bakeA, playA] = run([budgetCall(p, STEPS), bakeCall(p, STEPS), playbackCall(p)]);
    const [bakeB, playB] = run([bakeCall(p, STEPS), playbackCall(p)]);
    const where = `${range} m eyes, whose whole rebuild in one step spends ${whole} fuel, past the web ceiling ${held.web}`;

    const b = budgetReport(budgetReply!, `logic.budget on [app, web] of the rebuild over ${SPREAD} steps (${where})`);
    expect(b.raw.map((f) => JSON.stringify(f)), `logic.budget on [app, web] fails no step of the rebuild over ${SPREAD} steps (${where})`).toEqual([]);
    expect(['PASS', 'BLOCKED'], `logic.budget reads ${b.verdict}; from the bake's fuel it passes, the web player's timed run alone may stay owed`).toContain(b.verdict);
    if (b.verdict === 'BLOCKED') expect(b.blocked, 'only host web, the web player\'s timed run, is owed').toEqual(['web']);
    expect({ app: b.held['app'], web: b.held['web'] }, `logic.budget holds ${ITEM}, a pipelined 30 Hz item of class data_view, to twice the 60 Hz step ceiling deep_kinds publishes on each host, never above the fuel budget's cap ${FUEL_CAP}`).toEqual({ app: held.app, web: held.web });

    const a = baked(bakeA!, 'copy A\'s bake');
    expect(a.traps, 'copy A\'s bake traps nothing').toEqual([]);
    expect([...a.fuel.keys()], `copy A's bake runs steps 0 to ${STEPS - 1}`).toEqual(Array.from({ length: STEPS }, (_, k) => k));
    const over = [...a.fuel].filter(([, f]) => f > Math.min(held.app, held.web)).map(([k, f]) => `step ${k}: ${f}`);
    expect(over, `every step of the rebuild over ${SPREAD} steps spends at most the web ceiling ${held.web} and the app ceiling ${held.app}`).toEqual([]);

    const bb = baked(bakeB!, 'copy B\'s bake');
    expect(bb.traps, 'copy B\'s bake traps nothing').toEqual([]);
    const gridsA = playedArrays(playA!, 'copy A');
    const gridsB = playedArrays(playB!, 'copy B');
    const disagree: string[] = [];
    for (const k of INTERVALS) {
      const ga = gridsA.get(k), gb = gridsB.get(k);
      if (!ga || !gb) { disagree.push(`step ${k}: a copy played no arrays back (A ${ga ? 'has' : 'lacks'}, B ${gb ? 'has' : 'lacks'})`); continue; }
      if (a.hashes.get(k) !== bb.hashes.get(k) || a.hashes.get(k) === null) disagree.push(`step ${k}: step hash ${String(a.hashes.get(k))} against ${String(bb.hashes.get(k))}`);
      const fog = firstDifference(ga.fog, gb.fog);
      if (fog) disagree.push(`step ${k}: fog grid differs at ${fog}`);
      const seen = firstDifference(ga.seen, gb.seen);
      if (seen) disagree.push(`step ${k}: seen bits differ at ${seen}`);
    }
    expect(disagree, `two copies agree on every grid and every seen bit at each hash interval (${INTERVALS.join(', ')})`).toEqual([]);

    const ownMissing: string[] = [];
    let crossSeen = 0;
    const seenCells = new Map<number, number>(PLAYERS.map((pl): [number, number] => [pl, 0]));
    for (const k of INTERVALS) {
      const g = gridsA.get(k)!;
      expect(g.seen.length, `step ${k}: one seen word a unit`).toBe(UNITS);
      g.seen.forEach((s, i) => {
        if ((s & ownBit(i)) === 0) ownMissing.push(`step ${k}, unit ${i}: ${s}`);
        if ((s & ~ownBit(i)) !== 0) crossSeen++;
      });
      for (const pl of PLAYERS) seenCells.set(pl, seenCells.get(pl)! + g.fog.filter((v) => playerState(v, pl) === SEEN).length);
    }
    expect(ownMissing, 'every unit\'s seen word holds its own side\'s player bit').toEqual([]);
    expect(crossSeen, 'some unit is seen by the other side at a hash interval, so the seen bits compared carry sight').toBeGreaterThan(0);
    for (const pl of PLAYERS) expect(seenCells.get(pl), `player ${pl}'s fog grid holds seen cells at the hash intervals`).toBeGreaterThan(0);
  // deadline: the range search, two budget-sized bakes and two playbacks of 181 steps each in deep-logic
  }, 900_000);

  it(`#959.5f8a3deb a planted rebuild over 1 step fails logic.budget on the web, naming each step past the web ceiling and the ceiling`, () => {
    const { held, range, whole } = rangeAndCeilings();
    const p = pieceFor(range, 1);
    const [bakeReply, budgetReply] = run([bakeCall(p, PLANTED_STEPS), budgetCall(p, PLANTED_STEPS)]);
    const fuel = baked(bakeReply!, 'the planted rebuild\'s bake');
    expect(fuel.traps, 'the planted rebuild runs within the fuel budget and traps nothing').toEqual([]);
    const over = [...fuel.fuel].filter(([, f]) => f > held.web).map(([k]) => k);
    expect(over.length, `the planted rebuild over 1 step with ${range} m eyes (${whole} fuel in its busiest searched step) spends past the web ceiling ${held.web} at some step`).toBeGreaterThan(0);
    const b = budgetReport(budgetReply!, 'logic.budget on [app, web] of the planted rebuild over 1 step');
    expect(b.verdict, 'logic.budget fails the planted rebuild over 1 step').toBe('FAIL');
    const onWeb = b.failures.filter((f) => f.rule === 'ceiling' && f.host === 'web').map((f) => ({ item: f.item, step: f.step, ceiling: f.ceiling }));
    expect(onWeb, `logic.budget's ceiling failures on host web name each step past ${held.web} and the ceiling ${held.web}: ${b.raw.map((f) => JSON.stringify(f)).join(', ') || 'none'}`)
      .toEqual(over.map((k) => ({ item: ITEM, step: k, ceiling: held.web })));
    for (const f of b.failures.filter((x) => x.rule === 'ceiling' && x.host === 'web')) expect(int(fuel.fuel.get(f.step ?? -1) ?? -1, `the bake's fuel at step ${String(f.step)}`)).toBeGreaterThan(held.web);
  // deadline: the range search and one short bake and budget of the whole-grid rebuild in deep-logic
  }, 900_000);
});
