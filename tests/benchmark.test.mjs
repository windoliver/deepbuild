import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { compare, judgeLimit, judgeMachine, judgeTask, measure, measureOnce, parseCpuMs, parsePeakRss, summarize, validateBudgets } from '../scripts/benchmark.mjs';
import { idleMark, idleSince, judgeWork } from '../scripts/benchmark.mjs';

const budget = { id: 'startup', command: ['binary'], margin: 0.5, limits: { peakBytes: 10_000_000 }, initialReason: 'First measured executable in issue #12.' };
const config = { tasks: [budget] };

test('quantiles and peak memory preserve values under reordered samples', () => {
  const samples = [1, 2, 3, 4, 5].map((ms) => ({ ms, peakBytes: ms * 100 }));
  const expected = { p50Ms: 3, p95Ms: 5, peakBytes: 500 };
  for (let shift = 0; shift < samples.length; shift++) {
    const rotated = [...samples.slice(shift), ...samples.slice(0, shift)];
    assert.deepEqual(summarize(rotated), expected);
    assert.deepEqual(summarize(rotated.reverse()), expected);
  }
  assert.throws(() => summarize([]), /samples/);
  assert.throws(() => summarize([{ ms: NaN, peakBytes: 1 }]), /sample/);
});

test('native peak RSS parses bytes on macOS and KiB on Linux without accepting missing readings', () => {
  for (let value = 1; value <= 100; value++) {
    assert.equal(parsePeakRss(`  ${value}  maximum resident set size\n`, 'darwin'), value);
    assert.equal(parsePeakRss(`peak_rss_kb=${value}\n`, 'linux'), value * 1024);
  }
  for (const invalid of ['', 'peak_rss_kb=NaN', 'peak_rss_kb=-1', 'peak_rss_kb=0']) {
    assert.throws(() => parsePeakRss(invalid, 'linux'), /peak RSS/);
  }
});

test('CPU time parses user plus system seconds on macOS and Linux without accepting missing readings', () => {
  for (const [user, sys] of [[0, 0], [0.01, 0.02], [1.5, 0.25], [123.45, 6.78]]) {
    const expected = Math.round((user + sys) * 1000);
    assert.equal(parseCpuMs(`        9.99 real  ${user.toFixed(2)} user  ${sys.toFixed(2)} sys\n  1  maximum resident set size\n`, 'darwin'), expected);
    assert.equal(parseCpuMs(`Command exited with non-zero status 1\npeak_rss_kb=1\ncpu_s=${user.toFixed(2)} ${sys.toFixed(2)}\n`, 'linux'), expected);
  }
  for (const invalid of ['', 'cpu_s=x y', 'cpu_s=-1 0', 'peak_rss_kb=1']) {
    assert.throws(() => parseCpuMs(invalid, 'linux'), /CPU time/);
  }
  assert.throws(() => parseCpuMs('  1  maximum resident set size', 'darwin'), /CPU time/);
});

test('a measured command reports the CPU it used, not the time it waited', () => {
  const waiting = measureOnce(['sleep', '0.3'], process.cwd());
  assert.ok(waiting.elapsedMs >= 300 && waiting.cpuMs < 100, JSON.stringify(waiting));
  const busy = measureOnce([process.execPath, '-e', 'const start = process.cpuUsage(); for (let used; (used = process.cpuUsage(start)).user + used.system < 300_000;);'], process.cwd());
  assert.ok(busy.cpuMs >= 300, JSON.stringify(busy));
});

test('first measurement names its reason, while established budgets cannot disappear or change', () => {
  validateBudgets(config, null);
  validateBudgets(config, structuredClone(config));
  assert.throws(() => validateBudgets({ tasks: [] }, config), /startup/);
  for (const change of [{ margin: 5 }, { initialReason: 'Reset' }, { limits: {} }, { command: ['other'] }]) {
    assert.throws(() => validateBudgets({ tasks: [{ ...budget, ...change }] }, config), /startup/);
  }
  assert.throws(() => validateBudgets({ tasks: [{ ...budget, initialReason: '' }] }, null), /reason/);
  const initial = compare(budget, { p50Ms: 1, p95Ms: 2, peakBytes: 500 }, null);
  assert.equal(initial.status, 'INITIAL');
  assert.equal(initial.reason, budget.initialReason);
});

