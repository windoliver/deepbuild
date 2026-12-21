import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  askKinds, askLogic, burnerByStep, burnOfOneTurn, ceilingFailures, CLASSES, FUEL_CAP, HOSTS, int, obj, pieceOf, REPO,
  stepCeiling, stepFuel, TIMEOUT, turnsFor, type Host, type JsonObject,
} from './surface.ts';

const RATES = [30, 60, 120] as const;
const record = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-logic', 'metering.json'), 'utf8')) as { fingerprint: { model: string }; ns_per_fuel: Record<Host, number> };

function publishedTable(): Record<string, Record<string, Record<Host, number>>> {
  const reply = askKinds('step_ceilings');
  return obj(reply['step_ceilings'], 'step_ceilings') as unknown as Record<string, Record<string, Record<Host, number>>>;
}

describe('#546.dc7898bc deep_kinds publishes every step ceiling from the metering record, and logic.budget holds steps to it', () => {
  test('deep_kinds returns each class\'s step ceiling on both hosts at 30, 60 and 120 Hz as the formula gives it from the logic module\'s reading of the reference Mac', () => {
    const about = askLogic([{ call: 'about' }])[0]!;
    const measured = obj(about['ns_per_fuel'], 'about.ns_per_fuel');
    expect(record.fingerprint.model, 'the metering record names a Mac').toMatch(/^Mac/);
    expect(measured, 'the logic module divides by the metering record\'s ns per fuel unit').toEqual(record.ns_per_fuel);
    const table = publishedTable();
    const wrong: string[] = [];
    for (const hz of RATES) for (const cls of CLASSES) for (const host of HOSTS) {
      const formula = stepCeiling(cls, hz, record.ns_per_fuel[host]);
      const published = table[String(hz)]?.[cls]?.[host];
      if (published !== formula) wrong.push(`${cls} at ${hz} Hz on ${host}: published ${published}, formula ${formula}`);
    }
    expect(wrong, 'every published ceiling equals the formula, naming the class').toEqual([]);
    const free = (hz: number, cls: string): boolean => HOSTS.every((h) => table[String(hz)]![cls]![h] < FUEL_CAP);
    const below = CLASSES.filter((cls) => free(60, cls));
    expect(below.length, 'some class has 60 Hz ceilings under the cap').toBeGreaterThan(0);
    for (const cls of below) {
      const at = (hz: number, host: Host): number => table[String(hz)]![cls]![host];
      expect(at(60, 'web'), `${cls}: the web's ceiling lies below the app's`).toBeLessThan(at(60, 'app'));
      for (const host of HOSTS) {
        expect(at(30, host), `${cls} on ${host}: 30 Hz's ceiling equals 60 Hz's`).toBe(at(60, host));
        if (free(120, cls)) expect(Math.abs(at(120, host) - at(60, host) / 2), `${cls} on ${host}: 120 Hz's ceiling is half of 60 Hz's`).toBeLessThanOrEqual(1);
      }
    }
  }, TIMEOUT);

  test('logic.budget fails exactly the data view steps over the 60 Hz ceiling deep_kinds returns on each host, and holds a pipelined 30 Hz item to twice its ceiling, never above the cap', () => {
    const table = publishedTable();
    const burn = burnOfOneTurn();
    const targets = [5_000_000, 7_300_000, 7_576_000, 7_900_000, 8_600_000, 6_200_000, 9_400_000, 7_000_000];
    const program = burnerByStep(targets.map((t) => turnsFor(t, burn)));
    const pieceAt = (hz: number): JsonObject =>
      pieceOf('data_view', { burn: { program: program.sha, step_rate: hz, writes: { k: { type: 'i32' } }, budget: { fuel: FUEL_CAP } } }, [program]);
    const steps = targets.length;

    const live = pieceAt(60);
    const [bake, budget] = askLogic([
      { call: 'bake', piece: live, steps },
      { call: 'budget', piece: live, steps, on: ['app', 'web'], fuel_share: 1 },
    ]);
    const fuel = stepFuel(bake!, 'burn');
    const failed = ceilingFailures(budget!);
    for (const host of HOSTS) {
      const ceiling = table['60']!['data_view']![host];
      const over = [...fuel].filter(([, f]) => f > ceiling).map(([k]) => k);
      const named = failed.filter((f) => f.host === host);
      expect(named.map((f) => f.step), `on ${host}, logic.budget fails exactly the steps over ${ceiling}`).toEqual(over);
      for (const f of named) {
        expect(f.ceiling, `step ${f.step} on ${host} names the ceiling deep_kinds returns`).toBe(ceiling);
        expect(f.fuel, `step ${f.step} on ${host} names the bake's fuel`).toBe(fuel.get(f.step));
      }
    }
    expect(failed.filter((f) => f.host === 'web').length, 'a step between the two ceilings fails only on the web').toBeGreaterThan(failed.filter((f) => f.host === 'app').length);

    const slow = pieceAt(30);
    const [slowBake, slowBudget] = askLogic([
      { call: 'bake', piece: slow, steps },
      { call: 'budget', piece: slow, steps, on: ['app', 'web'], fuel_share: 1 },
    ]);
    const slowFuel = stepFuel(slowBake!, 'burn');
    const row = obj(obj(obj(slowBudget!['report'], 'report')['items'], 'report.items')['burn'], 'report.items.burn');
    expect(row['pipelined'], 'a 30 Hz item with only linear and hold writes runs pipelined').toBe(true);
    for (const host of HOSTS) {
      const held = Math.min(2 * table['30']!['data_view']![host], FUEL_CAP);
      expect(Math.abs(int(obj(row['ceiling'], 'ceiling')[host], `ceiling on ${host}`) - held), `the pipelined item is held to twice the 30 Hz ceiling on ${host}, never above the cap`).toBeLessThanOrEqual(1);
      expect([...slowFuel.values()].some((f) => f > table['30']!['data_view']![host]), `some pipelined step passes the 30 Hz ceiling on ${host}`).toBe(true);
    }
    expect(ceilingFailures(slowBudget!), 'no pipelined step passes twice its ceiling').toEqual([]);
  }, TIMEOUT);
});
