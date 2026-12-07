import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { checkFile, draftFor, must, mustFail, requirement, sleep, World } from '../1331/helpers.ts';

const FIRST_ISSUE = 100;
const SECOND_ISSUE = 101;
const RERUN = ['cc'];
const CARRIED = ['own2'];
const MINUTES = 60_000;

const drafts = [
  draftFor(FIRST_ISSUE, [requirement('first-c', 'src/c.ts holds no BROKEN marker', checkFile('c'))]),
  draftFor(SECOND_ISSUE, [
    requirement('second-cc', 'src/c.ts holds no BROKEN marker as the second change reads it', checkFile('cc')),
    requirement('second-own2', 'src/x2.ts holds no BROKEN marker', checkFile('own2')),
  ]),
];

const childrenOf = (pid: number): Promise<number[]> => new Promise((resolve) => execFile('pgrep', ['-P', String(pid)], (_error, out) => resolve(out.split('\n').filter(Boolean).map(Number))));
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function stopAll(pids: number[]): Promise<void> {
  for (const pid of pids.filter(alive)) process.kill(pid, 'SIGTERM');
  const until = Date.now() + 30_000;
  while (pids.some(alive) && Date.now() < until) await sleep(50);
  for (const pid of pids.filter(alive)) process.kill(pid, 'SIGKILL');
}

async function restartWithAuditRateZero(w: World): Promise<void> {
  const file = join(w.root, 'config.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(file, `${JSON.stringify({ ...config, audit: { rate: 0, seed: 0 } }, null, 2)}\n`);
  const old = w.hub;
  const workers = await childrenOf(old.pid);
  if (alive(old.pid)) process.kill(old.pid, 'SIGCONT');
  await stopAll([old.pid]);
  await old.exit;
  await stopAll(workers);
  w.hub = await (w as unknown as { startHub(): Promise<World['hub']> }).startHub();
}

async function twoChangesJudgedOnTheSameHead(plant?: string): Promise<{ w: World; before: Record<string, number> }> {
  const w = await World.open({ drafts, ...(plant ? { plant } : {}) });
  await restartWithAuditRateZero(w);
  const first = await w.change('first', { 'src/c.ts': "export const v = 'first-c';\n" });
  const second = await w.change('second', { 'src/x2.ts': "export const v = 'second-x2';\n" });
  must(first.issue === FIRST_ISSUE && second.issue === SECOND_ISSUE, `the changes link issues #${first.issue} and #${second.issue}, not the drafted #${FIRST_ISSUE} and #${SECOND_ISSUE}`);
  const judged = await w.judge();
  must(judged.code === 0, `deep land judge exited ${judged.code}: ${judged.stderr.slice(-800)}`);
  const passed = (await w.verdictTrees()).size;
  must(passed >= 2, `deep land judge posted ${passed} success verdicts, not one for each of the two changes on its merge with main; it held ${JSON.stringify(judged.json?.held ?? null)}; stdout ${judged.stdout.slice(-1200)}; stderr ${judged.stderr.slice(-800)}`);
  const before = await w.runCounts();
  for (const name of ['c', ...RERUN, ...CARRIED]) must((before[name] ?? 0) >= 1, `the judgement on the same head started no run of the drafted check ${name}.sh, so nothing could carry`);
  return { w, before };
}

async function landingRerunsOnlyChangedKeys(w: World, before: Record<string, number>): Promise<void> {
  const landed = await w.land();
  must(landed.code === 0, `deep land exited ${landed.code}: ${landed.stderr.slice(-800)}`);
  const after = await w.runCounts();
  const ranOnLanding = Object.keys(after).filter((name) => (after[name] ?? 0) > (before[name] ?? 0));
  for (const name of CARRIED) must(!ranOnLanding.includes(name), `${name} ran again when the second change landed, though no file its key reads changed when the first change landed: it must carry`);
  for (const name of RERUN) must(ranOnLanding.includes(name), `${name} reads src/c.ts, which the first landing changed, yet it did not run again when the second change landed`);
  must(ranOnLanding.every((name) => RERUN.includes(name)), `landing ran checks whose keys did not change: ${ranOnLanding.filter((name) => !RERUN.includes(name)).join(', ')}`);
  must((await w.landings()).length === 2, 'the two changes did not both land on main');
}

describe('a landing after another re-runs only the checks whose keys changed', () => {
  it('#1331.13b15250 after the first change lands, landing the second re-runs cc and carries own2', { timeout: 40 * MINUTES }, async () => {
    const { w, before } = await twoChangesJudgedOnTheSameHead();
    await landingRerunsOnlyChangedKeys(w, before);
  });

  it('#1331.13b15250 a lander that re-runs everything fails, naming the carried check own2', { timeout: 40 * MINUTES }, async () => {
    const { w, before } = await twoChangesJudgedOnTheSameHead('lander-reruns-all');
    await mustFail('lander-reruns-all', () => landingRerunsOnlyChangedKeys(w, before), CARRIED);
  });
});
