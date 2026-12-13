import test from 'node:test';
import { AC, ISSUE_COMPILES, ISSUE_PROGRAMS, must } from '../3529/common.mjs';
import { compiledAgainProblems, countsByPack, firstProgramNamed, shippedPacks } from '../3529/logic.mjs';
import { coreCountProblems, compilesAtFirstAnswer, differentWasmAssets, logicPacksIssueFirst, readingsUnderPlantedRunners } from './readings.mjs';

const MERGE_BASE_RUNNER = 'item_compiles_own_program';

function shippedPacksWithoutLibrariesOrInterfaces() {
  const shipped = shippedPacks();
  const rest = shipped.filter(({ manifest }) => manifest.libs === undefined && manifest.interfaces === undefined);
  return { shipped, rest, restFolders: rest.map(({ folder }) => folder), restPrograms: differentWasmAssets(rest) };
}

function verdictNamingAProgram(problems, read) {
  const again = compiledAgainProblems(read);
  const twice = firstProgramNamed(again);
  return { problems, twice, text: `${problems.join('; ')}.${twice ? ` A program compiled twice: ${twice}.` : ''} On deep-logic of the same build: ${countsByPack(read.checks)}${again.length ? `; ${again.slice(0, 4).join('; ')}` : ''}` };
}

test(`AC1 ${AC[1]} a fresh canvas core with the shipped packs answers its first call having counted as many compiles as it compiled different programs: ${ISSUE_PROGRAMS} for the packs the issue read, beside what the packs it didn't read compile`, { timeout: 20 * 60_000 }, async (t) => {
  const { shipped, rest, restFolders, restPrograms } = shippedPacksWithoutLibrariesOrInterfaces();
  const all = await compilesAtFirstAnswer(shipped);
  const restCount = await compilesAtFirstAnswer(rest);
  const read = await readingsUnderPlantedRunners([], `The canvas core answers a compile count and deep-logic of the same build doesn't, so the newer packs' share can't be taken off the core's count`, logicPacksIssueFirst());
  t.diagnostic(`a core with all ${shipped.length} shipped packs counted ${all}; one with the ${rest.length} that carry no libraries or interfaces, ${restCount}; deep-logic, the issue's packs first: ${countsByPack(read.checks)}`);
  const verdict = verdictNamingAProgram(coreCountProblems({ all, rest: restCount, restPrograms, restFolders, read }), read);
  must(verdict.problems.length === 0, `AC1 ${AC[1]}: a fresh canvas core with the shipped packs didn't count one compile for each different program it compiled: ${verdict.text}`);
});

test(`AC1 ${AC[1]} a core's count made with the merge base's runner, planted in deep-logic beside a real core's count without the logic packs, fails the same judge, naming a program compiled twice`, { timeout: 20 * 60_000 }, async (t) => {
  const { rest, restFolders, restPrograms } = shippedPacksWithoutLibrariesOrInterfaces();
  const restCount = await compilesAtFirstAnswer(rest);
  const base = await readingsUnderPlantedRunners([MERGE_BASE_RUNNER], `The merge base's count can't be read without the planted runner ${MERGE_BASE_RUNNER}`, logicPacksIssueFirst());
  const all = restCount + base.made;
  t.diagnostic(`as a core with the merge base's runner counts: ${restCount} without the logic packs and ${base.made} on their checks, ${all} in all (the issue reads ${ISSUE_COMPILES} for ${ISSUE_PROGRAMS} on its merge base)`);
  const verdict = verdictNamingAProgram(coreCountProblems({ all, rest: restCount, restPrograms, restFolders, read: base }), base);
  must(verdict.problems.length > 0, `AC1 ${AC[1]}: the judge passed a core count made with the planted runner ${MERGE_BASE_RUNNER}, which compiles a program for each item that runs it: ${verdict.text}`);
  must(verdict.twice !== null, `AC1 ${AC[1]}: the judge fails the planted runner ${MERGE_BASE_RUNNER} without naming a program compiled twice: ${verdict.text}`);
  t.diagnostic(`the judge fails it, naming program ${verdict.twice}: ${verdict.problems[0]}`);
});
