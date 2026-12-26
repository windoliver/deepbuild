import { expect, it } from 'vitest';
import {
  APP_60_2MS, CLASSES, FUEL_CAP, HOSTS, RATES, TEST_MS, WEB_60_2MS, bakeRows, budgetCall, budgetOf, ceilingByFormula, ceilingFailures, countFor,
  expectNoProblems, expectProblemNaming, fuelPerLoop, logicAnswers, loopParams, loops, nsPerFuel, pieceOf, stepCeilings, type Host, type Table,
} from './deep.ts';

const ID = '#546.dc7898bc';

function tableProblems(table: Table, ns: Record<Host, number>): string[] {
  const out: string[] = [];
  const at = (hz: number, cls: string, host: Host): number | undefined => table[String(hz)]?.[cls]?.[host];
  for (const hz of RATES) {
    for (const cls of CLASSES) {
      for (const host of HOSTS) {
        const got = at(hz, cls, host);
        const want = ceilingByFormula(cls, hz, ns[host]);
        if (got !== want) out.push(`${hz} Hz ${cls} ${host}: deep_kinds returns ${String(got)}, the formula over ${ns[host]} ns per fuel unit gives ${want}`);
      }
      const capped = (hz: number): boolean => HOSTS.some((h) => at(hz, cls, h) === FUEL_CAP);
      const [app, web] = [at(hz, cls, 'app'), at(hz, cls, 'web')];
      if (!capped(hz) && !(web !== undefined && app !== undefined && web < app)) out.push(`${hz} Hz ${cls}: the web's ${String(web)} is not below the app's ${String(app)}`);
    }
  }
  for (const cls of CLASSES) {
    for (const host of HOSTS) {
      const [h30, h60, h120] = RATES.map((hz) => at(hz, cls, host));
      if (h30 !== FUEL_CAP && h60 !== FUEL_CAP && h30 !== h60) out.push(`${cls} ${host}: 30 Hz's ${String(h30)} is not 60 Hz's ${String(h60)}`);
      if (h120 !== FUEL_CAP && h60 !== FUEL_CAP && !(h60 !== undefined && h120 !== undefined && Math.abs(h120 - h60 / 2) <= 1)) out.push(`${cls} ${host}: 120 Hz's ${String(h120)} is not half of 60 Hz's ${String(h60)} within one fuel unit`);
    }
  }
  return out;
}

const capTable = (): Table => Object.fromEntries(RATES.map((hz) => [String(hz), Object.fromEntries(CLASSES.map((c) => [c, { app: FUEL_CAP, web: FUEL_CAP }]))]));

it(`${ID} deep_kinds returns a step ceiling for every class, both hosts and 30, 60 and 120 Hz by the formula over the logic module's measured ns per fuel unit, and a table of the fuel budget's cap fails naming the class`, () => {
  const ns = nsPerFuel();
  const table = stepCeilings();
  expectNoProblems(tableProblems(table, ns), 'deep_kinds step_ceilings against the formula');
  expect(table['60']?.['data_view'], 'the 2 ms classes at 60 Hz are the design\'s 7,614,213 in the app and 7,537,688 in a browser').toEqual({ app: APP_60_2MS, web: WEB_60_2MS });
  expect(table['60']?.['figure'], 'the 4 ms classes at 60 Hz reach the fuel budget\'s cap in the app and in a browser').toEqual({ app: FUEL_CAP, web: FUEL_CAP });
  expectProblemNaming(tableProblems(capTable(), ns), ['data_view'], 'a planted table that publishes 10,000,000 as every ceiling');
}, TEST_MS);

it(`${ID} logic.budget fails exactly the steps over the data view class's 60 Hz ceilings deep_kinds returns, and holds a pipelined 30 Hz item to twice the 60 Hz ceiling, never above the cap`, () => {
  const table = stepCeilings();
  const app = table['60']!['data_view']!['app']!;
  const web = table['60']!['data_view']!['web']!;
  const cal = fuelPerLoop();
  const targets = [1_000, web - 1_000, Math.floor((web + app) / 2), app + 1_000, 1_000];
  const piece = (cls: string): ReturnType<typeof pieceOf> => pieceOf({ heavy: { program: loops({ step: targets.map((t) => countFor(t, cal)) }), params: loopParams(60) } }, { seed: 5364, class: cls });

  const [baked, judged, asFigure] = logicAnswers([
    { call: 'bake', piece: piece('data_view'), track: [], steps: targets.length },
    budgetCall(piece('data_view'), targets.length, ['app', 'web']),
    budgetCall(piece('figure'), targets.length, ['app', 'web']),
  ]);
  const rows = bakeRows(baked!, 'heavy', 'the data view bake');
  const ceilings: Record<Host, number> = { app, web };
  const want = rows.flatMap((r) => HOSTS.filter((h) => r.fuel > ceilings[h]).map((host) => ({ item: 'heavy', step: r.step, host, fuel: r.fuel, ceiling: ceilings[host] })));
  expect(want.map((w) => `${w.step} ${w.host}`), `the bake's steps land where this test put them (fuel ${rows.map((r) => r.fuel).join(', ')})`).toEqual(['2 web', '3 app', '3 web']);
  const got = ceilingFailures(budgetOf(judged!, 'logic.budget of the data view bake'));
  const order = (l: { step: unknown; host: unknown }[]): string[] => l.map((f) => `${String(f.step)} ${String(f.host)}`).sort();
  expect(order(got), 'logic.budget fails exactly the steps over the ceilings deep_kinds returns').toEqual(order(want));
  expect(got.map((f) => f.ceiling).sort(), 'each failure names the ceiling deep_kinds returns for its host').toEqual(want.map((f) => f.ceiling).sort());
  expect(ceilingFailures(budgetOf(asFigure!, 'logic.budget of the same bake as a figure')), 'the same steps under the figure class\'s ceilings fail none').toEqual([]);

  const slowFuel = 9_000_000;
  const slow = pieceOf({ slow: { program: loops({ step: [1_000, countFor(slowFuel, cal), 1_000] }), params: loopParams(30) } }, { seed: 5364, class: 'data_view' });
  const [slowBaked, slowJudged] = logicAnswers([{ call: 'bake', piece: slow, track: [], steps: 3 }, budgetCall(slow, 3, ['app', 'web'])]);
  const step1 = bakeRows(slowBaked!, 'slow', 'the pipelined bake').find((r) => r.step === 1)!;
  expect(step1.fuel, 'the pipelined item\'s step 1 is over the 30 Hz ceiling deep_kinds returns for both hosts').toBeGreaterThan(Math.max(table['30']!['data_view']!['app']!, table['30']!['data_view']!['web']!));
  const b = budgetOf(slowJudged!, 'logic.budget of the pipelined item');
  expect(b.items['slow']?.['pipelined'], 'a 30 Hz item with only hold writes runs pipelined').toBe(true);
  expect(b.items['slow']?.['ceiling'], 'it is held to twice the 60 Hz ceiling on each host, never above the cap').toEqual({ app: Math.min(2 * app, FUEL_CAP), web: Math.min(2 * web, FUEL_CAP) });
  expect(ceilingFailures(b), 'its step under twice the 60 Hz ceiling fails nothing').toEqual([]);
}, TEST_MS);
