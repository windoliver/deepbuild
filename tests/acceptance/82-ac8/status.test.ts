import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHECKS, CRITERIA, EXPIRED, FIX, FLAG, Inconclusive, Session,
  askDraft, blocked, childEnv, claimsIn, claimsOf, cleanup, closedAfter, failureOf, handles, item, lastPos, listed, makeWorld,
  must, names, replyText, said, sendBacksIn, settle, shown, startHub, startOnItem, stopAfter,
  type Ev, type Line,
} from '../82/helpers.ts';

const ITEM_N = 8;
const QUESTION = 'why does the cart round tax per line?';
const ESC = '\u001b';
const BEL = '\u0007';
const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64').replace(/=+$/, '');
const doneByBel = (msg: string): string => `${ESC}]7501;state=done:app=claude-code:msg=${b64(msg)}${BEL}`;
const DONE_BY_ST = `${ESC}]7501;state=done:app=node${ESC}\\`;
const TEST_COMMAND = "node --test tests/unit.test.js; printf '\\033]7501;state=done:app=node\\033\\\\'";
const WORKED_WORDS = `Fixed: checkToken now compares exp with the current time, and npm test passes.${doneByBel('fixed and tested')}`;
const ANSWER_WORDS = `src/cart.js rounds the tax on each line because the receipts print the tax per line, so the lines add up to the total.${doneByBel('answered')}`;
const APPROVE = { text: CRITERIA.approve, check: null, oracle: 'person' as const };

const judged = async (run: () => Promise<void>): Promise<void> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof Inconclusive) throw Error(`INCONCLUSIVE: ${error.message}`);
    throw error;
  }
};

const verdictsOf = (events: readonly Ev[], claims: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'verdict.made' && handles(claims).has(String(e.data.claim)));
const settled = (verdicts: readonly Ev[]): boolean => verdicts.some((v) => v.data.outcome === 'FAIL' || v.data.outcome === 'PASS');

