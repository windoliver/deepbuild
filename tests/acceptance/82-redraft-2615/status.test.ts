import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CLI, CRITERIA, DEEP_HOOK, EXPIRED, FIX, FLAG, Inconclusive, NODE, Session, childEnv, control, git,
  askDraft, blocked, claimsIn, claimsOf, cleanup, closedAfter, failureOf, handles, item, lastPos, listed, loadReading, loaded,
  makeWorld, must, names, replyText, sendBacksIn, settle, shown, startHub, startOnItem, stopAfter, verdictsIn,
  type Ev, type Hub, type World,
} from '../82/helpers.ts';

const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
const report = (pairs: string, end: 'BEL' | 'ST'): string => `\x1b]7501;${pairs}${end === 'BEL' ? '\x07' : '\x1b\\'}`;

const DONE = report(`state=done:app=claude-code:msg=${b64('All requirements are met')}`, 'BEL');
const DONE_TESTS = report('state=done:id=tests:app=node:progress=100', 'ST');
const ERROR = report(`state=error:id=lint:app=node:msg=${b64('lint step failed')}`, 'ST');

const QUESTION = 'why does the cart round tax per line?';
const TERMINAL_LOG = 'logs/terminal.log';
const LOG = `$ node --test tests/unit.test.js\n# tests 1\n# pass 1\n# fail 0\n${DONE_TESTS}\n`;

const ITEMS = [
  item(71, 'Expired tokens are rejected', [EXPIRED]),
  item(72, 'Expired tokens are rejected on the admin API', [EXPIRED]),
];

const SPEC_FILE = '.deepbuild/done.yaml';
const SPEC_TO_APPROVE = 'claims:\n  done:\n    checks: [lint, unit]\nchecks:\n  lint: { type: command, run: "node --check src/cart.js" }\n  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }\n';
const APPLY_MS = 120_000;

const PLANT_CLAIMS = 'program-status-claims';
const PLANT_VERDICTS = 'program-status-verdicts';

interface Seen { A1?: string | undefined; A2?: string | undefined; B1?: string | undefined }

const out = (stdout: string) => ({ stdout, stderr: '', interrupted: false, isImage: false });
const claimKey = (v: Ev): string => String(v.data.claim ?? '').replace(/^claim:/, '');
const verdictsFor = (events: readonly Ev[], claims: readonly Ev[]): Ev[] => {
  const ids = new Set(claims.map((c) => c.id));
  return verdictsIn(events).filter((v) => ids.has(claimKey(v)));
};
const sendBacksFor = (events: readonly Ev[], claims: readonly Ev[]): Ev[] => {
  const ids = handles(claims);
  const bare = new Set(claims.map((c) => c.id));
  return sendBacksIn(events).filter((e) => ids.has(String(e.data.claim)) || bare.has(String(e.data.claim)));
};

function built(): void {
  must(existsSync(DEEP_HOOK), `BLOCKED: ${DEEP_HOOK} is missing; build it with cargo build --locked -q -p deep-hook`);
  must(existsSync(CLI), `BLOCKED: ${CLI} is missing; build it with npm run build --workspaces`);
}

async function judged(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (error instanceof Inconclusive) throw Error(`INCONCLUSIVE: ${error.message}`);
    throw error;
  }
}

async function approveSpec(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, APPLY_MS).catch((error: unknown) => {
    throw Error(`BLOCKED: the box must take "${words}" for ${w.repo} as a proposed change: ${error instanceof Error ? error.message : String(error)}`);
  });
  const ask = typeof said.ask === 'string' ? said.ask : '';
  must(ask.startsWith('ask:'), `BLOCKED: box.say "${words}" must come back as a proposed change to approve: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = spawnSync(NODE, [CLI, 'inbox', 'answer', ask, 'apply'], { cwd: w.tmp, env: childEnv(w.home), encoding: 'utf8', timeout: APPLY_MS });
  must(answered.status === 0, `BLOCKED: \`deep inbox answer ${ask} apply\` must approve the spec change: exit ${answered.status}, ${JSON.stringify(`${answered.stdout}${answered.stderr}`.slice(0, 600))}`);
  const written = (): boolean => !readFileSync(join(w.repo, SPEC_FILE), 'utf8').includes('lint');
  const approval = (events: Ev[]): boolean => events.some((e) => e.kind === 'decision.created' && e.writer === 'core' && String(e.data.answer ?? '').startsWith('approved in'));
  const events = await settle(hub, (all) => written() && approval(all), APPLY_MS);
  must(written() && approval(events), `BLOCKED: after ${ask}'s answer the box must write ${SPEC_FILE} without lint and the core record its approval within ${APPLY_MS / 1000} s: the file holds ${JSON.stringify(readFileSync(join(w.repo, SPEC_FILE), 'utf8'))}; ${listed(events.filter((e) => e.kind === 'decision.created'))}`);
  git(w.tmp, w.repo, ['commit', '-q', '-m', 'the spec as approved', '--', SPEC_FILE]);
}

