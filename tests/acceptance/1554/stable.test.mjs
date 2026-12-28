import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { conditions, fiveMedians, fixture, loaded, loadedAboveCores, macOnly, percent, readerUrl, root, scratch, spreadOf } from './helpers.mjs';

const WITHIN = 0.005;

async function judgeFive(t, run) {
  macOnly();
  const before = conditions();
  const thread = run('thread');
  const threadSpread = spreadOf(thread);
  const cpu = run('cpu');
  const cpuSpread = spreadOf(cpu);
  const after = conditions();
  t.diagnostic(`thread counts: medians ${thread.join(', ')}, ${percent(threadSpread)} apart; planted CPU-time reader: medians ${cpu.join(', ')}, ${percent(cpuSpread)} apart`);
  assert.ok(threadSpread <= WITHIN, `the five processes' medians are ${percent(threadSpread)} apart, not within 0.5%: ${thread.join(', ')}`);
  if (!loaded(before, after) && cpuSpread <= WITHIN) {
    loadedAboveCores(t, before, after);
    return;
  }
  assert.ok(cpuSpread > WITHIN, `a planted reader backed by CPU time gives medians ${percent(cpuSpread)} apart, within 0.5%, so the check can't tell it from a count: ${cpu.join(', ')}`);
  loadedAboveCores(t, before, after);
}

test('#1554.ca0647f1 a fixed region run 200 times in each of 5 fresh processes, at load above the cores, gives medians within 0.5% in Node, and a planted reader backed by CPU time fails', { timeout: 1_200_000 }, async (t) => {
  await judgeFive(t, (reader) => fiveMedians([process.execPath, '--jitless', '--no-expose-wasm', fixture('region.mjs'), reader, readerUrl, '4300'], `Node, ${reader} reader`));
});

test('#1554.ca0647f1 a fixed region run 200 times in each of 5 fresh processes, at load above the cores, gives medians within 0.5% in Rust, and a planted reader backed by CPU time fails', { timeout: 1_200_000 }, async (t) => {
  macOnly();
  const out = scratch();
  const rustc = (...args) => {
    try {
      execFileSync('rustc', ['--edition', '2021', '-C', 'opt-level=2', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600_000 });
    } catch (error) {
      assert.fail(`rustc ${args.join(' ')} failed: ${String(error.stderr ?? error.message).slice(-3000)}`);
    }
  };
  rustc('--crate-type', 'rlib', '--crate-name', 'deep_cpu_time', '--out-dir', out, join(root, 'crates/deep-cpu-time/src/lib.rs'));
  const binary = join(out, 'region');
  rustc('--extern', `deep_cpu_time=${join(out, 'libdeep_cpu_time.rlib')}`, '-o', binary, fixture('region.rs'));
  await judgeFive(t, (reader) => fiveMedians([binary, reader, '250000'], `Rust, ${reader} reader`));
});