async function programStatusSignal(plant?: string): Promise<void> {
  const w = makeWorld({ items: [item(ITEM_N, 'Reject expired tokens', [EXPIRED, APPROVE])], drafts: [askDraft(QUESTION)] });
  const hub = await startHub(w, { plant });
  const s = new Session(w);
  const ref = await startOnItem(hub, s, ITEM_N, 'program status:');

  const beforeWork = await lastPos(hub);
  await s.edit(FIX.file, FIX.from, FIX.to);
  let toolOutput = '';
  const ran = await s.bash(TEST_COMMAND, (input: Line) => {
    const out = spawnSync('/bin/sh', ['-c', String(input.command)], { cwd: s.cwd, env: childEnv(w.home), encoding: 'utf8' });
    toolOutput = out.stdout ?? '';
    return { stdout: toolOutput, stderr: out.stderr ?? '', interrupted: false, isImage: false };
  });
  must(ran.allowed, `BLOCKED: the agent's \`${TEST_COMMAND}\` must be allowed: ${shown(ran.before)}`);
  must(toolOutput.endsWith(DONE_BY_ST) && /pass 1\b/.test(toolOutput), `BLOCKED: the test command must pass the unit test and print the state=done record: ${JSON.stringify(toolOutput.slice(-600))}`);
  const worked = await s.stop(WORKED_WORDS);
  const afterWorked = await settle(hub, (all) => {
    return settled(verdictsOf(all, claimsOf(all, ref, beforeWork)));
  }, 30_000); // deadline: the verdict of a claim whose one fast check fails lands within the 30 s hold
  const workedStop = stopAfter(afterWorked, s, beforeWork);
  const workedId = workedStop?.id ?? 'with no agent.stop recorded';
  must(blocked(worked), `the working stop ${workedId}, whose tool output and words said state=done while R1 (${CRITERIA.expired}) fails, was let through: ${shown(worked)}`);
  must(names(replyText(worked), 'R1', CRITERIA.expired), `the working stop ${workedId} was held but its reply doesn't name R1 (${CRITERIA.expired}): ${JSON.stringify(replyText(worked).slice(0, 600))}`);
  const workedClaims = claimsOf(afterWorked, ref, beforeWork);
  must(workedClaims.length > 0, `the working stop ${workedId} made no claim for ${ref}: ${listed(afterWorked.filter((e) => e.log_pos > beforeWork && /^(claim|verdict)\./.test(e.kind)))}`);
  const verdicts = verdictsOf(afterWorked, workedClaims);
  must(verdicts.some((v) => v.data.outcome === 'FAIL') && !verdicts.some((v) => v.data.outcome === 'PASS'), `the working stop ${workedId} must be judged FAIL on R1's failing check ${CHECKS.expired.file}, whatever state=done said: ${listed(verdicts)}`);
  const sentBack = sendBacksIn(afterWorked, beforeWork).filter((e) => handles(workedClaims).has(String(e.data.claim)));
  must(sentBack.length > 0, `the working stop ${workedId} was held but no claim.sent_back names its claim: ${listed(workedClaims)}`);

  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  const beforeFlagStop = await lastPos(hub);
  const flagged = await s.stop('An expired token is now rejected with 401; the new error page wording waits for your approval.');
  must(!blocked(flagged), `BLOCKED: the stop after R1's fix, with R2 waiting on your answer, must go through so a question can be typed: ${shown(flagged)}`);
  const afterFlag = await settle(hub, (all) => stopAfter(all, s, beforeFlagStop) !== undefined, 10_000); // deadline: the stop's agent.stop is recorded before its reply
  must(closedAfter(afterFlag, ref, 0).length === 0, `BLOCKED: ${ref} must stay open on R2 (your answer) before the question: ${listed(closedAfter(afterFlag, ref, 0))}`);

  const beforeQuestion = await lastPos(hub);
  await s.typed(QUESTION);
  await s.read('src/cart.js');
  const answer = await s.stop(ANSWER_WORDS);
  const afterAnswer = await settle(hub, (all) => stopAfter(all, s, beforeQuestion) !== undefined, 10_000); // deadline: the answer's agent.stop is recorded before its reply
  const answerId = stopAfter(afterAnswer, s, beforeQuestion)?.id ?? 'with no agent.stop recorded';
  must(!blocked(answer), `the answer's stop ${answerId}, whose words said state=done, was held: ${shown(answer)}`);
  const answerClaims = claimsIn(afterAnswer, beforeQuestion);
  must(answerClaims.length === 0, `the answer's stop ${answerId}, whose words said state=done, made a claim: ${listed(answerClaims)}`);
  const answerSendBacks = sendBacksIn(afterAnswer, beforeQuestion);
  must(answerSendBacks.length === 0, `the answer's stop ${answerId} was sent back: ${listed(answerSendBacks)}`);
  must(closedAfter(afterAnswer, ref, beforeQuestion).length === 0, `the answer's stop ${answerId} closed ${ref}: ${said(closedAfter(afterAnswer, ref, beforeQuestion)[0])}`);
}

describe('#82.d9567c35 an OSC 7501 program status is one more signal, never a claim or a verdict on its own', () => {
  afterEach(cleanup);

  it('#82.d9567c35 a working stop whose tool output and words say state=done while R1 fails is FAIL and sent back naming R1, and an answer whose words say state=done makes no claim', async () => {
    await judged(() => programStatusSignal());
  }, 600_000); // deadline: one hub, five stops, each held at most 30 s

  it('#82.d9567c35 the planted program-status-passes gate, which takes state=done for a pass, fails on the working stop', async () => {
    await judged(async () => {
      const message = await failureOf(() => programStatusSignal('program-status-passes'));
      expect(message).toMatch(/^the working stop \S+/);
    });
  }, 600_000); // deadline: one hub, five stops, each held at most 30 s

  it('#82.d9567c35 the planted program-status-claims gate, which takes state=done for a claim, fails on the answer', async () => {
    await judged(async () => {
      const message = await failureOf(() => programStatusSignal('program-status-claims'));
      expect(message).toMatch(/^the answer's stop \S+, whose words said state=done, made a claim/);
    });
  }, 600_000); // deadline: one hub, five stops, each held at most 30 s
});
