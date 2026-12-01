import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const HOURS_2 = 2 * 60 * 60 * 1000;
const RUST_TEST_FILE = 'sweep_1847_imports';

interface RustTestRun {
  status: number | null;
  passed: boolean;
  shown: string;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function runRustTestOrThrowBlocked(rustTest: string, criterion: string): RustTestRun {
  const cargoHome = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
  const env = {
    ...process.env,
    PATH: [join(cargoHome, 'bin'), process.env.PATH ?? '', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    CARGO_HOME: cargoHome,
    RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'),
  };
  const run = spawnSync(
    'cargo',
    ['test', '--locked', '-p', 'deep-app', '--test', RUST_TEST_FILE, rustTest, '--', '--exact', '--nocapture', '--test-threads', '1'],
    { cwd: REPO, env, encoding: 'utf8', timeout: HOURS_2, maxBuffer: 256 * 1024 * 1024 },
  );
  const out = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
  const lines = out.split('\n');
  const verdicts = lines.filter((line) => /^FAIL #1847|^BLOCKED:|panicked at|^error/.test(line));
  const readings = lines.filter((line) => line.startsWith('#1847 '));
  const shown = [...readings, ...verdicts].join('\n');
  const tail = lines.slice(-40).join('\n');
  console.log(shown);
  if (run.error) throw Error(`BLOCKED: cargo didn't run: ${run.error.message}`);
  if (!/^running 1 test$/m.test(out) || !/^test result: /m.test(out)) {
    throw Error(`BLOCKED: the ${RUST_TEST_FILE} test ${rustTest} didn't build or run (cargo exited ${run.status}${run.signal ? `, signal ${run.signal}` : ''}):\n${lines.filter((line) => /^error|could not compile/.test(line)).slice(0, 20).join('\n') || tail}`);
  }
  const panickedWith = (verdict: string): boolean => new RegExp(`panicked at [^\\n]*:\\n${escaped(verdict)}`).test(out);
  if (panickedWith('BLOCKED:')) throw Error(`BLOCKED: ${lines.filter((line) => line.startsWith('BLOCKED:')).join('\n')}`);
  if (run.status !== 0 && !panickedWith(`FAIL ${criterion}:`)) {
    throw Error(`BLOCKED: ${rustTest} ended short of its verdict (cargo exited ${run.status}${run.signal ? `, signal ${run.signal}` : ''}):\n${verdicts.join('\n') || tail}`);
  }
  return { status: run.status, passed: /^test result: ok\. 1 passed/m.test(out), shown: shown || tail };
}

it(
  '#1847.675d2963 a planted panel whose dynamic import names a toolkit module in a template literal, one whose dynamic import\'s name is computed, and one whose require takes a computed name are each refused at pack check and at load, naming the file and the line',
  () => {
    const run = runRustTestOrThrowBlocked(
      'planted_imports_are_refused_at_pack_check_and_at_load_naming_the_file_and_the_line',
      '#1847.675d2963',
    );
    expect(run.status, `cargo exited ${run.status}\n${run.shown}`).toBe(0);
    expect(run.passed, run.shown).toBe(true);
  },
  HOURS_2 + 60_000,
);

it(
  '#1847.fc64718b a panel that imports only @deepbuild/panel and its own relative files, with plain strings, loads unchanged',
  () => {
    const run = runRustTestOrThrowBlocked(
      'a_panel_importing_only_the_panel_module_and_its_own_file_by_plain_strings_loads_unchanged',
      '#1847.fc64718b',
    );
    expect(run.status, `cargo exited ${run.status}\n${run.shown}`).toBe(0);
    expect(run.passed, run.shown).toBe(true);
  },
  HOURS_2 + 60_000,
);