test('an established task may name the criteria it proves, while its numbers stay frozen (#1874)', () => {
  const named = { ...budget, criteria: ['#12.eb2649f7'] };
  validateBudgets({ tasks: [named] }, config);
  validateBudgets({ tasks: [{ ...named, criteria: ['#12.f9ab1605'] }] }, { tasks: [named] });
  validateBudgets(config, { tasks: [named] });
  for (const change of [{ margin: 5 }, { limits: {} }, { command: ['other'] }]) {
    assert.throws(() => validateBudgets({ tasks: [{ ...named, ...change }] }, config), /startup/);
  }
});

test('a task judged only by its targets holds targets and no limits, and judging it runs its command in no timed round (#2677)', () => {
  const directory = mkdtempSync(join(tmpdir(), 'deep-benchmark-targets-'));
  try {
    const runs = join(directory, 'runs');
    const alone = { ...budget, command: ['/bin/sh', '-c', `echo run >> ${runs}`], limits: {}, targets: { grewBytes: 1_000_000 }, targetsOnly: true };
    validateBudgets({ tasks: [alone] }, null);
    for (const wrong of [{ targetsOnly: 'yes' }, { limits: { peakBytes: 10_000_000 } }, { targets: undefined }]) {
      assert.throws(() => validateBudgets({ tasks: [{ ...alone, ...wrong }] }, null), /targetsOnly/, JSON.stringify(wrong));
    }
    const judged = judgeTask(alone, undefined, directory, directory);
    assert.equal(existsSync(runs) ? readFileSync(runs, 'utf8').split('\n').filter(Boolean).length : 0, 0, 'its command ran in timed rounds or limit runs');
    assert.deepEqual([judged.now, judged.limits, judged.regression], [null, {}, null]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a cap, or a p50 or peak-memory regression, fails even when another metric improves', () => {
  const base = { p50Ms: 10, p95Ms: 20, peakBytes: 1000 };
  assert.equal(compare(budget, base, base).status, 'PASS');
  for (const metric of ['p50Ms', 'peakBytes']) {
    assert.throws(() => compare(budget, { ...base, [metric]: base[metric] * 2 }, base), new RegExp(metric));
  }
  assert.throws(() => compare(budget, { ...base, peakBytes: 10_000_000 }, null), /peakBytes/);
});

test('a slow tail alone is not a regression, while p95 keeps its absolute cap', () => {
  const base = { p50Ms: 10, p95Ms: 20, peakBytes: 1000 };
  const tail = { ...base, p95Ms: 60 };
  assert.equal(compare(budget, tail, base).status, 'PASS');
  assert.throws(() => compare({ ...budget, limits: { p95Ms: 50 } }, tail, base), /p95Ms/);
});

test('real process measurements reject a slower program and a failed command', () => {
  const [slow, fast] = measure(['sleep', '0.1'], process.cwd(), { command: ['true'], cwd: process.cwd() });
  assert.ok(slow.p50Ms >= 100 && slow.p95Ms >= slow.p50Ms && fast.peakBytes > 0);
  assert.throws(() => compare({ ...budget, limits: {} }, slow, fast), /p50Ms/);
  assert.throws(() => measure([process.execPath, '-e', 'process.exit(9)'], process.cwd()), /exited 9/);
});

test('a single workload measurement keeps failed check output and status for later lanes', () => {
  const result = measureOnce([process.execPath, '-e', 'console.log("check failed"); process.exit(7)'], process.cwd());
  assert.equal(result.status, 7);
  assert.match(result.output, /check failed/);
  assert.ok(result.elapsedMs > 0 && result.peakBytes > 0);
});

// #1322: spawnSync stops only /usr/bin/time, so a check stopped past its allowance kept building in perf's kept copy.
test('a run stopped at its timeout or output limit leaves no process it started', { timeout: 60_000 }, async (t) => {
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return error.code !== 'ESRCH';
    }
  };
  // The flood ignores the broken pipe it meets once the run is stopped, so only a signal ends the child.
  for (const [code, flood] of [['ETIMEDOUT', ''], ['ENOBUFS', "process.stdout.on('error', () => {}).write('x'.repeat(33 * 2 ** 20));"]]) {
    const directory = mkdtempSync(join(tmpdir(), 'deep-benchmark-stop-'));
    const pids = join(directory, 'pids');
    const record = `require('fs').appendFileSync(${JSON.stringify(pids)}, process.pid + '\\n');`;
    // The measured command records its PID, starts a child that records its own, and both wait forever.
    const child = `${record} ${flood} setInterval(() => {}, 1000);`;
    const command = [process.execPath, '-e', `${record} require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'inherit' }); setInterval(() => {}, 1000);`];
    let started = [];
    t.after(() => {
      for (const pid of started) if (alive(pid)) process.kill(pid, 'SIGKILL');
      rmSync(directory, { recursive: true, force: true });
    });
    assert.throws(() => measureOnce(command, directory, false, 5_000), (error) => error.code === code);
    // Only real PIDs: a 0 or negative one would make the cleanup's kill reach a whole process group.
    started = readFileSync(pids, 'utf8').trim().split('\n').map(Number).filter((pid) => Number.isSafeInteger(pid) && pid > 1);
    assert.equal(started.length, 2, `${code}: both processes started before the run was stopped`);
    for (let waited = 0; waited < 2_000 && started.some(alive); waited += 50) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(started.filter(alive), [], `${code}: processes the run started are still running`);
  }
});

