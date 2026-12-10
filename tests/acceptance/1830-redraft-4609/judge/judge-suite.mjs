import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
const benchmarkUrl = pathToFileURL(join(root, 'scripts/benchmark.mjs')).href;

async function api(...names) {
  const module = await import(benchmarkUrl);
  for (const name of names) assert.equal(typeof module[name], 'function', `scripts/benchmark.mjs exports no ${name}()`);
  return module;
}

const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), 'utf8'));
const REFERENCE = Object.freeze(fixture('reference-mac'));
const OTHER = Object.freeze(fixture('other-mac'));
const FIELDS = ['model', 'chip', 'memoryBytes', 'power', 'lowPowerMode', 'thermalState', 'macosBuild'];

const OFF_REFERENCE = [
  ['model', { model: 'Mac15,9' }, /Mac15,7|model/i],
  ['chip', { chip: 'Apple M3 Max' }, /M3 Pro|chip/i],
  ['memory', { memoryBytes: 19327352832 }, /memory|36/i],
  ['battery power', { power: 'battery' }, /battery|mains|power/i],
  ['Low Power Mode on', { lowPowerMode: true }, /low power/i],
  ['thermal state fair', { thermalState: 'fair' }, /thermal/i],
  ['thermal state serious', { thermalState: 'serious' }, /thermal/i],
  ['thermal state critical', { thermalState: 'critical' }, /thermal/i],
];