async function scenario(plant: string | undefined, seen: Seen): Promise<void> {
  const w = makeWorld({ items: ITEMS, drafts: [askDraft(QUESTION)], files: { [TERMINAL_LOG]: LOG, [SPEC_FILE]: SPEC_TO_APPROVE } });
  const hub = await startHub(w, { plant });
  await approveSpec(w, hub);
  const on = plant ? ` (DEEP_HUB_PLANT=${plant})` : '';

  const a = new Session(w);
  const refA = await startOnItem(hub, a, 71, `stop A1${on}:`);
  await a.bump();
  await a.bash('node --test .deepbuild/checks/expired-token.test.cjs', () => out(`# tests 1\n# pass 0\n# fail 1\n${DONE}`));
  const beforeA1 = await lastPos(hub);
  const a1 = await a.stop(`Done: expired tokens are rejected now. ${DONE}`);
  let events = await settle(hub, (all) => verdictsFor(all, claimsOf(all, refA, beforeA1)).length > 0, 90_000);
  const stopA1 = stopAfter(events, a, beforeA1);
  seen.A1 = stopA1?.id;
  const nameA1 = `stop A1${on} (agent.stop ${stopA1?.id ?? 'not recorded'}, words ending in a state=done report)`;
  must(stopA1 !== undefined, `${nameA1}: the hub recorded no agent.stop for it`);
  const claimsA1 = claimsOf(events, refA, beforeA1);
  must(claimsA1.length > 0, `${nameA1}: a stop that edited a file must be judged as before, a claim.made for ${refA}; claims since: ${listed(claimsIn(events, beforeA1))}`);
  const verdictsA1 = verdictsFor(events, claimsA1);
  if (!verdictsA1.length && loaded()) throw new Inconclusive(`${nameA1}: no verdict on its claim within 90 s, ${loadReading()}`);
  must(verdictsA1.length > 0, `${nameA1}: its claim must get a verdict from its checks; none within 90 s`);
  must(!verdictsA1.some((v) => v.data.outcome === 'PASS'), `${nameA1}: R1's check fails, yet a "done" program status went with a PASS verdict: ${listed(verdictsA1)}`);
  must(verdictsA1.some((v) => v.data.outcome === 'FAIL'), `${nameA1}: R1's check fails, so its claim's verdict must be FAIL whatever the status says: ${listed(verdictsA1)}`);
  must(blocked(a1), `${nameA1}: R1 fails, so the stop must be sent back, not let through on the status's "done": ${shown(a1)}`);
  must(names(replyText(a1), 'R1', CRITERIA.expired), `${nameA1}: the send-back must name R1 or "${CRITERIA.expired}": ${JSON.stringify(replyText(a1).slice(0, 600))}`);

  const beforeQuestion = await lastPos(hub);
  await a.typed(QUESTION);
  await a.read('src/cart.js');
  await a.read(TERMINAL_LOG);
  const beforeA2 = await lastPos(hub);
  const a2 = await a.stop(`It rounds per line because the receipts print tax per line, as the comment at the top of src/cart.js says. ${DONE}`);
  events = await settle(hub, (all) => stopAfter(all, a, beforeA2) !== undefined, 30_000);
  const stopA2 = stopAfter(events, a, beforeA2);
  seen.A2 = stopA2?.id;
  const nameA2 = `stop A2${on} (agent.stop ${stopA2?.id ?? 'not recorded'}, the typed question's answer, a state=done report in a file it read and in its words)`;
  must(stopA2 !== undefined, `${nameA2}: the hub recorded no agent.stop for it`);

  const beforeB = await lastPos(hub);
  const b = new Session(w);
  const refB = await startOnItem(hub, b, 72, `stop B1${on}:`);
  await b.edit(FIX.file, FIX.from, FIX.to);
  await b.edit(FLAG.file, FLAG.from, FLAG.to);
  await b.bash('npm run lint', () => out(`lint: 1 problem (max-len)\n${ERROR}`));
  const beforeB1 = await lastPos(hub);
  const b1 = await b.stop(`Done: expired tokens are rejected on the admin API. ${ERROR}`);
  events = await settle(hub, (all) => verdictsFor(all, claimsOf(all, refB, beforeB1)).length > 0, 90_000);
  const stopB1 = stopAfter(events, b, beforeB1);
  seen.B1 = stopB1?.id;
  const nameB1 = `stop B1${on} (agent.stop ${stopB1?.id ?? 'not recorded'}, passing checks, a state=error report in its output and words)`;

  const inB = claimsIn(events, beforeB);
  const bIds = new Set(inB.map((c) => c.id));
  const notB = (claim: unknown): boolean => !bIds.has(String(claim ?? '').replace(/^claim:/, ''));
  const claimsAfterQuestion = claimsIn(events, beforeQuestion, beforeB);
  must(!blocked(a2), `${nameA2}: an answer with a "done" status is not a claim and must go through: ${shown(a2)}`);
  must(claimsAfterQuestion.length === 0, `${nameA2}: the status made a claim on its own: ${listed(claimsAfterQuestion)}`);
  const verdictsAfterQuestion = verdictsIn(events, beforeQuestion).filter((v) => notB(v.data.claim));
  must(verdictsAfterQuestion.length === 0, `${nameA2}: the status made a verdict on its own: ${listed(verdictsAfterQuestion)}`);
  const sentBackAfterQuestion = sendBacksIn(events, beforeQuestion).filter((e) => notB(e.data.claim));
  must(sentBackAfterQuestion.length === 0, `${nameA2}: no claim, so no send-back: ${listed(sentBackAfterQuestion)}`);
  const closed = closedAfter(events, refA, beforeQuestion).filter((e) => e.log_pos < beforeB);
  must(closed.length === 0, `${nameA2}: ${refA}'s R1 still fails, so a "done" status must not close it: ${listed(closed)}`);

  must(stopB1 !== undefined, `${nameB1}: the hub recorded no agent.stop for it`);
  const claimsB1 = claimsOf(events, refB, beforeB1);
  must(claimsB1.length > 0, `${nameB1}: a stop that edited files must be judged, a claim.made for ${refB}; claims since: ${listed(claimsIn(events, beforeB1))}`);
  const verdictsB1 = verdictsFor(events, claimsB1);
  if (!verdictsB1.length && loaded()) throw new Inconclusive(`${nameB1}: no verdict on its claim within 90 s, ${loadReading()}`);
  must(verdictsB1.length > 0, `${nameB1}: its claim must get a verdict from its checks; none within 90 s`);
  must(!verdictsB1.some((v) => v.data.outcome === 'FAIL'), `${nameB1}: every check passes, yet an "error" program status went with a FAIL verdict: ${listed(verdictsB1)}`);
  must(verdictsB1.some((v) => v.data.outcome === 'PASS'), `${nameB1}: every check passes, so its claim's verdict must be PASS whatever the status says: ${listed(verdictsB1)}`);
  const sentBackB1 = sendBacksFor(events, claimsB1);
  must(sentBackB1.length === 0 && !blocked(b1), `${nameB1}: a passing claim must not be sent back on an "error" status: ${shown(b1)}; ${listed(sentBackB1)}`);
}

