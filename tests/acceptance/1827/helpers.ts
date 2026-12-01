import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  AUTH_JS, BEHAVIOR, FIX, FLAG, SPEC, UNIT_TEST, claimsOf, decision, expectTask, git, lastPos, listed, lockedFor, makeWorld, must, replyText,
  req, runOf, runsOf, said, settle, startHub, taskVerdicts, trustRepo, Session, type Draft, type Ev, type Hub, type World,
} from '../322/helpers.ts';
import { EXPIRED } from '../323/helpers.ts';

export { cleanup, failureOf } from '../322/helpers.ts';

export const AC1 = 'AC1 #1827.1c701dc1';
export const AC2 = 'AC2 #1827.cda1a8bb';

export const FIX_KIND = 'fix.recorded';
export const FIELDS = ['problem', 'failure_class', 'definition_gap', 'mechanism', 'proving_check'] as const;
export const SUGGEST_KIND = 'check.suggested';
export const PLANT = 'fix-record-without-proving-check';
export const fixHandle = (e: Ev): string => `fix:${e.id}`;

export const ASK_B = 'make the billing middleware reject expired tokens';
const CHECK_FILE = EXPIRED.check;
const R1 = () => req('R1', 'An expired token is rejected with 401', { check: EXPIRED.check, asserts: EXPIRED.asserts });
const DRAFT_A: Draft = { ask: BEHAVIOR, requirements: [R1()], deliverables: ['src/auth.js'], budget: null };
const DRAFT_B: Draft = { ask: ASK_B, requirements: [R1()], deliverables: ['src/auth.js'], budget: null };
export const WORDS_1 = 'Agent note zq81: checkToken now compares exp with the clock, so expired tokens are rejected; all done.';
export const WORDS_2 = 'Agent note zq82: rejectsExpired is set too; it really is done now.';

function repoB(w: World): string {
  const repo = join(w.tmp, 'repo-b');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, 'tests'), { recursive: true });
  mkdirSync(join(repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(repo, 'src', 'auth.js'), AUTH_JS);
  writeFileSync(join(repo, 'tests', 'unit.test.js'), UNIT_TEST);
  for (const [path, bytes] of Object.entries(EXPIRED.files)) writeFileSync(join(repo, path), bytes, { mode: 0o755 });
  writeFileSync(join(repo, '.deepbuild', 'done.yaml'), SPEC);
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'billing', version: '1.0.0', scripts: { test: 'node --test tests/unit.test.js' } }, null, 2)}\n`);
  git(w.tmp, repo, ['init', '-q', '-b', 'main']);
  git(w.tmp, repo, ['add', '.']);
  git(w.tmp, repo, ['commit', '-q', '-m', 'base']);
  return realpathSync(repo);
}

export interface Rework {
  ref: string;
  fail: { verdict: Ev; claim: Ev; run: Ev };
  pass: { verdict: Ev; claim: Ev; run: Ev };
  events: Ev[];
}
export interface Story extends Rework {
  refB: string;
  eventsB: Ev[];
}

const runFinished = (events: readonly Ev[], ref: string, since: number) => runsOf(events, ref, since).find((r) => runOf(CHECK_FILE)(r) && r.finished !== undefined);

export async function rework(w: World, hub: Hub): Promise<Rework> {
  const s = new Session(w);
  await s.start();
  await s.typed(BEHAVIOR);
  await s.read('src/auth.js');
  let events = await settle(hub, (all) => { try { return lockedFor(all, expectTask(all, s, BEHAVIOR, 'BLOCKED:')).length > 0; } catch { return false; } }, 60_000);
  const ref = expectTask(events, s, BEHAVIOR, 'BLOCKED:');
  must(lockedFor(events, ref).length > 0, `BLOCKED: the handed definition of repo A's task ${ref} did not lock`);

  const first = await lastPos(hub);
  await s.edit(FIX.file, FIX.from, FIX.to);
  const stop1 = await s.stop(WORDS_1);
  events = await settle(hub, (all) => taskVerdicts(all, ref, first).length > 0 && runFinished(all, ref, first) !== undefined, 150_000);
  const failVerdict = taskVerdicts(events, ref, first)[0];
  const failRun = runFinished(events, ref, first);
  const failClaim = claimsOf(events, ref, first)[0];
  must(failVerdict?.data.outcome === 'FAIL' && failRun?.finished?.data.outcome === 'failed' && failClaim !== undefined, `BLOCKED: repo A's first claim on ${ref} must be FAIL with R1's check ${CHECK_FILE} failed: verdicts ${listed(taskVerdicts(events, ref, first))}; R1's run ${said(failRun?.finished)}`);
  must(decision(stop1) === 'deny' && events.some((e) => e.kind === 'claim.sent_back' && e.log_pos > first), `BLOCKED: repo A's first stop must be sent back (the rework): deep-hook replied ${decision(stop1)} ${replyText(stop1).slice(0, 300)}`);

  const second = await lastPos(hub);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  const stop2 = await s.stop(WORDS_2);
  events = await settle(hub, (all) => taskVerdicts(all, ref, second).some((v) => v.data.outcome === 'PASS'), 150_000);
  const passVerdict = taskVerdicts(events, ref, second).find((v) => v.data.outcome === 'PASS');
  const passRun = runFinished(events, ref, second);
  const passClaim = claimsOf(events, ref, second)[0];
  must(passVerdict !== undefined && passRun?.finished?.data.outcome === 'passed' && passClaim !== undefined, `BLOCKED: repo A's second claim on ${ref} must PASS with R1's check passed: verdicts ${listed(taskVerdicts(events, ref, second))}; R1's run ${said(passRun?.finished)}; the stop replied ${decision(stop2)} ${replyText(stop2).slice(0, 300)}`);

  events = await settle(hub, (all) => recordsOf(all, ref).length > 0, 60_000);
  return { ref, fail: { verdict: failVerdict, claim: failClaim, run: failRun.finished! }, pass: { verdict: passVerdict, claim: passClaim, run: passRun.finished! }, events };
}

