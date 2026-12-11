import { expect, it } from 'vitest';
import {
  AC, TIMEOUT, TOOL, failsNaming, fixtureName, isObject, lightFixtures, none, oracleWorld, room, runOracle, setPlan, sha, show, toolPlan,
  toolRow, type Fault, type JsonObject, type JsonValue,
} from './helpers.ts';

const CASES: { slug: string; fault: Fault; code: string; names: string[] }[] = [
  { slug: 'startup-file', fault: { startup_file: '/opt/stub-tool/startup.cfg' }, code: 'startup_file', names: ['/opt/stub-tool/startup.cfg'] },
  { slug: 'addons', fault: { addons: ['stub-addon'] }, code: 'addons', names: ['stub-addon'] },
  { slug: 'color-config', fault: { render_color_config: sha('another color config') }, code: 'color_config', names: [] },
  { slug: 'traceback', fault: { traceback: true }, code: 'script_error', names: [] },
  { slug: 'stale-output', fault: { stale: true }, code: 'stale_output', names: [] },
];

function hermeticWorld() {
  return oracleWorld(
    [...lightFixtures(), ...CASES.map((c) => room(undefined, 0.4, c.slug))],
    { [TOOL]: toolPlan('1.0', '1.0', { fixtures: Object.fromEntries(CASES.map((c) => [fixtureName(c.slug), c.fault])) }) },
  );
}

function rowsNotBlockedForTheirCause(record: JsonObject): string[] {
  const failures: string[] = [];
  const rows = Array.isArray(record['rows']) ? record['rows'] : [];
  for (const c of CASES) {
    const name = fixtureName(c.slug);
    const row = rows.find((r) => isObject(r) && r['fixture'] === name) as JsonObject | undefined;
    const oracle = row?.['oracle'] as JsonObject | undefined;
    const tool = (oracle?.['tools'] as JsonObject | undefined)?.[TOOL] as JsonObject | undefined;
    const reason = String(tool?.['reason'] ?? '');
    if (row?.['verdict'] !== 'BLOCKED' || tool?.['verdict'] !== 'BLOCKED' || !reason.startsWith(c.code) || c.names.some((n) => !reason.includes(n))) {
      failures.push(`${name} reads ${String(row?.['verdict'])}, ${TOOL} ${String(tool?.['verdict'])} "${reason}", not BLOCKED ${c.code}`);
    }
    const compared = ((tool?.['comparisons'] ?? []) as JsonValue[]).filter((x) => isObject(x) && (x['verdict'] === 'PASS' || x['verdict'] === 'FAIL'));
    if (compared.length) failures.push(`${name} reports a comparison from a run that can't count: ${show(compared, 400)}`);
  }
  return failures;
}

it(`${AC[8]} a stub run that loaded a startup file or an add-on, rendered under another color config, exited 0 after a traceback or left a stale output is BLOCKED naming the cause`, () => {
  none(rowsNotBlockedForTheirCause(runOracle(hermeticWorld())), 'each hermetic fault reads BLOCKED for its cause');
}, TIMEOUT);

it(`${AC[8]} a changed color config digest or add-on list misses the oracle cache`, () => {
  const w = oracleWorld([...lightFixtures(), room()], { [TOOL]: toolPlan() });
  const cacheOf = (record: JsonObject) => {
    const tool = toolRow(record, 'white-room');
    return { cache: tool['cache'], key: String(tool['key']) };
  };
  const first = cacheOf(runOracle(w));
  expect(cacheOf(runOracle(w)), 'an unchanged run hits').toEqual({ cache: 'hit', key: first.key });

  setPlan(w, TOOL, toolPlan('1.0', '1.0', { default: { color_config: sha('a second color config') } }));
  const newConfig = cacheOf(runOracle(w));
  expect(newConfig.cache, 'a changed color config digest misses').toBe('miss');
  expect(newConfig.key).not.toBe(first.key);
  expect(cacheOf(runOracle(w))).toEqual({ cache: 'hit', key: newConfig.key });

  setPlan(w, TOOL, toolPlan('1.0', '1.0', { default: { color_config: sha('a second color config'), addons: ['stub-addon'] } }));
  const newAddons = cacheOf(runOracle(w));
  expect(newAddons.cache, 'a changed add-on list misses').toBe('miss');
  expect(newAddons.key).not.toBe(newConfig.key);
}, TIMEOUT);

it(`${AC[8]} planted trusts_exit_zero: a lane that trusts exit 0 and reads the stale output reports a comparison and fails, naming the fixture`, () => {
  failsNaming(rowsNotBlockedForTheirCause(runOracle(hermeticWorld(), 'trusts_exit_zero')), fixtureName('stale-output'), 'the planted lane');
}, TIMEOUT);