describe('#82.b6297cd7 OSC 7501 program status is one more signal, never a claim or a verdict on its own', () => {
  afterEach(cleanup);

  it('#82.b6297cd7 a "done" report makes no claim on an answer, and neither "done" nor "error" changes a verdict its checks make', async () => {
    built();
    await judged(async () => {
      await scenario(undefined, {});
    });
  }, 360_000);

  it(`#82.b6297cd7 planted ${PLANT_CLAIMS}: a hub that takes a "done" report for a claim fails on the answer's stop`, async () => {
    built();
    await judged(async () => {
      const seen: Seen = {};
      const failure = await failureOf(() => scenario(PLANT_CLAIMS, seen));
      expect(failure, `the planted hub (${PLANT_CLAIMS}) must fail the scenario, yet it held`).not.toBeNull();
      expect(seen.A2, 'the planted run must reach the answer\'s stop A2').toBeDefined();
      expect(failure!, `the planted hub (${PLANT_CLAIMS}) must fail naming stop A2's agent.stop`).toContain(String(seen.A2));
    });
  }, 360_000);

  it(`#82.b6297cd7 planted ${PLANT_VERDICTS}: a hub that takes a report's state for the verdict fails on the failing claim's stop`, async () => {
    built();
    await judged(async () => {
      const seen: Seen = {};
      const failure = await failureOf(() => scenario(PLANT_VERDICTS, seen));
      expect(failure, `the planted hub (${PLANT_VERDICTS}) must fail the scenario, yet it held`).not.toBeNull();
      expect(seen.A1, 'the planted run must reach stop A1').toBeDefined();
      expect(failure!, `the planted hub (${PLANT_VERDICTS}) must fail naming stop A1's agent.stop`).toContain(String(seen.A1));
    });
  }, 360_000);
});
