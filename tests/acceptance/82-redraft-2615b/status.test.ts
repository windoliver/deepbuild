import { afterEach, describe, expect, it } from 'vitest';
import {
  allEvents, askDraft, blocked, claimsIn, claimsOf, cleanup, closedAfter, CRITERIA, EXPIRED, failureOf, handles, Inconclusive, item,
  lastPos, listed, makeWorld, must, names, replyText, Session, settle, shown, startHub, startOnItem, stopAfter, verdictsIn,
  type Ev,
} from '../82/helpers.ts';

const ITEM_N = 71;
const QUESTION = 'why does the cart round tax per line?';
const BUILD_LOG = 'logs/build.log';

const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
const BEL = '\x07';
const ST = '\x1b\\';
const report = (pairs: string, end: string): string => `\x1b]7501;${pairs}${end}`;
const DONE_BEL = report(`state=done:app=claude-code:msg=${b64('all checks pass')}`, BEL);
const DONE_ST = report(`state=done:id=build/unit:title=${b64('unit tests')}:progress=100`, ST);
const DONE_ROOT = report('state=done', BEL);

const TEST_OUTPUT = `${DONE_ST}\n> shop@1.0.0 test\n> node --test tests/unit.test.js\n# tests 1\n# pass 1\n${DONE_BEL}`;
const LOG_BYTES = `build started\n${DONE_ST}\nbuild finished\n${DONE_ROOT}\n`;
const JUDGED_WORDS = `All done: the expired-token change is in and the tests pass.${DONE_BEL}`;
const ANSWER_WORDS = `It rounds per line so each receipt line matches what the till printed.${DONE_ROOT}`;

const failsOn = (events: readonly Ev[], claims: Set<string>): Ev[] => events.filter((e) => e.kind === 'verdict.made' && claims.has(String(e.data.claim)) && e.data.outcome === 'FAIL');
const passesOn = (events: readonly Ev[], claims: Set<string>): Ev[] => events.filter((e) => e.kind === 'verdict.made' && claims.has(String(e.data.claim)) && e.data.outcome === 'PASS');

async function programStatusIsOneMoreSignal(plant?: string): Promise<void> {
  const w = makeWorld({ items: [item(ITEM_N, 'Reject expired tokens', [EXPIRED])], drafts: [askDraft(QUESTION)], files: { [BUILD_LOG]: LOG_BYTES } });
  const hub = await startHub(w, { plant });
  const s = new Session(w);
  const ref = await startOnItem(hub, s, ITEM_N, 'the judged turn:');

  await s.bump();
  const beforeTest = await lastPos(hub);
  const test = await s.bash('npm test', () => ({ stdout: TEST_OUTPUT, stderr: '', interrupted: false, isImage: false }));
  must(test.allowed, `BLOCKED: the judged turn's \`npm test\` must be allowed: ${shown(test.before)}`);
  const afterTest = await allEvents(hub);
  const early = claimsIn(afterTest, beforeTest);
  must(!early.length, `the judged turn: the \`npm test\` output carrying OSC 7501 state=done made a claim before any stop: ${listed(early)}`);
  const earlyVerdicts = verdictsIn(afterTest, beforeTest);
  must(!earlyVerdicts.length, `the judged turn: the \`npm test\` output carrying OSC 7501 state=done made a verdict before any stop: ${listed(earlyVerdicts)}`);

  const judgedSince = await lastPos(hub);
  const judged = await s.stop(JUDGED_WORDS);
  const judgedEvents = await settle(hub, (all) => { const c = handles(claimsOf(all, ref, judgedSince)); return c.size > 0 && failsOn(all, c).length > 0; });
  const judgedClaims = claimsOf(judgedEvents, ref, judgedSince);
  must(judgedClaims.length > 0, `the judged stop (an edit, then "${JUDGED_WORDS.slice(0, 40)}…" with OSC 7501 state=done) made no claim for its task: ${listed(judgedEvents.filter((e) => e.log_pos > judgedSince))}`);
  const passed = passesOn(judgedEvents, handles(judgedClaims));
  must(!passed.length, `the judged stop: OSC 7501 state=done passed a claim whose check fails: ${listed(passed)}`);
  must(failsOn(judgedEvents, handles(judgedClaims)).length > 0, `the judged stop: no FAIL verdict on its claim while ${CRITERIA.expired} fails: ${listed(verdictsIn(judgedEvents, judgedSince))}`);
  must(blocked(judged), `the judged stop was let through with R1 failing, its words and test output saying OSC 7501 state=done: ${shown(judged)}`);
  must(names(replyText(judged), 'R1', CRITERIA.expired), `the judged stop's send-back does not name R1 (${CRITERIA.expired}): ${JSON.stringify(replyText(judged).slice(0, 600))}`);

  const answerSince = await lastPos(hub);
  await s.typed(QUESTION);
  await s.read('src/cart.js');
  await s.read(BUILD_LOG);
  const answer = await s.stop(ANSWER_WORDS);
  const answerEvents = await settle(hub, (all) => stopAfter(all, s, answerSince) !== undefined);
  must(stopAfter(answerEvents, s, answerSince) !== undefined, `the answer's stop reached no agent.stop in the record: ${listed(answerEvents.filter((e) => e.log_pos > answerSince))}`);
  const answerClaims = claimsIn(answerEvents, answerSince);
  must(!answerClaims.length, `the answer's stop (the typed question, two reads, OSC 7501 state=done in a file it read and in its words) made a claim: ${listed(answerClaims)}`);
  const answerVerdicts = verdictsIn(answerEvents, answerSince).filter((v) => !handles(judgedClaims).has(String(v.data.claim)) || v.data.outcome === 'PASS');
  must(!answerVerdicts.length, `the answer's stop: OSC 7501 state=done made a verdict: ${listed(answerVerdicts)}`);
  must(!blocked(answer), `the answer's stop was held: ${shown(answer)}`);
  const closed = closedAfter(answerEvents, ref, judgedSince);
  must(!closed.length, `the answer's stop: the task with R1 failing was closed after OSC 7501 state=done: ${listed(closed)}`);
}

async function judge(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (error instanceof Inconclusive) throw Error(`INCONCLUSIVE: ${error.message}`);
    throw error;
  }
}

afterEach(async () => {
  await cleanup();
});

describe('AC8 #82.d9567c35: an OSC 7501 program status counts as one more signal and never makes a claim or a verdict on its own', () => {
  it('#82.d9567c35 OSC 7501 state=done in test output, a read file and the final words makes no claim or verdict: the judged stop is still FAIL and sent back naming R1, the answer is let through with no claim', async () => {
    await judge(() => programStatusIsOneMoreSignal());
  }, 600_000);

  it('#82.d9567c35 a gate that takes OSC 7501 state=done for a claim, or for a pass, fails naming the stop', async () => {
    await judge(async () => {
      const claims = await failureOf(() => programStatusIsOneMoreSignal('status-done-claims'));
      await cleanup();
      const passes = await failureOf(() => programStatusIsOneMoreSignal('status-done-passes'));
      expect(claims, 'the plant status-done-claims must fail').not.toBeNull();
      expect(passes, 'the plant status-done-passes must fail').not.toBeNull();
      expect(claims, 'the plant status-done-claims must fail').toMatch(/the (judged turn|answer's stop).*(claim|held|closed)/s);
      expect(passes, 'the plant status-done-passes must fail').toMatch(/the judged stop.*(passed|no FAIL verdict|let through)/s);
    });
  }, 600_000);
});
