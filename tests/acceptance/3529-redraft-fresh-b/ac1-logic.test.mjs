import test from 'node:test';
import { AC, ISSUE_COMPILES, ISSUE_PROGRAMS, must } from '../3529/common.mjs';
import { ISSUE, PACK_FOLDERS_THE_ISSUE_READ, compiledAgainProblems, countsByPack, firstProgramNamed } from '../3529/logic.mjs';
import { logicPacksIssueFirst, readingsUnderPlantedRunners } from './readings.mjs';

const MERGE_BASE_RUNNER = 'item_compiles_own_program';
const FIXTURE_RUN_OF_THE_ISSUES_MERGE_BASE = 'fixture_checks_piece_twice';
const WITHOUT_THE_BASE_RUNNER = `The merge base can't be read with a count without the planted runner ${MERGE_BASE_RUNNER}`;

const sum = (runs, field) => runs.reduce((n, run) => n + run[field], 0);
const secondItems = (read) => `${read.again.length} library fixtures' pieces baked after their checks: ${sum(read.again, 'first')} compiles, and baked again: ${sum(read.again, 'made')}; two items of one program: ${read.pair.made.join(', then ')}`;

test(`AC1 ${AC[1]} the logic module, checking every shipped pack with libraries or interfaces, references-1.0.0 included, counts ${ISSUE_PROGRAMS} compiles for the ${ISSUE_PROGRAMS} different programs of the packs the issue read, no more for a newer pack than its pieces' different programs, and none for a second item of the same bytes`, { timeout: 12 * 60_000 }, async (t) => {
  const packs = logicPacksIssueFirst();
  const read = await readingsUnderPlantedRunners([], `Nothing shows each program was compiled once; the issue reads ${ISSUE_COMPILES} compiles for ${ISSUE_PROGRAMS} different programs on its merge base`, packs);
  t.diagnostic(`compiles by pack: ${countsByPack(read.checks)}; ${secondItems(read)}`);
  const problems = compiledAgainProblems(read);
  const twice = firstProgramNamed(problems);
  must(problems.length === 0, `AC1 ${AC[1]}: the checks of ${packs.length} shipped packs counted ${read.made} compiles, ${read.madeOnPacksTheIssueRead} of them for the packs the issue read; ${ISSUE}.${twice ? ` A program compiled twice: ${twice}.` : ''}\n  ${problems.slice(0, 24).join('\n  ')}`);
  must(read.madeOnPacksTheIssueRead === ISSUE_PROGRAMS, `AC1 ${AC[1]}: the checks of the ${PACK_FOLDERS_THE_ISSUE_READ.length} packs the issue read counted ${read.madeOnPacksTheIssueRead} compiles; ${ISSUE}, one compile each (${countsByPack(read.checks)})`);
});

test(`AC1 ${AC[1]} the merge base's runner, planted, fails the logic module's count, naming a program compiled twice, and with the issue's fixture run it counts ${ISSUE_COMPILES} for ${ISSUE_PROGRAMS} on the packs the issue read`, { timeout: 12 * 60_000 }, async (t) => {
  const base = await readingsUnderPlantedRunners([MERGE_BASE_RUNNER], WITHOUT_THE_BASE_RUNNER, logicPacksIssueFirst());
  t.diagnostic(`planted ${MERGE_BASE_RUNNER}, compiles by pack: ${countsByPack(base.checks)}; ${secondItems(base)}`);
  const problems = compiledAgainProblems(base);
  const twice = firstProgramNamed(problems);
  must(base.madeOnPacksTheIssueRead > ISSUE_PROGRAMS, `AC1 ${AC[1]}: the planted runner ${MERGE_BASE_RUNNER} counted ${base.madeOnPacksTheIssueRead} compiles on the checks of the packs the issue read, no more than their ${ISSUE_PROGRAMS} different programs, so it isn't the merge base's runner (${countsByPack(base.checks)})`);
  must(twice !== null, `AC1 ${AC[1]}: the judge doesn't name a program compiled twice under the planted runner ${MERGE_BASE_RUNNER}, which compiles a program for each item that runs it:\n  ${problems.slice(0, 12).join('\n  ') || 'no problem found'}`);
  t.diagnostic(`the judge fails the planted runner, naming program ${twice}: ${problems.length} problems, the first: ${problems[0]}`);
  const issue = await readingsUnderPlantedRunners([MERGE_BASE_RUNNER, FIXTURE_RUN_OF_THE_ISSUES_MERGE_BASE], WITHOUT_THE_BASE_RUNNER, logicPacksIssueFirst().filter((lp) => lp.readByIssue), { again: false });
  t.diagnostic(`planted ${MERGE_BASE_RUNNER} and ${FIXTURE_RUN_OF_THE_ISSUES_MERGE_BASE}, compiles by pack: ${countsByPack(issue.checks)}`);
  must(issue.made === ISSUE_COMPILES, `AC1 ${AC[1]}: the planted runners ${MERGE_BASE_RUNNER} and ${FIXTURE_RUN_OF_THE_ISSUES_MERGE_BASE} counted ${issue.made} compiles on the checks of the ${PACK_FOLDERS_THE_ISSUE_READ.length} packs the issue read, where the issue's merge base counts ${ISSUE_COMPILES} for ${ISSUE_PROGRAMS} different programs (${countsByPack(issue.checks)})`);
});
