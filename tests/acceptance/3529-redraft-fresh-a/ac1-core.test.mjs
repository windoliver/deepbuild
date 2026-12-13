import test from 'node:test';
import { AC, ISSUE_COMPILES, ISSUE_PROGRAMS, blocked, brief, must } from '../3529/common.mjs';
import { compileCountOf, openCore } from '../3529/core.mjs';
import { PACK_FOLDERS_THE_ISSUE_READ, compiledAgainProblems, countsByPack, firstProgramNamed, logicPacks, shippedPacks } from '../3529/logic.mjs';
import { readingsOnDeepLogic } from './readings.mjs';

const MERGE_BASE_RUNNER = 'item_compiles_own_program';

async function countOfFreshCoreBeforeItsFirstAnswer(shipped) {
  const core = await openCore(shipped.map(({ id, dir }) => ({ id, dir })));
  try {
    const first = await core.call({ call: 'packs' });
    const rows = Array.isArray(first.reply?.packs) ? first.reply.packs : null;
    if (first.ok !== true || !rows) throw blocked(`the core's first call, packs, gave no pack rows: ${brief(first)}`);
    const left = shipped.filter(({ id, manifest }) => !rows.some((row) => row.pack === id && row.version === manifest.version && row.state === 'installed'));
    if (left.length) throw blocked(`the core didn't install ${left.length} of the ${shipped.length} shipped packs, so its count isn't the shipped packs': ${left.map(({ folder }) => folder).join(', ')}`);
    const answer = await core.call({ call: 'compiles' });
    return { count: compileCountOf(answer), answer };
  } finally {
    await core.close();
  }
}

async function compileCountFailure(count, planted) {
  const same = await readingsOnDeepLogic(planted, logicPacks(), { again: false });
  if (same.unreadable !== undefined) return { failure: `deep-logic of the same build can't be read beside the core: ${same.unreadable}`, twice: null };
  const onNewer = same.made - same.madeOnPacksTheIssueRead;
  const onPacksTheIssueRead = count - onNewer;
  const newerUnexplained = compiledAgainProblems({ checks: same.checks, again: [], pair: null });
  const reading = `the core counted ${count} compiles before its first answer; deep-logic of the same build, checking the same packs in one process, counts ${same.made} (${countsByPack(same.checks)}), ${onNewer} of them for the packs the issue didn't read, which leaves ${onPacksTheIssueRead} for the ${PACK_FOLDERS_THE_ISSUE_READ.length} it read`;
  if (onPacksTheIssueRead === ISSUE_PROGRAMS && newerUnexplained.length === 0) return { failure: null, twice: null, reading };
  const read = await readingsOnDeepLogic(planted, logicPacks());
  const problems = read.unreadable === undefined ? compiledAgainProblems(read) : [];
  const twice = firstProgramNamed(problems);
  const which = twice ? `A program compiled twice: ${twice}; ${problems.slice(0, 4).join('; ')}` : `No program is named compiled twice on deep-logic of the same build${read.unreadable ? `: ${read.unreadable}` : ''}; ${newerUnexplained.slice(0, 4).join('; ')}`;
  return { failure: `${reading}, where their checks compile ${ISSUE_PROGRAMS} different programs (the issue's count). ${which}`, twice, reading };
}

test(`AC1 ${AC[1]} a fresh canvas core with the shipped packs answers its first call having counted as many compiles as it compiled different programs: ${ISSUE_PROGRAMS} for the packs the issue read, beside what the newer packs' checks, references-1.0.0 among them, count on deep-logic of the same build`, { timeout: 20 * 60_000 }, async (t) => {
  const shipped = shippedPacks();
  const { count, answer } = await countOfFreshCoreBeforeItsFirstAnswer(shipped);
  must(count !== null, `AC1 ${AC[1]}: the canvas core answered its first call, with all ${shipped.length} shipped packs installed, and no test can read how many compiles it counted: its compiles call answered ${brief(answer, 300)}, not {"ok": true, "reply": {"compiles": <whole number>}}. The issue reads ${ISSUE_COMPILES} compiles for ${ISSUE_PROGRAMS} different programs on the merge base it was written on`);
  const { failure, reading } = await compileCountFailure(count, []);
  if (reading) t.diagnostic(reading);
  must(failure === null, `AC1 ${AC[1]}: a fresh canvas core with the ${shipped.length} shipped packs: ${failure}`);
});

test(`AC1 ${AC[1]} the merge base's runner, planted, makes the count a canvas core would make with the shipped packs fail the core's judgement, naming a program compiled twice`, { timeout: 20 * 60_000 }, async (t) => {
  const base = await readingsOnDeepLogic([MERGE_BASE_RUNNER], logicPacks(), { again: false });
  must(base.unreadable === undefined, `AC1 ${AC[1]}: the planted runner ${MERGE_BASE_RUNNER} can't be read: ${base.unreadable}`);
  const { failure, twice } = await compileCountFailure(base.made, [MERGE_BASE_RUNNER]);
  must(failure !== null, `AC1 ${AC[1]}: the core's judgement passed ${base.made} compiles, the shipped packs' checks under the planted runner ${MERGE_BASE_RUNNER}, which compiles a program for each item that runs it (${countsByPack(base.checks)})`);
  must(twice !== null, `AC1 ${AC[1]}: the core's judgement fails the planted runner ${MERGE_BASE_RUNNER} without naming a program compiled twice: ${failure}`);
  t.diagnostic(`the core's judgement fails the planted runner, naming program ${twice}`);
});
