import { expect, it } from 'vitest';
import {
  AC, TIMEOUT, TOOL, fixtureName, lightFixtures, modesAsked, oracleWorld, reasonOf, room, rowOf, runOracle, setPlan, toolPlan, toolRow,
  writeSuite, type JsonObject,
} from './helpers.ts';

const CASES = [
  { slug: 'settings-differ', fault: { effective: { bounces: 2 } }, code: 'settings_differ', names: ['bounces'] },
  { slug: 'time-limit', fault: { time_limit: 30 }, code: 'time_limit_on', names: [] },
  { slug: 'samples-short', fault: { completed: 37 }, code: 'samples_short', names: ['37', '64'] },
];

it(`${AC[3]} a stub run whose effective settings differ, whose time limit is on, or that completes fewer samples than requested is INCONCLUSIVE, naming what it found`, () => {
  const w = oracleWorld(
    [...lightFixtures(), ...CASES.map((c) => room(undefined, 0.4, c.slug))],
    { [TOOL]: toolPlan('1.0', '1.0', { fixtures: Object.fromEntries(CASES.map((c) => [fixtureName(c.slug), c.fault])) }) },
  );
  const record = runOracle(w);
  for (const c of CASES) {
    expect(rowOf(record, fixtureName(c.slug))['verdict'], `${c.slug}'s row`).toBe('INCONCLUSIVE');
    const tool = toolRow(record, c.slug);
    expect(tool['verdict'], `${c.slug}'s ${TOOL} verdict`).toBe('INCONCLUSIVE');
    expect(reasonOf(tool), `${c.slug}'s ${TOOL} reason`).toMatch(new RegExp(`^${c.code}`));
    for (const name of c.names) expect(reasonOf(tool), `${c.slug}'s reason names ${name}`).toContain(name);
  }
}, TIMEOUT);

it(`${AC[3]} a new runner version or effective setting misses the oracle cache, an unchanged one hits it, and a hit only asks the runner to describe`, () => {
  const w = oracleWorld([...lightFixtures(), room()], { [TOOL]: toolPlan() });
  const cacheOf = (record: JsonObject) => {
    const tool = toolRow(record, 'white-room');
    return { cache: tool['cache'], key: String(tool['key']) };
  };
  const first = cacheOf(runOracle(w));
  expect(first.cache).toBe('miss');
  const asked = modesAsked(w, TOOL).length;
  expect(cacheOf(runOracle(w)), 'an unchanged run hits').toEqual({ cache: 'hit', key: first.key });
  expect(modesAsked(w, TOOL).slice(asked), 'a hit asks only describe').not.toContain('render');

  setPlan(w, TOOL, toolPlan('1.0', '1.1'));
  const newRunner = cacheOf(runOracle(w));
  expect(newRunner.cache, 'a new runner version misses').toBe('miss');
  expect(newRunner.key).not.toBe(first.key);
  expect(cacheOf(runOracle(w))).toEqual({ cache: 'hit', key: newRunner.key });

  writeSuite(w, [...lightFixtures(), { ...room(), settings: { samples: 64, resolution: [4, 2], bounces: 8 } }], [TOOL]);
  const newSetting = cacheOf(runOracle(w));
  expect(newSetting.cache, 'a new effective setting misses').toBe('miss');
  expect(newSetting.key).not.toBe(newRunner.key);
}, TIMEOUT);