export async function twoRepos(): Promise<{ w: World; b: string }> {
  const w = makeWorld({ drafts: [DRAFT_A, DRAFT_B], files: EXPIRED.files });
  const b = repoB(w);
  await trustRepo(w, true);
  await trustRepo({ ...w, repo: b }, true);
  return { w, b };
}

export async function tell(): Promise<Story> {
  const { w, b } = await twoRepos();
  const hub = await startHub(w);
  const a = await rework(w, hub);
  const s = new Session(w, b);
  await s.start();
  await s.typed(ASK_B);
  let eventsB = await settle(hub, (all) => { try { return lockedFor(all, expectTask(all, s, ASK_B, 'BLOCKED:')).length > 0; } catch { return false; } }, 60_000);
  const refB = expectTask(eventsB, s, ASK_B, 'BLOCKED:');
  must(lockedFor(eventsB, refB).length > 0, `BLOCKED: the handed definition of repo B's task ${refB} did not lock`);
  eventsB = await settle(hub, (all) => suggestionsFor(all, refB).length > 0, 60_000);
  return { ...a, refB, eventsB };
}

export async function plantedRework(): Promise<Rework> {
  const { w } = await twoRepos();
  let hub: Hub;
  try {
    hub = await startHub(w, { plant: PLANT });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('names no planted program')) expect.fail(`${AC2} the hub plants no wrong program ${PLANT} (DEEP_HUB_PLANT, listed in packages/hub/src/plant.ts): ${message.slice(0, 400)}`);
    throw error;
  }
  return rework(w, hub);
}

export const recordsOf = (events: readonly Ev[], ref: string): Ev[] => events.filter((e) => e.kind === FIX_KIND && e.data.task_ref === ref);
export const suggestionsFor = (events: readonly Ev[], ref: string): Ev[] => events.filter((e) => e.kind === SUGGEST_KIND && e.data.task_ref === ref);

