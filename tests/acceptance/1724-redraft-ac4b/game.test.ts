import { afterEach, describe, it } from 'vitest';
import {
  AC4, GOAL, PLAYTEST, RUNS, TEST_MS, UMBRELLA, askedAfter, cleanupAll, evidenceText, gameRun, judgedBy, must, namesUmbrella, outcomeOf, runResults,
  runsOfCheck, sayAsks, sayRuns, sayVerdicts, unblockAsks, type Line,
} from './helpers.ts';

afterEach(cleanupAll, 60_000);

const HASH = /^[0-9a-f]{64}$/;
const sayResults = (rs: readonly Line[]): string => rs.map((r) => JSON.stringify(r).slice(0, 400)).join(' | ') || 'none';

describe(`${AC4} the game run reads BLOCKED with one unblock ask naming ${UMBRELLA} while the build lacks logic, and PASS once it has logic only on #1164's board end state and the bot's playtest runs, each replayed`, () => {
  it(`${AC4} in a hub whose canvas core lacks logic, the game run reads BLOCKED, never PASS, with one unblock ask naming ${UMBRELLA}`, async () => {
    const g = await gameRun('without-logic', 'rules', AC4);
    const verdicts = judgedBy(g.events, g.claim);
    must(verdicts.length > 0, `${AC4} ${g.claim}: the game run is never skipped, so its claim is judged: no verdict; its runs: ${sayRuns(g.events, g.claim)}; deep_show answered ${JSON.stringify(g.shown).slice(0, 600)}`);
    must(!verdicts.some((v) => outcomeOf(v) === 'PASS'), `${AC4} ${g.claim}: the build lacks logic, so the game run never reads PASS: ${sayVerdicts(verdicts)}`);
    must(outcomeOf(verdicts.at(-1)) === 'BLOCKED', `${AC4} ${g.claim}: the build lacks logic, so the game run reads BLOCKED: ${sayVerdicts(verdicts)}; its runs: ${sayRuns(g.events, g.claim)}`);
    const asks = unblockAsks(await askedAfter(g, 120_000), g.since);
    must(asks.length === 1, `${AC4} ${g.claim}: the BLOCKED game run raises one unblock ask: ${asks.length} raised: ${sayAsks(asks)}`);
    must(namesUmbrella(asks[0]!), `${AC4} ${g.claim}: the game run's unblock ask names ${UMBRELLA}, the logic module's umbrella: ${sayAsks(asks)}`);
  }, TEST_MS);

  it(`${AC4} in a hub whose canvas core has logic, the game run reads PASS on the policy bot's ${RUNS} playtest runs, each reaching ${GOAL} and replayed, with no BLOCKED and no unblock ask naming ${UMBRELLA}`, async () => {
    const g = await gameRun('with-logic', 'rules', AC4);
    const verdicts = judgedBy(g.events, g.claim);
    must(!verdicts.some((v) => outcomeOf(v) === 'BLOCKED'), `${AC4} ${g.claim}: the build has logic, so the game run never reads BLOCKED: ${sayVerdicts(verdicts)}`);
    const runs = runsOfCheck(g.events, g.claim, PLAYTEST.name);
    must(runs.length > 0, `${AC4} ${g.claim}: the spec's ${PLAYTEST.name} (playtest on doc ${PLAYTEST.doc}) has no run in the record; deep_run answered ${JSON.stringify(g.ran).slice(0, 600)}; the claim's runs: ${sayRuns(g.events, g.claim)}`);
    const run = runs.at(-1)!;
    must(String(run.finished?.data.outcome) === 'passed', `${AC4} ${g.claim}: the policy bot plays #1164's presses, X wins on the top row, so ${PLAYTEST.name}'s run ${run.run} passes: ${JSON.stringify(run.finished?.data ?? 'unfinished').slice(0, 900)}`);
    const results = await runResults(g.w, run.finished);
    must(results.length === RUNS, `${AC4} ${g.claim}: the run ${run.run} of ${PLAYTEST.name} keeps each of the bot's ${RUNS} runs as evidence, with its track and its replay: ${results.length} kept: ${sayResults(results)}`);
    for (const r of results) {
      must(r['outcome'] === 'reached', `${AC4} ${g.claim}: each of the bot's runs reaches ${GOAL}, #1164's board end state: ${sayResults([r])}`);
      must(HASH.test(String(r['track'])) && HASH.test(String(r['replay'])), `${AC4} ${g.claim}: each of the bot's runs is replayed, its track and its replay kept by hash: ${sayResults([r])}`);
    }
    const last = verdicts.at(-1);
    must(outcomeOf(last) === 'PASS' && last!.log_pos > run.finished!.log_pos, `${AC4} ${g.claim}: on the playtest's passed run the game run reads PASS: ${sayVerdicts(verdicts)}`);
    const asks = unblockAsks(g.events, g.since).filter(namesUmbrella);
    must(asks.length === 0, `${AC4} ${g.claim}: the build has logic, so no unblock ask names ${UMBRELLA}: ${sayAsks(asks)}`);
  }, TEST_MS);

  it(`${AC4} planted twin: #1164's takes_taken_cell program takes O's press on X's cell, so the board never ends as #1164's with X the winner, ${PLAYTEST.name} misses ${GOAL}, and the game run reads FAIL naming it, never PASS`, async () => {
    const g = await gameRun('with-logic', 'takes_taken_cell', AC4);
    const verdicts = judgedBy(g.events, g.claim);
    must(!verdicts.some((v) => outcomeOf(v) === 'PASS'), `${AC4} ${g.claim}: the twin's board doesn't end as #1164's, so the game run never reads PASS: ${sayVerdicts(verdicts)}`);
    const run = runsOfCheck(g.events, g.claim, PLAYTEST.name).at(-1);
    must(run !== undefined && String(run.finished?.data.outcome) === 'failed', `${AC4} ${g.claim}: the twin's run of ${PLAYTEST.name} fails: ${run ? JSON.stringify(run.finished?.data ?? 'unfinished').slice(0, 900) : `no run; the claim's runs: ${sayRuns(g.events, g.claim)}`}`);
    const said = `${JSON.stringify(run!.finished!.data)} ${await evidenceText(g.w, run!.finished)}`;
    must(said.includes('playtest.goal_missed') && said.includes(GOAL), `${AC4} ${g.claim}: the twin's run of ${PLAYTEST.name} fails with playtest.goal_missed naming ${GOAL}: ${said.slice(0, 1500)}`);
    must(outcomeOf(verdicts.at(-1)) === 'FAIL', `${AC4} ${g.claim}: the twin's game run reads FAIL: ${sayVerdicts(verdicts)}`);
  }, TEST_MS);
});
