import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import type { Plant } from '../../../packages/supervisor/src/index.ts';
import { AC3, MINUTE, blocked, built, cleanup, makeWorld, plantedFailure, requireWindows, slashed, tilde } from './helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const BUILT_SUPERVISOR = new URL('../../../packages/supervisor/dist/index.js', import.meta.url).href;

async function lowIntegrityRunMissesUnread(plant?: string): Promise<void> {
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
  const run = 'run:DH4156UNREAD';
  let said = '';
  try {
    const line = `'${slashed(reads)}' '${slashed(tries)}' '${slashed(unlisted)}' '${slashed(listed)}'`;
    const started = await supervisor.start({ run, argv: ['/bin/sh', '-c', line], cwd: folder, grant: { write: [out] }, output: { stdout: () => undefined, stderr: (chunk) => { said += String(chunk); } } });
    if (started.status !== 'started') blocked(`the supervisor didn't start a check's shell line, the run it holds at low integrity on Windows: ${tilde(JSON.stringify(started)).slice(0, 600)}`);
    const exit = await supervisor.wait(run);
    if (!existsSync(tries)) blocked(`the low-integrity run wrote no tries to its granted folder (exit ${exit.code}, stderr ${JSON.stringify(tilde(said).slice(0, 600))})`);
  } finally {
    await supervisor.close();
    await record.close();
  }
  const tried = readFileSync(tries, 'utf8').split('\n').map((row) => row.split('\t'));
  const seen = tilde(JSON.stringify(tried));
  const control = tried.find((t) => t[1] === slashed(unlisted));
  const held = tried.find((t) => t[1] === slashed(listed));
  expect([control?.[0], control?.[2]], `${AC3} the low-integrity run reads ${tilde(unlisted)}, beside the listed file and not on the list: a run that reads nothing proves nothing; its tries: ${seen}`).toEqual(['read', 'not listed']);
  expect(held?.[0], `${AC3} the low-integrity run read ${tilde(listed)}, which the supervisor's unread list names; its tries: ${seen}`).toBe('refused');
}

describe(`${AC3} On Windows, a run at low integrity can't read a file the supervisor's unread list names`, () => {
  it(`${AC3} a check's shell line, which the supervisor runs at low integrity, is refused the file its unread list names and reads the unlisted file beside it`, () => lowIntegrityRunMissesUnread(), 5 * MINUTE);

  it(`${AC3} (wrong program) a supervisor whose Windows backend holds the unread list only in an AppContainer (unread-unheld-at-low-integrity) fails, naming the listed file it read`, async () => {
    const right = await plantedFailure(() => lowIntegrityRunMissesUnread());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    expect(await plantedFailure(() => lowIntegrityRunMissesUnread('unread-unheld-at-low-integrity'))).toMatch(/read .*hub\.token, which the supervisor's unread list names/);
  }, 10 * MINUTE);
});