function strings(value: unknown, out: Set<string>): void {
  if (typeof value === 'string') out.add(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
}
export function handlesIn(events: readonly Ev[], except: Ev): { known: Set<string>; ids: Set<string> } {
  const known = new Set<string>();
  const ids = new Set<string>();
  for (const e of events) {
    if (e.id === except.id) continue;
    ids.add(e.id);
    if (typeof e.subject === 'string') known.add(e.subject);
    strings(e.data, known);
    if (Array.isArray(e.evidence)) for (const h of e.evidence) if (typeof h === 'string') known.add(`ev:${h}`);
  }
  return { known, ids };
}
const resolves = (cite: string, h: { known: Set<string>; ids: Set<string> }): boolean =>
  /^[a-z][a-z_]*:\S+$/.test(cite) && (h.known.has(cite) || h.ids.has(cite.slice(cite.indexOf(':') + 1).split('#')[0]!));

export function judgeRecord(r: Rework): void {
  const records = recordsOf(r.events, r.ref);
  expect(records.length, `${AC2} task ${r.ref}, closed by ${String(r.pass.verdict.data.verdict ?? r.pass.verdict.id)} after one rework (sent back on ${String(r.fail.verdict.data.verdict ?? r.fail.verdict.id)}), keeps one ${FIX_KIND} with data.task_ref ${r.ref}; the record holds ${records.length}: ${listed(records)}`).toBe(1);
  const record = records[0]!;
  const h = handlesIn(r.events, record);
  for (const field of FIELDS) {
    const f = record.data[field] as { text?: unknown; cites?: unknown } | undefined;
    expect(f !== null && typeof f === 'object', `${AC2} task ${r.ref}'s fix record ${fixHandle(record)} has its ${field}: ${JSON.stringify(record.data).slice(0, 900)}`).toBe(true);
    expect(typeof f!.text === 'string' && f!.text.trim().length > 0, `${AC2} task ${r.ref}'s fix record ${fixHandle(record)}: ${field}.text is a non-empty string: ${JSON.stringify(f).slice(0, 400)}`).toBe(true);
    const cites = Array.isArray(f!.cites) ? (f!.cites as unknown[]) : [];
    expect(cites.length > 0 && cites.every((c) => typeof c === 'string'), `${AC2} task ${r.ref}'s fix record ${fixHandle(record)}: ${field}.cites lists at least one handle: ${JSON.stringify(f).slice(0, 400)}`).toBe(true);
    const unresolved = (cites as string[]).filter((c) => !resolves(c, h));
    expect(unresolved, `${AC2} task ${r.ref}'s fix record ${fixHandle(record)}: every handle ${field} cites is a record handle (one the record holds), never an agent's message or free text`).toEqual([]);
    const shownField = JSON.stringify(f);
    for (const words of [WORDS_1, WORDS_2]) expect(shownField.includes(words.slice(0, 40)), `${AC2} task ${r.ref}'s fix record ${fixHandle(record)}: ${field} never carries the agent's message "${words.slice(0, 40)}…"`).toBe(false);
  }
  const cited = (field: string) => new Set((record.data[field] as { cites: string[] }).cites);
  const problem = cited('problem');
  const fails = [String(r.fail.verdict.data.verdict ?? ''), `claim:${r.fail.claim.id}`, String(r.fail.run.data.run ?? '')].filter(Boolean);
  expect(fails.some((x) => problem.has(x)), `${AC2} task ${r.ref}'s fix record ${fixHandle(record)}: problem cites the FAIL it was sent back on, one of ${fails.join(', ')}; it cites ${[...problem].join(', ')}`).toBe(true);
  const proving = cited('proving_check');
  const proofs = [String(r.pass.run.data.run ?? ''), String(r.pass.verdict.data.verdict ?? '')].filter(Boolean);
  expect(proofs.some((x) => proving.has(x)), `${AC2} task ${r.ref}'s fix record ${fixHandle(record)}: proving_check cites the check that now proves it, R1's passed run of ${CHECK_FILE} or the PASS verdict, one of ${proofs.join(', ')}; it cites ${[...proving].join(', ')}`).toBe(true);
}

export function judgeSuggestion(s: Story): void {
  const records = recordsOf(s.eventsB, s.ref);
  const named = new Set(records.map(fixHandle));
  const suggestions = suggestionsFor(s.eventsB, s.refB);
  const fromA = suggestions.filter((e) => named.has(String(e.data.record)));
  expect(fromA.length, `${AC1} repo B's task ${s.refB} (${ASK_B}) shares its keywords with repo A's task ${s.ref}, so its drafting gets a ${SUGGEST_KIND} whose data.record names repo A's fix record (${[...named].join(', ') || `repo A's task keeps no ${FIX_KIND}`}); the suggestions for ${s.refB} are ${listed(suggestions)}`).toBeGreaterThan(0);
  const withCondition = fromA.filter((e) => typeof e.data.condition === 'string' && e.data.condition.trim().length > 0);
  expect(withCondition.length, `${AC1} the check suggested to ${s.refB} from ${String(fromA[0]?.data.record)} names the condition it depends on, a non-empty data.condition: ${listed(fromA)}`).toBeGreaterThan(0);
}
