import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import type { Plant } from '../../../packages/supervisor/src/index.ts';
import { MINUTE, blocked, built, cleanup, makeWorld, plantedFailure, requireWindows, slashed, tilde } from '../4156/helpers.ts';

const AC1 = 'AC1 #4270.1aa8be81';

afterEach(cleanup, 3 * MINUTE);

const BUILT_SUPERVISOR = new URL('../../../packages/supervisor/dist/index.js', import.meta.url).href;

async function runAsYouMissesUnread(plant?: string): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const [folder, out, beside] = ['run', 'out', 'beside'].map((name) => { mkdirSync(join(w.dir, name)); return join(w.dir, name); }) as [string, string, string];
  const [listed, unlisted, tries] = [join(beside, 'hub.token'), join(beside, 'notes.txt'), join(out, 'tries.txt')];
  writeFileSync(listed, 'the app token\n');
  writeFileSync(unlisted, 'not listed\n');
  const reads = built(w, 'reads');
  const record = await openRecord({ path: join(w.dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const { openSupervisor } = (await import(BUILT_SUPERVISOR).catch(() => blocked('packages/supervisor/dist is missing; run npm run build --workspaces first'))) as typeof import('../../../packages/supervisor/src/index.ts');
  const supervisor = await openSupervisor({
    record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } }, unread: [listed],
    ...(plant ? { plant: plant as string as Plant } : {}),
  });
  const run = 'run:DH4270ASYOU';
  let said = '';
  try {
    const started = await supervisor.start({ run, argv: [reads, tries, slashed(unlisted), slashed(listed)], cwd: folder, grant: { run_as_you: true }, output: { stdout: () => undefined, stderr: (chunk) => { said += String(chunk); } } });
    if (started.status !== 'started') blocked(`the supervisor didn't start a run as you: ${tilde(JSON.stringify(started)).slice(0, 600)}`);
    const exit = await supervisor.wait(run);
    if (!existsSync(tries)) blocked(`the run as you wrote no tries (exit ${exit.code}, stderr ${JSON.stringify(tilde(said).slice(0, 600))})`);
  } finally {
    await supervisor.close();
    await record.close();
  }
  const tried = readFileSync(tries, 'utf8').split('\n').map((row) => row.split('\t'));
  const seen = tilde(JSON.stringify(tried));
  const control = tried.find((t) => t[1] === slashed(unlisted));
  const held = tried.find((t) => t[1] === slashed(listed));
  expect([control?.[0], control?.[2]], `${AC1} the run as you reads ${tilde(unlisted)}, beside the listed file and not on the list: a run that reads nothing proves nothing; its tries: ${seen}`).toEqual(['read', 'not listed']);
  expect(held?.[0], `${AC1} the run as you read ${tilde(listed)}, which the supervisor's unread list names; its tries: ${seen}`).toBe('refused');
  expect(readFileSync(listed, 'utf8'), `${AC1} after the run, you, outside it, still read ${tilde(listed)} as it was written: the app must still read its token`).toBe('the app token\n');
}

describe(`${AC1} On Windows, a run as you can't read a file the supervisor's unread list names`, () => {
  it(`${AC1} a run as you, held in a job object only, is refused the file the supervisor's unread list names, reads the unlisted file beside it, and leaves the listed file readable to you`, () => runAsYouMissesUnread(), 5 * MINUTE);

  it(`${AC1} (wrong program) a supervisor whose Windows backend holds the unread list at low integrity but not in a run as you (unread-unheld-as-you) fails, naming the listed file it read`, async () => {
    const right = await plantedFailure(() => runAsYouMissesUnread());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    expect(await plantedFailure(() => runAsYouMissesUnread('unread-unheld-as-you')), `${AC1} the wrong program unread-unheld-as-you should fail naming the listed file its run as you read`).toMatch(/read .*hub\.token, which the supervisor's unread list names/);
  }, 10 * MINUTE);
});
