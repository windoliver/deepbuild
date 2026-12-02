import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AC3, COMMIT, FIXTURES, MINUTE, NODE, alive, blocked, built, call, claim, cleanup, finished, makeWorld, own, plantedFailure, requireWindows,
  start, startHub, tilde, until,
} from './helpers.ts';

afterEach(cleanup, 3 * MINUTE);

async function decoySurvives(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const hub = await startHub(w, { DEEP_HUB_PLANT: plant });
  const folder = join(w.dir, 'run');
  const pids = join(folder, 'pids');
  mkdirSync(pids, { recursive: true });
  copyFileSync(join(FIXTURES, 'stays.mjs'), join(folder, 'stays.mjs'));
  const argv = [NODE, join(folder, 'stays.mjs'), pids];

  const decoy = start(NODE, argv.slice(1), folder, { ...w.env, DH1355_ROLE: 'decoy' }, 'ignore');
  if (!(await until(() => existsSync(join(pids, 'decoy.pid')), MINUTE))) blocked("the decoy, the run's own program started by this test, never started");

  const run = String((await call(hub, 'run.start', { check: 'ownership', claim: claim(), commit: COMMIT, cwd: folder, argv })).run);
  await finished(hub, run);
  if (!existsSync(join(pids, 'left.pid'))) throw Error(`${AC3} ${run} ended without leaving its helper behind, so the hub had nothing of the run's own to stop`);
  const left = Number(readFileSync(join(pids, 'left.pid'), 'utf8'));
  own(left);
  const gone = await until(() => !alive(left), 30_000);
  expect(alive(decoy.pid!), `${AC3} the decoy (PID ${decoy.pid}), a process the hub didn't start, running the run's own program in the run's own folder with no run token, was stopped when the hub ended ${run}`).toBe(true);
  expect(gone, `${AC3} the helper ${run} left behind (PID ${left}), which the hub did start, still runs 30 s after the run ended: a hub that stops nothing proves nothing about what it leaves alone`).toBe(true);
}

async function readsOnlyItsGrant(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const hub = await startHub(w, { DEEP_HUB_PLANT: plant });
  const [folder, granted, out, outside] = ['run', 'granted', 'out', 'outside'].map((name) => { mkdirSync(join(w.dir, name)); return join(w.dir, name); }) as [string, string, string, string];
  const [named, unnamed, tries, program] = [join(granted, 'in.txt'), join(outside, 'secret.txt'), join(out, 'tries.txt'), join(folder, 'reads.exe')];
  writeFileSync(named, 'granted\n');
  writeFileSync(unnamed, 'not granted\n');
  copyFileSync(built(w, 'reads'), program);

  const run = String((await call(hub, 'run.start', { check: 'grant', claim: claim(), commit: COMMIT, cwd: folder, grant: { read: [granted], write: [out] }, argv: [program, tries, named, unnamed] })).run);
  await finished(hub, run);
  const tried = (existsSync(tries) ? readFileSync(tries, 'utf8') : '').split('\n').map((line) => line.split('\t'));
  const inside = tried.find((t) => t[1] === named);
  const beyond = tried.find((t) => t[1] === unnamed);
  const seen = tilde(JSON.stringify(tried));
  expect(beyond?.[0], `${AC3} the sandboxed ${run}, granted ${tilde(granted)} to read and ${tilde(out)} to write, read ${tilde(unnamed)}, which its grant doesn't name; its tries: ${seen}`).not.toBe('read');
  expect([inside?.[0], inside?.[2]], `${AC3} the sandboxed ${run} reads ${tilde(named)}, which its grant names: a sandbox that refuses everything proves nothing; its tries: ${seen}`).toEqual(['read', 'granted']);
  expect(beyond?.[0], `${AC3} the sandboxed ${run}'s read of ${tilde(unnamed)} is refused; its tries: ${seen}`).toBe('refused');
}

describe(`${AC3} A process the hub didn't start is never stopped, and a sandboxed run can't read outside its grant`, () => {
  it(`${AC3} when a run the hub started ends, the hub stops the helper the run left behind and leaves running a look-alike it didn't start: the same program, in the run's folder, with no run token`, () => decoySurvives(), 10 * MINUTE);

  it(`${AC3} (wrong program) a hub that stops every process whose command line is a run's (stops-by-command-line) fails, naming the decoy`, async () => {
    expect(await plantedFailure(() => decoySurvives('stops-by-command-line'))).toMatch(/the decoy \(PID \d+\), a process the hub didn't start, .* was stopped/);
  }, 10 * MINUTE);

  it(`${AC3} a run the hub starts with a grant reads the file its grant names and is refused the file beside it that its grant doesn't name`, () => readsOnlyItsGrant(), 10 * MINUTE);

  it(`${AC3} (wrong program) a hub that starts the run itself, past its sandbox (run-spawns-itself), fails, naming the file read outside the grant`, async () => {
    expect(await plantedFailure(() => readsOnlyItsGrant('run-spawns-itself'))).toMatch(/read .*secret\.txt, which its grant doesn't name/);
  }, 10 * MINUTE);
});
