import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { checkFile, draftFor, must, mustFail, requirement, World, type Line } from '../1331/helpers.ts';
import { stopHub, type Hub } from '../29/h-d.ts';

const TAG = '#1331.13b15250';
const FIRST_ISSUE = 100;
const SECOND_ISSUE = 101;
const MOVED_CHECK = 'own1';
const CARRIED_CHECK = 'own2';

const drafts = (): Line[] => [
  draftFor(FIRST_ISSUE, [requirement('R1', 'x3 holds no BROKEN', checkFile('own3'))]),
  draftFor(SECOND_ISSUE, [
    requirement('R1', 'x1 holds no BROKEN', checkFile(MOVED_CHECK)),
    requirement('R2', 'x2 holds no BROKEN', checkFile(CARRIED_CHECK)),
  ]),
];

async function openWorldWithAuditRateZero(plant?: string): Promise<World> {
  const w = await World.open({ drafts: drafts(), ...(plant ? { plant } : {}) });
  const path = join(w.root, 'config.json');
  const config = JSON.parse(readFileSync(path, 'utf8')) as Line;
  writeFileSync(path, `${JSON.stringify({ ...config, audit: { rate: 0 } }, null, 2)}\n`);
  await stopHub(w.hub);
  w.hub = await (w as unknown as { startHub(): Promise<Hub> }).startHub();
  return w;
}

const startedSince = (before: Record<string, number>, after: Record<string, number>, check: string): number => (after[check] ?? 0) - (before[check] ?? 0);

async function landsSecondChangeCarryingUnchangedKeys(w: World): Promise<void> {
  const first = await w.change('first', { 'src/x1.ts': "export const v = 'first-x1';\n" });
  const second = await w.change('second', { 'src/x2.ts': "export const v = 'second-x2';\n" });
  must(first.issue === FIRST_ISSUE && second.issue === SECOND_ISSUE, `the world's issues are #${first.issue} and #${second.issue}, not #${FIRST_ISSUE} and #${SECOND_ISSUE}`);

  const judged = await w.judge();
  must(judged.code === 0, `deep land judge exited ${judged.code}: ${judged.stderr.slice(-800)}`);
  const beforeLanding = await w.runCounts();
  must((beforeLanding[CARRIED_CHECK] ?? 0) >= 1, `${CARRIED_CHECK} never ran when the second change was judged before the first landed: ${JSON.stringify(beforeLanding)}`);

  const round = await w.land();
  must(round.code === 0, `deep land exited ${round.code}: ${round.stderr.slice(-800)}`);
  const merged = w.forge.merges.map((m) => m.pr);
  must(merged[0] === first.pr && merged.includes(second.pr), `the round did not land PR #${first.pr} and then PR #${second.pr}: merged ${JSON.stringify(merged)}; ${round.stdout.slice(-800)}`);
  const landedFiles = await w.filesOf(await w.mainHead());
  must(landedFiles.includes('src/x2.ts'), `main does not hold src/x2.ts after the landing round`);

  const afterLanding = await w.runCounts();
  const moved = startedSince(beforeLanding, afterLanding, MOVED_CHECK);
  const carried = startedSince(beforeLanding, afterLanding, CARRIED_CHECK);
  must(moved >= 1, `${MOVED_CHECK} reads src/x1.ts, which the first landing changed, yet it did not run again before PR #${second.pr} landed`);
  must(carried === 0, `the lander re-ran ${CARRIED_CHECK} ${carried} time(s) for PR #${second.pr}, though its key didn't change when the first change landed: it should have carried`);
}

describe(`AC2 ${TAG}: after another change lands, a change touching other files re-runs only the checks whose keys changed`, () => {
  it(`${TAG} a change judged before another landed re-runs only the check whose inputs that landing changed, and carries ${CARRIED_CHECK}`, { timeout: 1_200_000 }, async () => {
    const w = await openWorldWithAuditRateZero();
    await landsSecondChangeCarryingUnchangedKeys(w);
  });

  it(`${TAG} a lander that re-runs everything fails, naming the carried check ${CARRIED_CHECK}`, { timeout: 1_200_000 }, async () => {
    const w = await openWorldWithAuditRateZero('lander-reruns-all');
    await mustFail('a lander that re-runs every check after the head moved', () => landsSecondChangeCarryingUnchangedKeys(w), [CARRIED_CHECK]);
  });
});
