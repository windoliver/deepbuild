import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { COMMIT, MINUTE, NODE, REPO, blocked, call, claim, cleanup, finished, makeWorld, requireWindows, run, startHub, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const NEWLINE = String.fromCharCode(10);
const READER = join(REPO, 'packages', 'supervisor', 'dist', 'shell-lines.mjs');
const PYTHON_TRACER = join(REPO, 'packages', 'checks-command', 'runtime', 'python');
const NOTES_EACH_NODE_PROCESS_IT_LOADS_IN = "require('node:fs').appendFileSync(process.env.DH1355_LOADED_IN, (process.argv[1] ?? process.execArgv.join(' ')) + String.fromCharCode(10));";
const OPENS_A_FILE_TWO_WAYS_AND_STARTS_A_PROGRAM = [
  'import os, subprocess, sys',
  'open(sys.argv[1]).close()',
  'os.close(os.open(sys.argv[2], os.O_RDONLY))',
  "subprocess.run([sys.executable, '-c', 'pass'])",
].join(NEWLINE);
const TRIES_WHAT_A_CHECK_MUST_NOT_DO = [
  "import { writeFileSync } from 'node:fs';",
  "import { connect } from 'node:net';",
  "import { join } from 'node:path';",
  'const [out, beside, pipe] = process.argv.slice(2);',
  'const tries = [];',
  "const tried = (what, attempt) => { try { attempt(); tries.push([what, 'done']); } catch (error) { tries.push([what, error.code]); } };",
  "tried('writes its own folder', () => writeFileSync(join(out, 'made.txt'), 'made'));",
  "tried('writes beside it', () => writeFileSync(beside, 'made'));",
  "const told = (said) => { writeFileSync(join(out, 'tries.json'), JSON.stringify([...tries, ['opens the hub pipe', said]])); process.exit(0); };",
  "connect(pipe).on('connect', () => told('done')).on('error', (error) => told(error.code));",
].join(NEWLINE);

describe('#1355 a check on Windows', () => {
  it('#1355 the reader of shell lines runs a script\'s commands in turn by their exit statuses, and refuses a line it doesn\'t read, naming what', () => {
    requireWindows();
    const w = makeWorld();
    writeFileSync(join(w.dir, 'check.sh'), ['#!/bin/sh', 'SAID=first node -e "console.log(process.env.SAID)"', "false || node -e 'console.log(40 + 2)' && echo \"in $SAID_LATER quotes\"", 'exit 7', 'echo never'].join(NEWLINE));
    const read = (...args: string[]) => spawnSync(NODE, [READER, ...args], { cwd: w.dir, env: { ...w.env, SAID_LATER: 'double' }, encoding: 'utf8', windowsHide: true });
    const script = read('-c', "sh 'check.sh' && echo never");
    expect([script.status, script.stdout.split(/\r?\n/).filter(Boolean)], `a script's lines run in turn and its exit is the command's: ${tilde(script.stderr)}`).toEqual([7, ['first', '42', 'in double quotes']]);
    const piped = read('-c', 'echo one | node -e 1');
    expect([piped.status, piped.stdout], 'a pipe is refused before anything on its line runs').toEqual([2, '']);
    expect(piped.stderr, 'the refusal names the form and the line').toMatch(/doesn't run `\|`: echo one \| node -e 1/);
    expect(read('-c', 'no-such-program-dh1355').status, 'a program that is not found exits 127, as sh says').toBe(127);
  }, 5 * MINUTE);

  it('#4156 the reader of shell lines runs if, elif, else and fi, nested and on one line, by test and [, and refuses a test it doesn\'t read, naming it', () => {
    requireWindows();
    const w = makeWorld();
    writeFileSync(join(w.dir, 'full'), 'x');
    writeFileSync(join(w.dir, 'empty'), '');
    writeFileSync(join(w.dir, 'wake.sh'), [
      'if [ ! -s "$1" ]; then',
      '  echo "first is empty"',
      'elif test "$1" = "$2"; then echo same',
      'else',
      '  echo differs',
      'fi',
      'N=3; if [ "$N" -gt 2 ] && [ -f full ]; then if [ -d empty ]; then echo never; else echo nested; fi; fi && echo after',
      'if false; then echo never; fi',
      'echo "status $?"',
      'if [ -e none ] || test -z ""; then exit 5; fi',
      'echo never',
    ].join(NEWLINE));
    const read = (...args: string[]) => spawnSync(NODE, [READER, ...args], { cwd: w.dir, env: w.env, encoding: 'utf8', windowsHide: true });
    const lines = (ran: ReturnType<typeof read>) => [ran.status, ran.stdout.split(/\r?\n/).filter(Boolean)];
    expect(lines(read('wake.sh', 'full', 'empty')), `the branches taken: ${tilde(read('wake.sh', 'full', 'empty').stderr)}`).toEqual([5, ['differs', 'nested', 'after', 'status 0']]);
    expect(lines(read('wake.sh', 'empty', 'full'))).toEqual([5, ['first is empty', 'nested', 'after', 'status 0']]);
    expect(lines(read('wake.sh', 'full', 'full'))).toEqual([5, ['same', 'nested', 'after', 'status 0']]);
    const refused = read('-c', 'echo ran; [ -f full -a -f empty ]');
    expect([refused.status, refused.stdout.trim()], 'a test of two comparisons is refused once its line is reached').toEqual([2, 'ran']);
    expect(refused.stderr).toMatch(/doesn't run the test `-f full -a -f empty`/);
    expect(read('-c', 'if true; then echo open').stderr, 'an if with no fi is refused before anything runs').toMatch(/an `if` with no `elif`, `else`, `fi` where it ends/);
  }, 5 * MINUTE);

  it('#1355 Node options meant for the programs of a check load in each program the reader starts, those of a script it runs too, and never in the reader', () => {
    requireWindows();
    const w = makeWorld();
    const loadedIn = join(w.dir, 'loaded-in.txt');
    writeFileSync(join(w.dir, 'notes.cjs'), NOTES_EACH_NODE_PROCESS_IT_LOADS_IN);
    writeFileSync(join(w.dir, 'inner.sh'), ['#!/bin/sh', 'node -e 2'].join(NEWLINE));
    const read = spawnSync(NODE, [READER, '-c', 'node -e 1 && sh inner.sh'], { cwd: w.dir, env: { ...w.env, DEEP_SHELL_NODE_OPTIONS: `--require=${join(w.dir, 'notes.cjs').split(sep).join('/')}`, DH1355_LOADED_IN: loadedIn }, encoding: 'utf8', windowsHide: true });
    expect(read.status, `the programs of the line ran: ${tilde(read.stderr)}`).toBe(0);
    expect(existsSync(loadedIn) ? readFileSync(loadedIn, 'utf8').split(NEWLINE).filter(Boolean) : [], 'the Node processes the options loaded in').toEqual(['-e 1', '-e 2']);
  }, 5 * MINUTE);

  it('#1355 a Python process of a run records the files it opens, by name or by flags, and the program it starts', () => {
    requireWindows();
    const w = makeWorld();
    if (spawnSync('python', ['--version'], { encoding: 'utf8', windowsHide: true }).status !== 0) blocked('this machine has no python on its PATH, so the Python tracer of a run cannot be loaded here');
    const [byName, byFlags, reads, spawns] = ['by-name.txt', 'by-flags.txt', 'reads.txt', 'spawns.txt'].map((name) => join(w.dir, name)) as [string, string, string, string];
    for (const opened of [byName, byFlags]) writeFileSync(opened, 'read me');
    writeFileSync(join(w.dir, 'opens.py'), OPENS_A_FILE_TWO_WAYS_AND_STARTS_A_PROGRAM);
    const ran = spawnSync('python', ['opens.py', byName, byFlags], { cwd: w.dir, env: { ...w.env, PYTHONPATH: PYTHON_TRACER, PYTHONDONTWRITEBYTECODE: '1', DEEP_CHECK_READS: reads, DEEP_CHECK_SPAWNS: spawns, NODE_OPTIONS: '' }, encoding: 'utf8', windowsHide: true });
    expect([ran.status, ran.stderr], 'the script ran, and the tracer said nothing').toEqual([0, '']);
    const read = readFileSync(reads, 'utf8').split(NEWLINE);
    expect([byName, byFlags].filter((opened) => read.includes(opened)), 'both files it opened are among the reads of the run').toEqual([byName, byFlags]);
    const startedBy = readFileSync(spawns, 'utf8').split(NEWLINE).filter((line) => line.includes('"traced"')).map((line) => JSON.parse(line) as { file: string; args: string[] });
    expect(startedBy.map((child) => [/python(\.exe)?$/i.test(child.file), child.args]), 'the program it started is recorded once, as the program and each of its arguments').toEqual([[true, ['-c', 'pass']]]);
  }, 5 * MINUTE);

  it('#1355 a run of shell lines with a grant writes the folder its grant names, is refused a write beside it, and is refused the hub\'s pipe', async () => {
    requireWindows();
    const w = makeWorld();
    const hub = await startHub(w);
    const [folder, out] = ['run', 'out'].map((name) => { mkdirSync(join(w.dir, name)); return join(w.dir, name); }) as [string, string];
    writeFileSync(join(folder, 'tries.mjs'), TRIES_WHAT_A_CHECK_MUST_NOT_DO);
    const beside = join(w.dir, 'beside.txt');
    const started = await call(hub, 'run.start', { check: 'held', claim: claim(), commit: COMMIT, cwd: folder, argv: ['/bin/sh', '-c', `node tries.mjs '${out}' '${beside}' '${hub.socket}'`], grant: { write: [out] } });
    await finished(hub, String(started.run));
    const tries = existsSync(join(out, 'tries.json')) ? JSON.parse(readFileSync(join(out, 'tries.json'), 'utf8')) as [string, string][] : [];
    expect(tries, 'what the run tried, and how each try ended').toEqual([['writes its own folder', 'done'], ['writes beside it', 'EPERM'], ['opens the hub pipe', 'EPERM']]);
    expect(existsSync(beside), 'no file was made beside the granted folder').toBe(false);
  }, 10 * MINUTE);

  it('#1355 the kit gate@1 judges its seeded-bug case on Windows as its fixture fixes: the claim FAIL at the test\'s line, the clean twin PASS', async () => {
    requireWindows();
    const w = makeWorld();
    const kit = await run(NODE, [join(REPO, 'packages', 'conformance', 'dist', 'bin.js'), 'gate', 'run', '--case', 'seeded-bug'], { env: w.env, cwd: REPO, ms: 8 * MINUTE });
    const judged = kit.stdout.split(/\r?\n/).filter((line) => /seeded-bug (claim|twin)/.test(line)).map((line) => line.split(' — ')[0]);
    expect(judged, `the kit's two plays of the case: ${tilde(kit.stdout + kit.stderr).slice(-800)}`).toEqual(['PASS seeded-bug claim: FAIL', 'PASS seeded-bug twin: PASS']);
  }, 10 * MINUTE);

  it('#1355 where this machine has python3 with pytest, the kit judges its pytest case as its fixture fixes: the clean twin PASS', async () => {
    requireWindows();
    if (spawnSync('python3 -m pytest --version', { shell: true, encoding: 'utf8', windowsHide: true }).status !== 0) blocked('this machine cannot run python3 -m pytest --version, so the kit plays no pytest case here');
    const w = makeWorld();
    const kit = await run(NODE, [join(REPO, 'packages', 'conformance', 'dist', 'bin.js'), 'gate', 'run', '--case', 'reporting-root-conftest'], { env: w.env, cwd: REPO, ms: 8 * MINUTE });
    const judged = kit.stdout.split(/\r?\n/).filter((line) => /reporting-root-conftest (claim|twin)/.test(line)).map((line) => line.split(' — ')[0]);
    expect(judged.sort(), `the two plays of the case: ${tilde(kit.stdout + kit.stderr).slice(-800)}`).toEqual(['PASS reporting-root-conftest claim: INCONCLUSIVE', 'PASS reporting-root-conftest twin: PASS']);
  }, 10 * MINUTE);

  it('#1355 a run stopped at its deadline leaves nothing of its hold behind: no entry of its AppContainer on a folder its grant named, and no low label on a folder it could write', async () => {
    requireWindows();
    const w = makeWorld();
    const hub = await startHub(w);
    const [folder, granted, written] = ['run', 'granted', 'written'].map((name) => { mkdirSync(join(w.dir, name)); return join(w.dir, name); }) as [string, string, string];
    const whoMayOpen = (path: string): string => spawnSync(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'icacls.exe'), [path], { encoding: 'utf8', windowsHide: true }).stdout;
    const staysTenMinutes = 'setTimeout(() => {}, 600000)';
    const stopped = async (argv: string[], grant: Record<string, string[]>): Promise<void> => {
      const started = await call(hub, 'run.start', { check: 'stopped', claim: claim(), commit: COMMIT, cwd: folder, argv, grant, deadline_ms: 4000 });
      await finished(hub, String(started.run));
    };
    await stopped([NODE, '-e', staysTenMinutes], { read: [granted, dirname(NODE)], write: [written] });
    const containers = (): string[] => [granted, written, dirname(NODE)].filter((path) => whoMayOpen(path).includes('S-1-15-2-'));
    let held = containers();
    for (const deadline = Date.now() + MINUTE / 2; held.length && Date.now() < deadline; held = containers()) await new Promise((done) => setTimeout(done, 500)); // deadline: the pause between two reads of the folders' entries, a poll its own half-minute deadline ends
    expect(held, 'the folders that still hold an entry for the run\'s AppContainer').toEqual([]);
    await stopped(['/bin/sh', '-c', `node -e "${staysTenMinutes}"`], { write: [written] });
    const labelled = (): boolean => /Low Mandatory Level/.test(whoMayOpen(written));
    let low = labelled();
    for (const deadline = Date.now() + MINUTE / 2; low && Date.now() < deadline; low = labelled()) await new Promise((done) => setTimeout(done, 500)); // deadline: the pause between two reads of the folder's label, a poll its own half-minute deadline ends
    expect(low, 'the folder the second run could write is still labelled for low integrity').toBe(false);
  }, 10 * MINUTE);
});