test('the measured preflight workload has its own frozen time and peak-memory budgets', () => {
  const preflight = { margin: 0.5, limits: { elapsedMs: 300_000 }, initialReason: 'First complete local workload measurement.' };
  const withWorkload = { ...config, preflight };
  validateBudgets(withWorkload, structuredClone(withWorkload));
  assert.throws(() => validateBudgets(config, withWorkload), /preflight/);
  assert.throws(() => validateBudgets({ ...config, preflight: { ...preflight, margin: 5 } }, withWorkload), /preflight/);
  const workload = { id: 'preflight', ...preflight };
  const base = { elapsedMs: 100, peakBytes: 1000 };
  assert.equal(compare(workload, base, base, ['elapsedMs', 'peakBytes']).status, 'PASS');
  for (const metric of Object.keys(base)) {
    assert.throws(() => compare(workload, { ...base, [metric]: base[metric] * 2 }, base, ['elapsedMs', 'peakBytes']), new RegExp(metric));
  }
  assert.throws(() => compare(workload, { elapsedMs: 300_000, peakBytes: 1000 }, null, ['elapsedMs', 'peakBytes']), /elapsedMs/);
});

test('a preflight budget that already moved once moves again only by an approved proposal that records a measured full run (#3137)', () => {
  const preflight = { margin: 0.5, limits: { elapsedMs: 900_000 }, initialReason: 'First complete local workload measurement.', changeReason: 'Raised from 300 s once.' };
  const base = { ...config, preflight };
  const run = { date: '2026-11-23', machine: 'Mac17,10', load: 3.5, elapsedMs: 1_620_000 };
  const moved = { ...config, preflight: { ...preflight, limits: { elapsedMs: 1_800_000 }, changeReason: 'Raised to 1,800 s by the full run measured on 2026-11-23.', measured: run } };
  const approval = 'benchmarks/budgets.json › preflight › elapsedMs 900000 → 1800000';
  validateBudgets(moved, base, [approval]);
  // With no approval, or one for another move, the move is refused, naming the item that would approve it.
  assert.throws(() => validateBudgets(moved, base), new RegExp(`preflight.*Approves: ${approval}`));
  assert.throws(() => validateBudgets(moved, base, ['benchmarks/budgets.json › preflight › elapsedMs 900000 → 1700000']), /Approves: benchmarks\/budgets\.json › preflight › elapsedMs 900000 → 1800000/);
  // An approved move that doesn't record a measured full run on a reference Mac at a load below its cores is refused.
  const unmeasured = [undefined, {}, { ...run, machine: 'Mac14,2' }, { ...run, load: 18 }, { ...run, load: undefined }, { ...run, date: 'yesterday' }, { ...run, elapsedMs: 0 }];
  for (const measured of unmeasured) assert.throws(() => validateBudgets({ ...moved, preflight: { ...moved.preflight, measured } }, base, [approval]), /preflight.*measured/, JSON.stringify(measured));
  // The run of an earlier move, or its reason, isn't this move's.
  const twice = { ...base, preflight: { ...moved.preflight } };
  const again = { ...config, preflight: { ...moved.preflight, limits: { elapsedMs: 2_400_000 }, changeReason: 'Raised again.' } };
  assert.throws(() => validateBudgets(again, twice, ['benchmarks/budgets.json › preflight › elapsedMs 1800000 → 2400000']), /preflight.*measured/);
  assert.throws(() => validateBudgets({ ...moved, preflight: { ...moved.preflight, changeReason: preflight.changeReason } }, base, [approval]), /preflight.*reason/);
  // Only the limits move: a wider margin or a new first reason is refused, approved or not.
  for (const change of [{ margin: 0.75 }, { initialReason: 'Reset' }]) assert.throws(() => validateBudgets({ ...moved, preflight: { ...moved.preflight, ...change } }, base, [approval]), /preflight/);
});