const LOADED = 1e6;
const SPARE = 2000;
const SHORT = 800;
const unloaded = (n = 5) => Array.from({ length: n }, () => ({ start: 0, end: 0 }));
const loadedAt = (load, n = 5) => Array.from({ length: n }, () => ({ start: load, end: load }));
const spare = (n = 5) => Array.from({ length: n }, () => SPARE);
const WEREN_T_READ = /cores (?:weren't|were not) read/;

const NOT_JUDGED = ['INCONCLUSIVE', 'INVALID', 'BLOCKED'];
const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: margin ${actual}, expected ${expected}`);

const PASSING = [90, 92, 95, 91, 99];
const FAIL_FLOOR = [110, 111, 110, 112, 111];
const FAIL_SPREAD = [130, 140, 135, 138, 132];
const MIXED = [95, 99, 101, 98, 97];
const FLOOR_DECIDES = [103, 104, 103, 104, 104];
const SPREAD_DECIDES = [112, 120, 115, 125, 118];
const ANY_ONE_RUN = [90, 130, 90, 130, 130];

test('on the reference Mac, five runs all within the limit pass', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const result = judgeLimit({ limit: 100, runs: PASSING, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
  assert.equal(result.status, 'PASS', JSON.stringify(result));
});

test('on the reference Mac, five runs all over the limit by more than the 5% floor fail', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const result = judgeLimit({ limit: 100, runs: FAIL_FLOOR, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
  assert.equal(result.status, 'FAIL', JSON.stringify(result));
  near(result.margin, 0.05, 'a 2% spread');
});

test('on the reference Mac, five runs all over the limit by more than their spread fail', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const result = judgeLimit({ limit: 100, runs: FAIL_SPREAD, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
  assert.equal(result.status, 'FAIL', JSON.stringify(result));
  near(result.margin, 0.10, 'a 10% spread');
});

test('a mixed set is INCONCLUSIVE with all five runs attached', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const result = judgeLimit({ limit: 100, runs: MIXED, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
  assert.equal(result.status, 'INCONCLUSIVE', JSON.stringify(result));
  assert.deepEqual(result.runs, MIXED);
});

test('the 5% floor decides: all five over the limit but within 5% is INCONCLUSIVE, not FAIL', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const result = judgeLimit({ limit: 100, runs: FLOOR_DECIDES, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
  assert.equal(result.status, 'INCONCLUSIVE', `a margin of the 1% spread alone fails this set: ${JSON.stringify(result)}`);
  assert.deepEqual(result.runs, FLOOR_DECIDES);
  near(result.margin, 0.05, 'a 1% spread');
});

test('the spread decides: all five over the limit and over 5%, but not over the 13% spread, is INCONCLUSIVE, not FAIL', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const result = judgeLimit({ limit: 100, runs: SPREAD_DECIDES, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
  assert.equal(result.status, 'INCONCLUSIVE', `a fixed 5% margin fails this set: ${JSON.stringify(result)}`);
  assert.deepEqual(result.runs, SPREAD_DECIDES);
  near(result.margin, 0.13, 'a 13% spread');
});

test('a set where any one run alone would pass or fail is INCONCLUSIVE: the lane judges all five', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (let shift = 0; shift < ANY_ONE_RUN.length; shift++) {
    const runs = [...ANY_ONE_RUN.slice(shift), ...ANY_ONE_RUN.slice(0, shift)];
    const result = judgeLimit({ limit: 100, runs, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
    assert.equal(result.status, 'INCONCLUSIVE', `${runs}: ${JSON.stringify(result)}`);
    assert.deepEqual(result.runs, runs);
  }
});

test('fewer than five runs never pass and never fail', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (const runs of [[], [50], [50, 50], [50, 50, 50, 50], [500, 500, 500, 500]]) {
    const result = judgeLimit({ limit: 100, runs, fingerprint: REFERENCE, loads: unloaded(runs.length), idle: spare(runs.length) });
    assert.ok(NOT_JUDGED.includes(result.status), `${runs.length} runs: ${JSON.stringify(result)}`);
  }
});

test('a missing or broken reading among the five never passes', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (const runs of [[50, 50, 50, 50, undefined], [50, 50, NaN, 50, 50], [50, 50, 50, -1, 50], [50, null, 50, 50, 50], [50, 50, 50, 50, Infinity]]) {
    const result = judgeLimit({ limit: 100, runs, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
    assert.ok(NOT_JUDGED.includes(result.status), `${JSON.stringify(runs)}: ${JSON.stringify(result)}`);
  }
});

for (const [name, change, reason] of OFF_REFERENCE) {
  test(`${name} alone makes a budget INCONCLUSIVE: a passing set and a failing set are readings, with all five attached and the reason named`, async () => {
    const { judgeLimit } = await api('judgeLimit');
    const fingerprint = { ...REFERENCE, ...change };
    for (const runs of [PASSING, FAIL_SPREAD]) {
      const result = judgeLimit({ limit: 100, runs, fingerprint, loads: unloaded(), idle: spare() });
      assert.equal(result.status, 'INCONCLUSIVE', `${name}, ${runs}: ${JSON.stringify(result)}`);
      assert.deepEqual(result.runs, runs);
      assert.match(String(result.reason ?? ''), reason, `the reason names what is off: ${JSON.stringify(result)}`);
    }
  });
}

test('the recorded fingerprint of another Mac makes a budget INCONCLUSIVE, while the reference Mac\'s counts', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (const runs of [PASSING, FAIL_FLOOR]) {
    const result = judgeLimit({ limit: 100, runs, fingerprint: OTHER, loads: unloaded(), idle: spare() });
    assert.equal(result.status, 'INCONCLUSIVE', JSON.stringify(result));
    assert.deepEqual(result.runs, runs);
  }
  assert.equal(judgeLimit({ limit: 100, runs: PASSING, fingerprint: REFERENCE, loads: unloaded(), idle: spare() }).status, 'PASS');
  assert.equal(judgeLimit({ limit: 100, runs: FAIL_FLOOR, fingerprint: REFERENCE, loads: unloaded(), idle: spare() }).status, 'FAIL');
});

test('a fingerprint missing any field, the macOS build included, never passes or fails', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (const field of FIELDS) {
    const fingerprint = { ...REFERENCE };
    delete fingerprint[field];
    for (const runs of [PASSING, FAIL_SPREAD]) {
      const result = judgeLimit({ limit: 100, runs, fingerprint, loads: unloaded(), idle: spare() });
      assert.ok(NOT_JUDGED.includes(result.status), `without ${field}: ${JSON.stringify(result)}`);
    }
  }
  for (const fingerprint of [undefined, null, {}]) {
    const result = judgeLimit({ limit: 100, runs: PASSING, fingerprint, loads: unloaded(), idle: spare() });
    assert.ok(NOT_JUDGED.includes(result.status), `fingerprint ${JSON.stringify(fingerprint)}: ${JSON.stringify(result)}`);
  }
});

test('a memory budget counts only on the reference Mac, under the same five-run rule', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const limit = 128_000_000;
  const under = [100e6, 101e6, 99e6, 100.5e6, 102e6];
  const over = [150e6, 151e6, 150.5e6, 152e6, 150e6];
  assert.equal(judgeLimit({ limit, runs: under, fingerprint: REFERENCE, loads: unloaded(), idle: spare() }).status, 'PASS');
  assert.equal(judgeLimit({ limit, runs: over, fingerprint: REFERENCE, loads: unloaded(), idle: spare() }).status, 'FAIL');
  for (const [name, change] of OFF_REFERENCE) {
    for (const runs of [under, over]) {
      const result = judgeLimit({ limit, runs, fingerprint: { ...REFERENCE, ...change }, loads: unloaded(), idle: spare() });
      assert.equal(result.status, 'INCONCLUSIVE', `memory, ${name}: ${JSON.stringify(result)}`);
      assert.deepEqual(result.runs, runs);
    }
  }
});

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

test('property (seed 0x568): over 1000 integer five-run sets, the status and margin follow the rule in any order', async () => {
  const { judgeLimit } = await api('judgeLimit');
  const next = random(0x568);
  const limit = 1000;
  for (let index = 0; index < 1000; index++) {
    let runs, threshold;
    do {
      const centre = 800 + Math.floor(next() * 500);
      const width = Math.floor(next() * 200);
      runs = Array.from({ length: 5 }, () => centre + Math.floor(next() * (width + 1)));
      threshold = limit + Math.max(50, Math.max(...runs) - Math.min(...runs));
    } while (runs.some((run) => run === limit || run === threshold));
    const expected = runs.every((run) => run <= limit) ? 'PASS' : runs.every((run) => run > threshold) ? 'FAIL' : 'INCONCLUSIVE';
    const result = judgeLimit({ limit, runs, fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
    assert.equal(result.status, expected, `case ${index}, runs ${runs}: ${JSON.stringify(result)}`);
    near(result.margin, (threshold - limit) / limit, `case ${index}, runs ${runs}`);
    if (expected === 'INCONCLUSIVE') assert.deepEqual(result.runs, runs, `case ${index}`);
    const reversed = judgeLimit({ limit, runs: [...runs].reverse(), fingerprint: REFERENCE, loads: unloaded(), idle: spare() });
    assert.equal(reversed.status, expected, `case ${index} reversed`);
  }
});


test('AC3 #1830.7a035631 with two cores idle in each run, a passing set reads PASS and a failing set FAIL whatever load is given beside them', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (const loads of [unloaded(), loadedAt(0.5), loadedAt(200), loadedAt(LOADED)]) {
    const what = `loads ${JSON.stringify(loads[0])} in each run, idle ${SPARE}`;
    const passing = judgeLimit({ limit: 100, runs: PASSING, fingerprint: REFERENCE, loads, idle: spare() });
    assert.equal(passing.status, 'PASS', `${what}, runs ${PASSING}: ${JSON.stringify(passing)}`);
    const failing = judgeLimit({ limit: 100, runs: FAIL_SPREAD, fingerprint: REFERENCE, loads, idle: spare() });
    assert.equal(failing.status, 'FAIL', `${what}, runs ${FAIL_SPREAD}: ${JSON.stringify(failing)}`);
  }
});

test('AC3 #1830.7a035631 a run with under one core idle makes a budget INCONCLUSIVE beside an idle load, naming the run and its idle: a passing set and a failing set are readings, with all five attached', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (let run = 0; run < 5; run++) {
    const idle = spare();
    idle[run] = SHORT;
    for (const runs of [PASSING, FAIL_SPREAD]) {
      const result = judgeLimit({ limit: 100, runs, fingerprint: REFERENCE, loads: unloaded(), idle });
      const what = `run ${run + 1} left ${SHORT} thousandths of a core idle, runs ${runs}: ${JSON.stringify(result)}`;
      assert.equal(result.status, 'INCONCLUSIVE', what);
      assert.deepEqual(result.runs, runs, what);
      assert.match(String(result.reason ?? ''), new RegExp(`\\brun ${run + 1}\\b`), `the reason names the run: ${what}`);
      assert.match(String(result.reason ?? ''), /\b800\b|\b0\.8\b/, `the reason gives its idle: ${what}`);
    }
  }
  const atOneCore = judgeLimit({ limit: 100, runs: PASSING, fingerprint: REFERENCE, loads: unloaded(), idle: [1000, 1000, 1000, 1000, 1000] });
  assert.equal(atOneCore.status, 'PASS', `one core idle in each run is not loaded: ${JSON.stringify(atOneCore)}`);
});

test('AC3 #1830.7a035631 a call with no idle, or idle that can\'t be read, makes a budget INCONCLUSIVE saying the cores weren\'t read: it never passes or fails', async () => {
  const { judgeLimit } = await api('judgeLimit');
  for (const runs of [PASSING, FAIL_SPREAD]) {
    for (const call of [{}, { idle: undefined }, { idle: null }]) {
      const given = { limit: 100, runs, fingerprint: REFERENCE, loads: unloaded(), ...call };
      const result = judgeLimit({ ...given });
      const what = `idle ${JSON.stringify(call.idle ?? null)}, runs ${runs}: ${JSON.stringify(result)}`;
      assert.equal(result.status, 'INCONCLUSIVE', what);
      assert.deepEqual(result.runs, runs, what);
      assert.match(String(result.reason ?? ''), WEREN_T_READ, what);
    }
    const broken = [
      [],
      spare(4),
      spare(6),
      [...spare(4), null],
      [...spare(4), undefined],
      [...spare(2), NaN, ...spare(2)],
      [...spare(2), -1, ...spare(2)],
      [...spare(2), Infinity, ...spare(2)],
      [...spare(2), '2000', ...spare(2)],
    ];
    for (const idle of broken) {
      const result = judgeLimit({ limit: 100, runs, fingerprint: REFERENCE, loads: unloaded(), idle });
      assert.ok(NOT_JUDGED.includes(result.status), `idle ${JSON.stringify(idle)}, runs ${runs}: ${JSON.stringify(result)}`);
    }
  }
});
