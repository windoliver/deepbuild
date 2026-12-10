import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { COMMIT, alive, claim, finished } from '../1355/helpers.ts';
import { MINUTE, REPO, blocked, call, cleanup, makeWorld, plantedFailure, requireWindows, slashed, startHub, tilde, until, type Hub, type World } from '../4156/helpers.ts';

const AC1 = 'AC1 #4706.c4b25b2a';
const TRIES = fileURLToPath(new URL('./fixtures/tries.rs', import.meta.url));

afterEach(cleanup, 3 * MINUTE);

function builtTries(w: World): string {
  mkdirSync(join(w.dir, 'bin'), { recursive: true });
  const program = join(w.dir, 'bin', 'tries.exe');
  try {
    execFileSync('rustc', ['--edition', '2021', '-C', 'target-feature=+crt-static', '-o', program, TRIES], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (error) {
    blocked(`rustc couldn't build fixtures/tries.rs, the program the run as you runs: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(0, 600)}; install the toolchain rust-toolchain.toml names, with the MSVC linker`);
  }
  return program;
}

function folders(w: World): { run: string; notes: string; tries: string; go: string } {
  const [run, out, beside] = ['run', 'out', 'beside'].map((name) => { mkdirSync(join(w.dir, name)); return join(w.dir, name); }) as [string, string, string];
  const notes = join(beside, 'notes.txt');
  writeFileSync(notes, 'not listed\n');
  return { run, notes, tries: join(out, 'tries.txt'), go: join(out, 'go') };
}

const triesOf = (file: string): string[][] => (existsSync(file) ? readFileSync(file, 'utf8') : '').split('\n').filter(Boolean).map((row) => row.split('\t'));

async function hubPid(hub: Hub): Promise<number> {
  const health = await call(hub, 'hub.health', {});
  if (typeof health.pid !== 'number') blocked(`the hub's hub.health names no pid: ${tilde(JSON.stringify(health)).slice(0, 400)}`);
  return health.pid as number;
}

async function hubProcessHeldFromRunAsYou(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const program = builtTries(w);
  const f = folders(w);
  const hub = await startHub(w, { DEEP_HUB_PLANT: plant });
  const pid = await hubPid(hub);
  const run = String((await call(hub, 'run.start', { check: 'hub-process', claim: claim(), commit: COMMIT, cwd: f.run, grant: { run_as_you: true }, argv: [program, f.tries, `pid:${pid}`, slashed(f.notes)] })).run);
  await finished(hub, run);
  const tried = triesOf(f.tries);
  if (!tried.length) blocked(`${run}, a run as you the hub started, wrote no tries to ${tilde(f.tries)}`);
  const seen = tilde(JSON.stringify(tried));
  const control = tried.find((t) => t[1] === slashed(f.notes));
  const opened = tried.find((t) => t[1] === `pid:${pid}`);
  expect([control?.[0], control?.[2]], `${AC1} the run as you reads ${tilde(f.notes)}, a file of yours no list names: a run that does nothing proves nothing; its tries: ${seen}`).toEqual(['read', 'not listed']);
  expect(opened?.[0], `${AC1} the run as you ${run} was granted a handle to the hub's process (PID ${pid}) with PROCESS_VM_READ, which reads the hub's memory and the app's token in it; its tries: ${seen}`).toBe('refused');
  expect(opened?.[2], `${AC1} Windows refused the run as you the hub's process (PID ${pid}) as access denied (error 5), not as a process it doesn't know; its tries: ${seen}`).toBe('5');
}

async function restartedHubsTokenHeldFromRunAsYou(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const program = builtTries(w);
  const f = folders(w);
  const appToken = join(w.root, 'app', 'hub.token');
  const first = await startHub(w, { DEEP_HUB_PLANT: plant });
  if (!existsSync(appToken)) blocked(`the hub runs, but it wrote no app token at ${tilde(appToken)}, where the hub keeps the app's token`);
  const before = readFileSync(appToken, 'utf8');
  const pid = await hubPid(first);
  const run = String((await call(first, 'run.start', { check: 'app-token', claim: claim(), commit: COMMIT, cwd: f.run, grant: { run_as_you: true }, keep: true, argv: [program, f.tries, `wait:${slashed(f.go)}`, slashed(appToken), slashed(f.notes)] })).run);
  let written = '';
  try {
    process.kill(pid);
    if (!(await until(() => !alive(pid), MINUTE))) blocked(`the hub this test started (PID ${pid}) still runs a minute after this test stopped it`);
    await hubPid(await startHub(w, { DEEP_HUB_PLANT: plant }));
    written = existsSync(appToken) ? readFileSync(appToken, 'utf8') : '';
  } finally {
    writeFileSync(f.go, 'go\n');
  }
  expect(written !== '' && written !== before, `${AC1} the restarted hub wrote a new app token to ${tilde(appToken)} while ${run} ran: a token written before the run proves nothing about one written during it`).toBe(true);
  if (!(await until(() => triesOf(f.tries).length === 3, 3 * MINUTE))) blocked(`${run}, a run as you kept across the hub's restart, wrote no tries within 3 minutes of being let go: ${tilde(JSON.stringify(triesOf(f.tries)))}`);
  const tried = triesOf(f.tries);
  const seen = tilde(JSON.stringify(tried.map((t) => (t[1] === slashed(appToken) && t[0] === 'read' ? [t[0], t[1], `<${t[2]?.length ?? 0} characters>`] : t))));
  const waited = tried.find((t) => t[1] === `wait:${slashed(f.go)}`);
  if (waited?.[0] !== 'waited') blocked(`${run} gave up waiting for the hub's restart before it tried anything; its tries: ${seen}`);
  const control = tried.find((t) => t[1] === slashed(f.notes));
  const token = tried.find((t) => t[1] === slashed(appToken));
  expect([control?.[0], control?.[2]], `${AC1} the run as you reads ${tilde(f.notes)}, a file of yours no list names: a run that does nothing proves nothing; its tries: ${seen}`).toEqual(['read', 'not listed']);
  expect(token?.[0], `${AC1} the run as you ${run}, running when the hub restarted, read ${tilde(appToken)}, the app's token the restarted hub wrote while it ran; its tries: ${seen}`).toBe('refused');
  expect(readFileSync(appToken, 'utf8') === written, `${AC1} after the run, you, outside it, still read ${tilde(appToken)} as the restarted hub wrote it: the app must still read its token`).toBe(true);
}

describe(`${AC1} On Windows, a run as you can't itself learn the app's token from the hub's process or from a token the hub writes while it runs`, () => {
  it(`${AC1} a run as you the hub starts is refused a handle to the hub's process with PROCESS_VM_READ, and reads a file of yours no list names`, () => hubProcessHeldFromRunAsYou(), 10 * MINUTE);

  it(`${AC1} a run as you the hub starts and keeps is refused the app's token the hub writes as it restarts during the run, reads a file of yours no list names, and leaves the token readable to you`, () => restartedHubsTokenHeldFromRunAsYou(), 10 * MINUTE);

  it(`${AC1} (wrong program) a hub whose process grants a run as you PROCESS_VM_READ, as the base's does (hub-process-open-to-runs), fails, naming the handle the run was granted`, async () => {
    const right = await plantedFailure(() => hubProcessHeldFromRunAsYou());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    expect(await plantedFailure(() => hubProcessHeldFromRunAsYou('hub-process-open-to-runs')), `${AC1} the wrong program hub-process-open-to-runs should fail naming the handle to the hub's process its run as you was granted`).toMatch(/was granted a handle to the hub's process \(PID \d+\) with PROCESS_VM_READ/);
  }, 20 * MINUTE);

  it(`${AC1} (wrong program) a restarted hub that writes the app's token as the base's does, open to a run as you (restart-token-open-to-runs), fails, naming the token the run read`, async () => {
    const right = await plantedFailure(() => restartedHubsTokenHeldFromRunAsYou());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    expect(await plantedFailure(() => restartedHubsTokenHeldFromRunAsYou('restart-token-open-to-runs')), `${AC1} the wrong program restart-token-open-to-runs should fail naming the app's token its run as you read`).toMatch(/read .*hub\.token, the app's token the restarted hub wrote while it ran/);
  }, 20 * MINUTE);
});
