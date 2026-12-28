import { afterEach, describe, it } from 'vitest';
import {
  ASK, AUDIT, CLEAN, DOC1, SCENE_FILE, Session, TEST_MS, cleanup, drawAndStop, judged, judgedBy, must, openTask, outcomeOf, prerequisites, runsOfCheck, sayRuns,
  sayVerdicts,
} from '../1723/helpers.ts';
import { makeWorld, req, startHub, trustRepo, type Requirement } from '../322/helpers.ts';
import { helperBuilt } from '../../../packages/evidence/src/index.ts';

afterEach(cleanup, 60_000);

const DONE = '#5368.8f06c33b';
const AUDIT_FILE = '.deepbuild/checks/scene-audit.json';
const AUDIT_BYTES = `${JSON.stringify({ kind: AUDIT.kind, doc: AUDIT.doc, input: AUDIT.input })}\n`;
const NOTHING_PROVES = 'nothing proves the fix';

const auditedRequirement = (): Requirement => req('R1', 'The release scene holds nothing floating but its floor', { check: AUDIT_FILE });
const withOnBaseLeftOut = (r: Requirement): Requirement => Object.fromEntries(Object.entries(r).filter(([key]) => key !== 'on_base')) as unknown as Requirement;

async function judgeClaimDefinedBy(requirement: Requirement, who: string) {
  prerequisites(who);
  must(helperBuilt(), `BLOCKED: ${who} needs target/{release,debug}/deep-evidence, which scrubs a hook's text before the hub keeps it (without it the prompt reads as withheld and opens no task): cargo build --locked -p deep-evidence`);
  const w = makeWorld({ drafts: [{ ask: ASK, requirements: [requirement], deliverables: [SCENE_FILE], budget: null }], spec: null, files: { [AUDIT_FILE]: AUDIT_BYTES } });
  await trustRepo(w, true);
  const hub = await startHub(w);
  const s = new Session(w);
  const ref = await openTask(hub, s, who);
  const c = await drawAndStop(hub, s, ref, DOC1, CLEAN, who);
  const events = await judged(hub, c.claim, AUDIT_FILE);
  const runs = runsOfCheck(events, c.claim, AUDIT_FILE);
  must(runs.length > 0 && runs.every((r) => r.finished?.data.outcome === 'passed'),
    `BLOCKED: ${who} ${c.claim}: R1's document check ${AUDIT_FILE} (${AUDIT.kind} on doc ${DOC1}, revision ${String(c.shown.rev)}, the crate resting on the floor) must run on the work and pass there; the claim's runs: ${sayRuns(events, c.claim)}; its verdicts: ${sayVerdicts(judgedBy(events, c.claim))}`);
  const verdicts = judgedBy(events, c.claim);
  must(verdicts.length > 0, `${who} ${c.claim} must be judged once ${AUDIT_FILE} passed on the work: no verdict was recorded; its runs: ${sayRuns(events, c.claim)}`);
  return { claim: c.claim, runs: sayRuns(events, c.claim), verdicts, last: verdicts.at(-1)! };
}

describe(`${DONE} a requirement only a document check covers takes on_base passes when its definition leaves it out`, () => {
  it(`${DONE} a definition whose one requirement only the ${AUDIT.kind} document check covers, on_base left out, reaches PASS once that check passes on the work`, async () => {
    const { claim, runs, verdicts, last } = await judgeClaimDefinedBy(withOnBaseLeftOut(auditedRequirement()), DONE);
    must(outcomeOf(last) === 'PASS',
      `${DONE} ${claim}: R1 leaves on_base out and only the document check ${AUDIT_FILE} covers it, so it takes on_base: passes and its runs on the claim's revision judge it alone; every run passed (${runs}), so the claim is PASS: ${sayVerdicts(verdicts)}`);
  }, TEST_MS);

  it(`${DONE} the planted twin, the same definition saying on_base: fails for that requirement, reads INVALID naming that ${NOTHING_PROVES}, as today`, async () => {
    const { claim, runs, verdicts, last } = await judgeClaimDefinedBy(auditedRequirement(), DONE);
    must(outcomeOf(last) === 'INVALID' && JSON.stringify(last.data).includes(NOTHING_PROVES),
      `${DONE} ${claim}: R1 says on_base: fails, which asks for a run of ${AUDIT_FILE} on the merge base that a document check never gets, so even with every run on the work passing (${runs}) the claim stays INVALID, naming that ${NOTHING_PROVES}: ${sayVerdicts(verdicts)}`);
  }, TEST_MS);
});
