import { afterEach, describe, it } from 'vitest';
import {
  AC4, BOARD_END, LOGIC_ISSUE, PLAYTEST, RUNS, TEST_MS, cleanup, coreModules, judgedBy, must, namesIssue, outcomeOf, playGame, playtestResults, sayAsks, sayRuns,
  sayVerdicts, unblockAsks,
} from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${AC4} the game run reads BLOCKED naming ${LOGIC_ISSUE} without logic, and PASS only on #1164's board end state and the bot's replayed playtest runs with it`, () => {
  it(`${AC4} without logic in the build the game run reads BLOCKED, never PASS, with one unblock ask naming ${LOGIC_ISSUE}`, async () => {
    const modules = coreModules(AC4);
    must(modules.length > 0 && !modules.includes('logic'), `BLOCKED: ${AC4} the hub's canvas core must be a build without the logic module (cargo build --locked -p deep-show --features test-leave-out-logic); its registry lists ${modules.join(', ')}`);
    const g = await playGame('rules', AC4);
    const verdicts = judgedBy(g.events, g.claim);
    must(verdicts.length > 0, `${AC4} ${g.claim} must be judged: no verdict was recorded; its runs: ${sayRuns(g.events, g.claim)}`);
    must(!verdicts.some((v) => outcomeOf(v) === 'PASS'), `${AC4} ${g.claim}: the game needs logic, which the build lacks, so its run is never PASS: ${sayVerdicts(verdicts)}`);
    must(outcomeOf(verdicts.at(-1)) === 'BLOCKED', `${AC4} ${g.claim}: the game run reads BLOCKED while the build lacks logic: ${sayVerdicts(verdicts)}; its runs: ${sayRuns(g.events, g.claim)}`);
    const asks = unblockAsks(g.events, g.since);
    must(asks.length === 1, `${AC4} ${g.claim}: the BLOCKED game run raises exactly one unblock ask; it raised ${asks.length}: ${sayAsks(asks)}`);
    must(namesIssue(asks[0]!, LOGIC_ISSUE), `${AC4} ${g.claim}: the game run's unblock ask names ${LOGIC_ISSUE}, the logic module's issue: ${sayAsks(asks)}`);
  }, TEST_MS);

  it(`${AC4} with logic in the build the game run reads PASS on #1164's board end state and ${RUNS} policy bot playtest runs, each replayed, with no unblock ask`, async () => {
    const modules = coreModules(AC4);
    must(modules.includes('logic'), `BLOCKED: ${AC4} the hub's canvas core must be the default build, with the logic module (cargo build --locked -p deep-show); its registry lists ${modules.join(', ')}`);
    const g = await playGame('rules', AC4);
    const verdicts = judgedBy(g.events, g.claim);
    const { finished, results, text } = await playtestResults(g.w, g.events, g.claim);
    must(finished !== undefined, `${AC4} ${g.claim}: the spec's ${PLAYTEST.name} has a finished run in the record; its runs: ${sayRuns(g.events, g.claim)}; deep_run answered ${JSON.stringify(g.ran).slice(0, 900)}`);
    must(String(finished.data.outcome) === 'passed', `${AC4} ${g.claim}: the bot's playtest of the game passes: ${JSON.stringify(finished.data).slice(0, 900)}`);
    must(results.length === RUNS, `${AC4} ${g.claim}: the playtest's evidence holds each of its ${RUNS} runs' results with its track and replay; it holds ${results.length}: ${text.slice(0, 1200) || 'no evidence'}`);
    for (const [i, r] of results.entries()) {
      must(r.outcome === 'reached', `${AC4} ${g.claim}: run ${i} of ${PLAYTEST.name} reaches ${BOARD_END}, #1164's board end state; it reads ${r.outcome}`);
      must(/^[0-9a-f]{64}$/.test(r.replay) && /^[0-9a-f]{64}$/.test(r.track), `${AC4} ${g.claim}: run ${i} of ${PLAYTEST.name} was replayed, its track and replay kept by hash: track ${r.track}, replay ${r.replay}`);
    }
    must(outcomeOf(verdicts.at(-1)) === 'PASS', `${AC4} ${g.claim}: with logic in the build and the playtest passed, the game run reads PASS: ${sayVerdicts(verdicts)}; its runs: ${sayRuns(g.events, g.claim)}`);
    const asks = unblockAsks(g.events, g.since);
    must(asks.length === 0, `${AC4} ${g.claim}: with logic in the build the game run raises no unblock ask: ${sayAsks(asks)}`);
  }, TEST_MS);

  it(`${AC4} planted twin: #1164's takes_taken_cell rules miss the board end state, so with logic in the build the game run never reads PASS and its playtest fails naming ${BOARD_END}`, async () => {
    const modules = coreModules(AC4);
    must(modules.includes('logic'), `BLOCKED: ${AC4} the hub's canvas core must be the default build, with the logic module (cargo build --locked -p deep-show); its registry lists ${modules.join(', ')}`);
    const g = await playGame('takes_taken_cell', AC4);
    const verdicts = judgedBy(g.events, g.claim);
    must(verdicts.length > 0, `${AC4} ${g.claim} must be judged: no verdict was recorded; its runs: ${sayRuns(g.events, g.claim)}`);
    must(!verdicts.some((v) => outcomeOf(v) === 'PASS'), `${AC4} ${g.claim}: the twin's board never reaches #1164's end state, so the game run is never PASS: ${sayVerdicts(verdicts)}`);
    must(outcomeOf(verdicts.at(-1)) === 'FAIL', `${AC4} ${g.claim}: the twin's playtest misses ${BOARD_END}, so the game run reads FAIL: ${sayVerdicts(verdicts)}; its runs: ${sayRuns(g.events, g.claim)}`);
    const { finished, text } = await playtestResults(g.w, g.events, g.claim);
    must(String(finished?.data.outcome) === 'failed', `${AC4} ${g.claim}: the twin's playtest run fails: ${JSON.stringify(finished?.data ?? {}).slice(0, 900)}`);
    must(text.includes('playtest.goal_missed') && text.includes(BOARD_END), `${AC4} ${g.claim}: the twin's playtest evidence names playtest.goal_missed and ${BOARD_END}: ${text.slice(0, 1200) || 'no evidence'}`);
  }, TEST_MS);
});
