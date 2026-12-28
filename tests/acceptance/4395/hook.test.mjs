import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildDeepHook, buildOpens, denied, guardEntries, guardedCommand, hookRun, opensOf, runCli, scratch, shownRun, startHub } from './helpers.mjs';

const GUARDS = 100;
const WARM = 30;
const LIMIT_US = 100;

async function installed(t) {
  const base = scratch(t, '/tmp/h4395-');
  const home = join(base, 'h');
  const root = join(home, '.deepbuild');
  const work = join(base, 'w');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(work);
  writeFileSync(join(root, 'rules.json'), '{"v":1,"entries":{}}\n');
  writeFileSync(join(root, 'config.json'), '{}\n');
  buildDeepHook();
  const hub = startHub(home);
  try {
    const ready = await hub.ready;
    if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start:\n${hub.stderr().slice(-3000)}`);
    const file = join(base, 'guards.json');
    writeFileSync(file, `${JSON.stringify(guardEntries(GUARDS))}\n`);
    const added = await runCli(['guard', 'add', file], home, { DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') });
    if (added.code !== 0) throw Error(`BLOCKED: deep guard add of ${GUARDS} entries exited ${added.code}: ${added.stderr.slice(-1500)}`);
  } finally {
    await hub.stop();
  }
  const installedCount = Object.keys(JSON.parse(readFileSync(join(root, 'rules.json'), 'utf8')).entries).filter((name) => name.startsWith('test-guard-')).length;
  if (installedCount !== GUARDS) throw Error(`BLOCKED: rules.json holds ${installedCount} of the ${GUARDS} test guard entries`);
  return { base, home, root, work };
}

test('AC2: deep-hook PreToolUse with 100 installed guard rules reads rules.bin in < 100 us on warm steady state and reads config.json at most once', { timeout: 1_800_000 }, async (t) => {
  const { base, home, root, work } = await installed(t);
  assert.ok(existsSync(join(root, 'rules.bin')), `the hub wrote rules.json with ${GUARDS} guard entries and no ~/.deepbuild/rules.bin beside it`);
  const hook = buildDeepHook({ release: true });
  const lib = buildOpens(base);
  const log = join(base, 'opens.log');
  for (let i = 0; i < 3; i++) hookRun(hook, home, work, guardedCommand(GUARDS - 1));
  const report = [];
  const binUs = [];
  for (let i = 0; i < WARM; i++) {
    const r = hookRun(hook, home, work, guardedCommand(GUARDS - 1), { OPENS_4395: log, DYLD_INSERT_LIBRARIES: lib });
    if (!denied(r)) report.push(`run ${i}: the guarded call was not denied: ${shownRun(r)}`);
    const seen = opensOf(log, r.pid);
    if (!seen.lines) throw Error('BLOCKED: the open/close probe saw nothing of deep-hook (DYLD_INSERT_LIBRARIES did not reach it)');
    if (seen.rulesBin.length === 0) report.push(`run ${i}: rules.bin was not opened`);
    binUs.push(...seen.rulesBin.map((read) => read.us));
    if (seen.config.length > 1) report.push(`run ${i}: config.json was opened ${seen.config.length} times`);
  }
  const slowest = Math.max(...binUs);
  t.diagnostic(`rules.bin reads over ${WARM} warm runs: max ${slowest.toFixed(1)} us, ${binUs.length} reads`);
  if (binUs.length && !(slowest < LIMIT_US)) report.push(`rules.bin took ${slowest.toFixed(1)} us from open to mapped or closed, at least ${LIMIT_US} us; every read: ${binUs.map((us) => us.toFixed(1)).join(', ')}`);
  assert.deepEqual(report, [], report.join('\n'));
});

function staleCase(root) {
  const file = join(root, 'rules.json');
  const before = statSync(file);
  const text = readFileSync(file, 'utf8');
  const changed = text.replace('run:echo guard-0-call', 'run:echo ghard-0-call');
  if (changed === text) throw Error('BLOCKED: rules.json holds no guard-0 entry to change');
  writeFileSync(file, changed);
  utimesSync(file, before.atime, new Date(before.mtimeMs + 5000));
  return 'echo ghard-0-call now';
}

test('AC2: deep-hook fails closed at once when rules.json is edited to unreadable, when rules.bin is stale, and when rules.bin is corrupted', { timeout: 1_800_000 }, async (t) => {
  const { home, root, work } = await installed(t);
  const bin = join(root, 'rules.bin');
  assert.ok(existsSync(bin), `the hub wrote rules.json with ${GUARDS} guard entries and no ~/.deepbuild/rules.bin beside it`);
  const hook = buildDeepHook();
  const snapshot = readFileSync(bin);
  const json = readFileSync(join(root, 'rules.json'));
  const report = [];
  const check = (what, command) => {
    const r = hookRun(hook, home, work, command);
    if (!denied(r)) report.push(`${what}: \`${command}\` was not denied: ${shownRun(r)}`);
  };
  check('warm', guardedCommand(7));

  writeFileSync(join(root, 'rules.json'), '{"v":1,"entries":{"test-guard-0":');
  check('rules.json edited to unreadable', 'echo nothing-guards-this');
  writeFileSync(join(root, 'rules.json'), json);
  writeFileSync(bin, snapshot);

  check('rules.bin stale, rules.json edited to a new guard', staleCase(root));
  writeFileSync(join(root, 'rules.json'), json);
  writeFileSync(bin, snapshot);

  const corrupted = Buffer.from(snapshot);
  for (let i = 8; i < corrupted.length; i += 7) corrupted[i] ^= 0x5a;
  writeFileSync(bin, corrupted);
  check('rules.bin corrupted', guardedCommand(GUARDS - 1));
  writeFileSync(bin, snapshot.subarray(0, snapshot.length >> 1));
  check('rules.bin cut in half', guardedCommand(GUARDS - 1));
  assert.deepEqual(report, [], report.join('\n'));
});

test('AC2: a planted hook that ignores a stale rules.bin digest (plant-stale-rules-bin) fails the stale check', { timeout: 1_800_000 }, async (t) => {
  const { home, root, work } = await installed(t);
  assert.ok(existsSync(join(root, 'rules.bin')), `the hub wrote rules.json with ${GUARDS} guard entries and no ~/.deepbuild/rules.bin beside it`);
  const planted = buildDeepHook({ feature: 'plant-stale-rules-bin' });
  const warm = hookRun(planted, home, work, guardedCommand(7));
  assert.ok(denied(warm), `the planted hook must still deny a guarded call while rules.bin is current: ${shownRun(warm)}`);
  const command = staleCase(root);
  const r = hookRun(planted, home, work, command);
  assert.ok(!denied(r), `the planted hook, reading the stale rules.bin, must let \`${command}\` through, which the stale check then catches: ${shownRun(r)}`);
});