test('a CPU reading of 0 is a run shorter than time\'s 10 ms resolution, not a missing one (#1421)', () => {
  const workload = { id: 'preflight', margin: 0.5, limits: {} };
  const keys = ['cpuMs', 'peakBytes'];
  // A bare node start reads cpu_s=0.00 0.00 now and then, on either side.
  for (const [current, base] of [[0, 0], [10, 0], [0, 10], [20, 10]]) {
    assert.equal(compare(workload, { cpuMs: current, peakBytes: 1 }, { cpuMs: base, peakBytes: 1 }, keys).status, 'PASS', `${current} against ${base}`);
  }
  assert.equal(compare(workload, { cpuMs: 0, peakBytes: 1 }, null, keys).status, 'INITIAL');
  // Past the 20 ms the base's reading can hide, plus the margin, a regression still fails.
  assert.equal(compare(workload, { cpuMs: 30, peakBytes: 1 }, { cpuMs: 0, peakBytes: 1 }, keys).status, 'PASS');
  assert.throws(() => compare(workload, { cpuMs: 31, peakBytes: 1 }, { cpuMs: 0, peakBytes: 1 }, keys), /cpuMs 31 regressed beyond base 0 \+ 50%, allowing 20 ms for time's truncation/);
  // The 20 ms counts toward the base, so the margin scales it.
  assert.equal(compare({ ...workload, margin: 0 }, { cpuMs: 20, peakBytes: 1 }, { cpuMs: 0, peakBytes: 1 }, keys).status, 'PASS');
  assert.throws(() => compare({ ...workload, margin: 0 }, { cpuMs: 21, peakBytes: 1 }, { cpuMs: 0, peakBytes: 1 }, keys), /cpuMs 21 regressed/);
  assert.throws(() => compare(workload, { cpuMs: 1600, peakBytes: 1 }, { cpuMs: 980, peakBytes: 1 }, keys), /cpuMs 1600 regressed/);
  // No reading is still missing, on either side; 0 is a reading only for CPU time.
  for (const absent of [undefined, NaN, -10]) {
    assert.throws(() => compare(workload, { cpuMs: absent, peakBytes: 1 }, { cpuMs: 0, peakBytes: 1 }, keys), /missing cpuMs/);
    assert.throws(() => compare(workload, { cpuMs: 0, peakBytes: 1 }, { cpuMs: absent, peakBytes: 1 }, keys), /missing base cpuMs/);
  }
  assert.throws(() => compare(workload, { cpuMs: 0, peakBytes: 0 }, { cpuMs: 0, peakBytes: 1 }, keys), /missing peakBytes/);
  assert.throws(() => compare(workload, { cpuMs: 0, peakBytes: 1 }, { cpuMs: 0, peakBytes: 0 }, keys), /missing base peakBytes/);
  assert.throws(() => compare(workload, { elapsedMs: 0, peakBytes: 1 }, { elapsedMs: 1, peakBytes: 1 }, ['elapsedMs', 'peakBytes']), /missing elapsedMs/);
  // The 20 ms is CPU time's alone.
  assert.throws(() => compare({ ...workload, margin: 0 }, { elapsedMs: 21, peakBytes: 21 }, { elapsedMs: 20, peakBytes: 20 }, ['elapsedMs']), /elapsedMs 21 regressed beyond base 20 \+ 0%$/);
  assert.throws(() => compare({ ...workload, margin: 0 }, { elapsedMs: 1, peakBytes: 21 }, { elapsedMs: 1, peakBytes: 20 }, ['peakBytes']), /peakBytes 21 regressed beyond base 20 \+ 0%$/);
});

test('an established harness budget cannot disappear or change, so it can never switch its lane off', () => {
  const harness = { limits: { sessionMs: 60_000, wholeMs: 600_000 }, margin: 1, initialReason: 'First harness measurement in issue #48.' };
  const withHarness = { ...config, harness };
  validateBudgets(withHarness, null);
  validateBudgets(withHarness, structuredClone(withHarness));
  assert.throws(() => validateBudgets(config, withHarness), /harness/);
  for (const change of [{ margin: 5 }, { limits: { sessionMs: 120_000, wholeMs: 600_000 } }, { initialReason: 'Reset' }])
    assert.throws(() => validateBudgets({ ...config, harness: { ...harness, ...change } }, withHarness), /harness/);
});

// The design names four reference Macs (design: The reference Mac). A budget counts on any of them;
// anywhere else it is a reading, and the reason names every machine.
test('a budget counts on any reference Mac and is a reading on any other', () => {
  const conditions = { power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '23H723' };
  const pro = { model: 'Mac15,7', chip: 'Apple M3 Pro', memoryBytes: 36 * 2 ** 30, ...conditions };
  const air = { model: 'Mac15,12', chip: 'Apple M3', memoryBytes: 16 * 2 ** 30, ...conditions };
  const max = { model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * 2 ** 30, ...conditions };
  const m6 = { model: 'Mac18,1', chip: 'Apple M6', memoryBytes: 32 * 2 ** 30, ...conditions };
  const within = [90, 92, 95, 91, 99], over = [110, 111, 110, 112, 111];
  const loads = within.map(() => ({ start: 0.5, end: 0.5 }));
  const idle = within.map(() => 4000);
  for (const machine of [pro, air, max, m6]) {
    assert.equal(judgeLimit({ limit: 100, runs: within, fingerprint: machine, loads, idle }).status, 'PASS', machine.model);
    assert.equal(judgeLimit({ limit: 100, runs: over, fingerprint: machine, loads, idle }).status, 'FAIL', machine.model);
    assert.equal(judgeMachine(machine).status, 'PASS', machine.model);
  }
  // The Air's chip with the Pro's memory, or the other way round, is neither machine.
  // So is the M5 Max's model with an M3's chip or memory.
  for (const mixed of [{ ...air, memoryBytes: pro.memoryBytes }, { ...pro, chip: air.chip }, { ...air, model: 'Mac15,13' },
    { ...max, chip: pro.chip }, { ...max, memoryBytes: pro.memoryBytes }, { ...m6, chip: max.chip }, { ...m6, memoryBytes: air.memoryBytes }]) {
    for (const result of [judgeLimit({ limit: 100, runs: within, fingerprint: mixed, loads, idle }), judgeMachine(mixed)]) {
      assert.equal(result.status, 'INCONCLUSIVE', JSON.stringify(mixed));
      assert.match(result.reason, /Mac15,7/);
      assert.match(result.reason, /Mac15,12/);
      assert.match(result.reason, /Mac17,10/);
      assert.match(result.reason, /Mac18,1/);
      assert.ok(result.reason.includes(`model is ${JSON.stringify(mixed.model)}, chip is ${JSON.stringify(mixed.chip)}, memoryBytes is ${mixed.memoryBytes}`), result.reason);
    }
  }
  // Conditions still hold on both.
  assert.equal(judgeLimit({ limit: 100, runs: within, fingerprint: { ...air, power: 'battery' }, loads, idle }).status, 'INCONCLUSIVE');
  for (const unfit of [{ power: 'battery' }, { lowPowerMode: true }, { thermalState: 'fair' }, { macosBuild: null }])
    assert.equal(judgeMachine({ ...air, ...unfit }).status, 'INCONCLUSIVE', JSON.stringify(unfit));
  assert.match(judgeLimit({ limit: 100, runs: within, fingerprint: air, loads }).reason, /the cores weren't read/);
});

test("#2332: no more than main passes a change within main's own run-to-run spread and fails a real increase", () => {
  const m6 = { model: 'Mac18,1', chip: 'Apple M6', memoryBytes: 32 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '23H723' };
  const mib = (values) => values.map((v) => Math.round(v * 2 ** 20));
  const main = mib([140.70, 140.58, 140.44, 140.44, 140.47]);
  const change = mib([140.06, 140.75, 140.88, 140.16, 140.70]);
  const loads = main.map(() => ({ start: 37, end: 37 }));
  const idle = main.map(() => 10_760);
  const judged = (runs, extra = { main }) => judgeLimit({ limit: Math.max(...main), runs, fingerprint: m6, loads, idle, ...extra });
  assert.equal(judged(change, {}).status, 'INCONCLUSIVE');
  const equal = judged(change);
  assert.equal(equal.status, 'PASS', equal.reason);
  assert.equal(equal.limit, Math.max(...main));
  assert.equal(equal.margin, (Math.max(...main) - Math.min(...main)) / Math.max(...main));
  assert.ok(equal.margin < 0.002, String(equal.margin));
  const line = Math.max(...main) * (1 + equal.margin);
  assert.equal(judged(main.map(() => Math.ceil(line) + 1)).status, 'FAIL');
  assert.equal(judged(main.map(() => Math.floor(line))).status, 'PASS');
  assert.equal(judged(mib([256, 256, 256, 256, 256])).status, 'FAIL');
  assert.equal(judged(change.map((v) => Math.round(v * 1.06))).status, 'FAIL');
  assert.equal(judged(change.map((v, k) => (k === 0 ? Math.round(v * 1.06) : v))).status, 'INCONCLUSIVE');
  const wide = mib([100, 120, 110, 105, 115]);
  assert.equal(judged(mib([125, 128, 130, 126, 129]), { main: wide }).status, 'PASS');
  assert.equal(judged(mib([145, 146, 147, 145, 146]), { main: wide }).status, 'FAIL');
  assert.equal(judged(change, { main: main.slice(0, 4) }).status, 'BLOCKED');
});

// #1404: what the real benches do. Each of these left a parent's child time unaccounted for until it was
// handled, and read as an uncounted child: a bare name walked along PATH, a clean environment, a child
// nothing waits for that finishes in time, and ps, whose count no one can read.
test('a command counts whole however its children were started', { skip: process.platform !== 'darwin' }, () => {
  const cases = {
    'a bare name walked along PATH': "spawnSync('sh', ['-c', ':'], { env: { PATH: '/nonexistent:/also/not:/bin' } })",
    'a clean environment': `spawnSync(process.execPath, ['-e', "require('node:child_process').spawnSync('/usr/bin/true')"], { env: {} })`,
    // Its parent leaves first, so no one is left to reap it: it reports itself, in time for the end of the run.
    'a child nothing waits for': `spawnSync(process.execPath, ['-e', "require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 300)'], { detached: true, stdio: 'ignore' }).unref()"]); await new Promise((done) => setTimeout(done, 3000))`,
    ps: "spawnSync('/bin/ps', ['-p', '1'])",
  };
  for (const [name, script] of Object.entries(cases)) {
    const run = measureOnce([process.execPath, '--input-type=module', '-e', `import { spawn, spawnSync } from 'node:child_process'; ${script};`], process.cwd());
    assert.equal(run.status, 0, `${name}: ${run.output}`);
    assert.deepEqual(run.uncounted, [], name);
    assert.ok(run.instructions > 0, `${name}: ${run.instructions}`);
  }
});

// #1405: what waits counts its waiting, so a count run at another QoS doesn't compare. awk waits on nothing, and both
// sides start it through taskpolicy, so their counts match and alone read PASS; one side lowered still reads
// INCONCLUSIVE, naming the QoS.
test('a budget whose sides ran at different QoS reads INCONCLUSIVE, never PASS', { skip: process.platform !== 'darwin' }, () => {
  const awk = ['/usr/bin/awk', 'BEGIN { for (i = 0; i < 1000000; i++) s += i }'];
  const task = { id: 'lowered', command: ['/usr/sbin/taskpolicy', '-c', 'utility', ...awk], margin: 1000, limits: {}, initialReason: 'A test.' };
  const { instructions } = judgeTask(task, { ...task, command: ['/usr/sbin/taskpolicy', '-t', '0', '-l', '0', ...awk] }, process.cwd(), process.cwd());
  assert.equal(instructions.status, 'INCONCLUSIVE', JSON.stringify(instructions));
  assert.match(instructions.reason, /utility QoS and the merge base \d+% at legacy.*the counts alone read PASS/, instructions.reason);
});

test('a benchmark\'s first report is compared as before, and one that stops reporting, or reports a count on one side only, reads INCONCLUSIVE (#3537)', () => {
  assert.equal(judgeWork('first', { records: 3000 }, undefined), null);
  const stopped = judgeWork('stopped', undefined, { records: 3000 });
  assert.equal(stopped?.status, 'INCONCLUSIVE', JSON.stringify(stopped));
  assert.match(stopped.reason, /the change's runs report no work and the merge base's records 3000/);
  const added = judgeWork('added', { records: 3000, bytes: 5 }, { records: 3000 });
  assert.equal(added?.status, 'INCONCLUSIVE', JSON.stringify(added));
  assert.match(added.reason, /bytes is 5 on the change and none on the merge base/);
  assert.equal(judgeWork('added', { records: 3000, bytes: 5 }, { records: 3000 }, ['benchmarks/budgets.json › added › work.bytes none → 5'])?.status, 'PASS');
});

test('sides that report unlike work are not compared, a rise included (#3537)', () => {
  const counting = (rounds, records) => ['/bin/sh', '-c', `i=0; while [ $i -lt ${rounds} ]; do i=$((i+1)); done; echo '{"work":{"records":${records}}}'`];
  const task = (command) => ({ id: 'grown', command, margin: 0.5, limits: {}, initialReason: 'A test.' });
  const base = task(counting(2_000, 3));
  const like = judgeTask(task(counting(30_000, 3)), base, process.cwd(), process.cwd());
  assert.match(String(like.regression), /regressed beyond base/, JSON.stringify(like.work));
  const unlike = judgeTask(task(counting(30_000, 45)), base, process.cwd(), process.cwd());
  assert.equal(unlike.work?.status, 'INCONCLUSIVE', JSON.stringify(unlike.work));
  assert.deepEqual([unlike.regression, unlike.instructions, unlike.outcome?.status], [null, null, 'INCONCLUSIVE']);
});

test('a timing shorter than 100 ms has its idle cores read over a window waited out to 100 ms from its mark (#1121)', () => {
  const mark = idleMark();
  const idle = idleSince(mark);
  const moved = cpus().map(({ times }, k) => times.user + times.nice + times.sys + times.irq + times.idle - mark.ticks[k].all);
  assert.ok(Number.isInteger(idle) && idle >= 0 && idle <= cpus().length * 1000, `the idle cores read at once are ${idle}, not thousandths of a core within the machine's ${cpus().length} cores`);
  assert.ok(Math.max(...moved) >= 50, `no core's counted time moved more than ${Math.max(...moved)} ms from the mark to the reading, under half the 100 ms window they resolve`);
});
