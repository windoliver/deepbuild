import { describe, expect, test } from 'vitest';
import {
  AC, CLAIMS, FIXTURES, KIT_WITHOUT, LAW, REFERENCE, TIMEOUT, WASM32, ask, askWasm32, bakeOf, fixturesOf, kitCall, kitRowOf,
  manifestOf, passFailures, prebuild, show, type Asked, type JsonObject,
} from './helpers.ts';

prebuild(['release', 'test']);

const CALLS: JsonObject[] = [{ call: 'behavior_fixtures' }, { call: 'backend' }, kitCall()];

function reportFailures(run: Asked, target: string): string[] {
  const [data, info, report] = [run.replies[0]!, run.replies[1]!, run.replies[2]!];
  const out: string[] = [];
  const manifest = manifestOf(info, 'backend');
  if (typeof manifest === 'string') out.push(manifest);
  else if (manifest.backend !== REFERENCE || !manifest.caps.includes(LAW)) out.push(`the build's backend ${manifest.backend} isn't ${REFERENCE} claiming ${LAW} in its caps(): ${show(manifest.caps)}`);
  if (report['target'] !== target) out.push(`the kit's report names target ${show(report['target'])}, not ${target}`);
  for (const [i, f] of FIXTURES.entries()) {
    const p = passFailures(data, report, run.replies[3 + i]!, f, REFERENCE, target);
    console.log(`${target} ${f.name}: ${p.row ? `measured ${show(p.row.measured)} beside answer ${show(p.row.answer)} and tolerance ${show(p.row.tolerance)}; ${p.row.what}` : 'no row'}`);
    out.push(...p.failures);
  }
  return out;
}

describe(`${AC[6]} the kit's report lists curl and float beside their answers and tolerances, and refuses a claimed spin_lift with no fixture`, () => {
  test(`${AC[6]} macOS arm64: the reference backend passes curl and float, each row's measured values beside its answer and tolerance and equal to a bake of its world`, () => {
    expect(`${process.platform}-${process.arch}`, 'BLOCKED: this leg is judged on a macOS arm64 host').toBe('darwin-arm64');
    const run = ask([...CALLS, ...FIXTURES.map(bakeOf)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const failures = reportFailures(run, 'aarch64-apple-darwin');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[6]} wasm32: the physics crate built for ${WASM32} passes curl and float, each row's measured values beside its answer and tolerance`, () => {
    const run = askWasm32([...CALLS, ...FIXTURES.map(bakeOf)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const failures = reportFailures(run, WASM32);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[6]} the test backend ${CLAIMS} claiming spin_lift passes curl and float, and with the two taken out of the kit (${KIT_WITHOUT}) it is refused before any fixture runs, naming the law`, () => {
    const whole = ask(CALLS, { backend: CLAIMS });
    expect(whole.problem, `${whole.what} answers`).toBe('');
    const without = ask(CALLS, { backend: CLAIMS, planted: KIT_WITHOUT });
    expect(without.problem, `${without.what} answers`).toBe('');
    const failures: string[] = [];
    const manifest = manifestOf(whole.replies[1]!, `backend (${CLAIMS})`);
    if (typeof manifest === 'string') failures.push(manifest);
    else if (manifest.backend !== CLAIMS || manifest.reference || !manifest.caps.includes(LAW)) failures.push(`${CLAIMS}'s manifest names ${manifest.backend}, reference ${String(manifest.reference)}, caps ${show(manifest.caps)}: not a candidate claiming ${LAW}`);
    if (whole.replies[2]!['admitted'] !== true) failures.push(`with curl and float in the kit ${CLAIMS} isn't admitted: ${show(whole.replies[2]!['refused'] ?? whole.replies[2]!).slice(0, 400)}`);
    for (const f of FIXTURES) {
      const k = kitRowOf(whole.replies[0]!, whole.replies[2]!, f, CLAIMS);
      failures.push(...k.failures);
      if (k.row && (k.row.result !== 'pass' || k.row.backend !== CLAIMS)) failures.push(`${f.name} reads ${k.row.result} on ${k.row.backend}, not pass on ${CLAIMS}: ${k.row.what}`);
    }
    const [all, rest] = [fixturesOf(whole.replies[0]!, 'behavior_fixtures'), fixturesOf(without.replies[0]!, `behavior_fixtures (${KIT_WITHOUT})`)];
    if (typeof all === 'string' || typeof rest === 'string') failures.push(...[all, rest].filter((x): x is string => typeof x === 'string'));
    else {
      const wanted = all.map((f) => f.name).filter((n) => !FIXTURES.some((f) => f.name === n));
      if (JSON.stringify(rest.map((f) => f.name)) !== JSON.stringify(wanted)) failures.push(`${KIT_WITHOUT} doesn't hold the kit less curl and float: it holds ${rest.length} fixtures where ${wanted.length} are due`);
    }
    const report = without.replies[2]!;
    console.log(`${CLAIMS} with ${KIT_WITHOUT}: admitted ${show(report['admitted'])}, verdict ${show(report['verdict'])}, refused ${show(report['refused'])}`);
    if (report['ok'] !== true || report['admitted'] !== false || report['verdict'] !== 'refused') failures.push(`with curl and float taken out ${CLAIMS} isn't refused: admitted ${show(report['admitted'])}, verdict ${show(report['verdict'])}`);
    if (!Array.isArray(report['results']) || report['results'].length !== 0) failures.push(`${Array.isArray(report['results']) ? report['results'].length : 'unlisted'} fixtures ran on ${CLAIMS} before its refusal`);
    const refused = report['refused'];
    const features = typeof refused === 'object' && refused !== null && !Array.isArray(refused) && Array.isArray(refused['features']) ? refused['features'] : [];
    if (!features.includes(LAW)) failures.push(`the refusal doesn't name the law ${LAW} as a claimed feature with no fixture: ${show(refused)}`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
