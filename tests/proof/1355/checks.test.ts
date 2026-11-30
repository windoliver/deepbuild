import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { COMMIT, MINUTE, NODE, REPO, call, claim, cleanup, finished, makeWorld, requireWindows, run, startHub, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const NEWLINE = String.fromCharCode(10);
const READER = join(REPO, 'packages', 'supervisor', 'dist', 'shell-lines.mjs');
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
});
