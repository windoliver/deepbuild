import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import {
  BEHAVIOR, CLI, FIX, FLAG, REPO, Session, allEvents, answer, claimsOf, control, decision, git, itemTask, lastPos, listed, loadReading, lockedFor, makeWorld, replyText, req, runsOf, settle,
  shown, startHub, stopHub, trustRepo, verdictsOf, type Answer, type Draft, type Ev, type Hub, type Line, type Ran, type Requirement, type World,
} from '../322/helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const WORDS = 'stop checking lint in repo';
const CHECKS = { lint: 'tests/lint.test.js', unit: 'tests/unit.test.js', legacy: 'tests/legacy.test.js' } as const;
const specOf = (names: readonly (keyof typeof CHECKS)[]): string =>
  ['claims:', '  done:', `    checks: [${names.join(', ')}]`, 'checks:', ...names.map((name) => `  ${name}: { type: command, run: "node --test ${CHECKS[name]}", min_tests: 1 }`), ''].join('\n');

export const R1_CHECK = '.deepbuild/checks/expired-status.sh';
const R1_TEST = '.deepbuild/checks/expired-status.test.js';
export const R1_TEXT = 'An expired token is rejected with 401';
export const R1_CASE = 'an expired token gets 200, not 401';
export const UNIT_TEST = 'checkToken takes a token that expires in 2100';
export const UNIT_CASE = 'a token that expires in 2100 is refused';

const LOADS = (auth: string): string => `const test = require('node:test');\nconst assert = require('node:assert');\nconst auth = require('${auth}');\n`;
const FILES: Record<string, string> = {
  [CHECKS.lint]: `${LOADS('../src/auth.js')}test('each exported name is in camel case', () => {\n  assert.deepStrictEqual(Object.keys(auth).filter((name) => !/^[a-z][A-Za-z0-9]*$/.test(name)), []);\n});\n`,
  [CHECKS.unit]: `${LOADS('../src/auth.js')}test('${UNIT_TEST}', () => {\n  assert.strictEqual(auth.checkToken({ exp: 4102444800 }), true, '${UNIT_CASE}');\n});\n`,
  [CHECKS.legacy]: `${LOADS('../src/auth.js')}test('issueToken is exported', () => {\n  assert.strictEqual(typeof auth.issueToken, 'function', 'issueToken was never written');\n});\n`,
  [R1_CHECK]: `#!/bin/sh\nnode --test ${R1_TEST}\n`,
  [R1_TEST]: `${LOADS('../../src/auth.js')}test('the status of an expired token', () => {\n  assert.strictEqual(auth.rejectsExpired ? 401 : 200, 401, '${R1_CASE}');\n});\n`,
};

export interface Edit { file: string; from: string; to: string }
export const BREAK: Edit = { file: FIX.file, from: FIX.from, to: 'token.exp < 0' };
export const MEND: Edit = { file: FIX.file, from: BREAK.to, to: FIX.to };
export { FIX, FLAG };

export const R1 = (o: Partial<Requirement> = {}): Requirement => req('R1', R1_TEXT, { check: R1_CHECK, asserts: [`${R1_TEST}:5`], ...o });
export const HANDED: Draft = { ask: BEHAVIOR, requirements: [R1()], deliverables: [FIX.file], budget: null };
export const ASKS_FIRST: Draft = { ...HANDED, requirements: [{ ...R1(), surface: { kind: 'queue' } } as Requirement] };

const SETUP_MS = 180_000;
const JUDGED_MS = 300_000;

export const inconclusive = (why: string): Error => Error(`INCONCLUSIVE: ${why}; ${loadReading()}`);
export const unsettled = (why: string): Error => (loadavg()[0]! > availableParallelism() ? inconclusive(why) : Error(`BLOCKED: ${why}; ${loadReading()}`));
const stderrOf = (hub: Hub): string => `hub stderr ${JSON.stringify(hub.stderr().slice(-800))}`;

export async function messageOf(scene: () => Promise<void>): Promise<string> {
  try {
    await scene();
    return 'the scenario held';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export interface Shop { w: World; hub: Hub }
export interface ShopOptions { drafts?: Draft[]; answers?: Answer[]; legacy?: boolean; reservePct?: number; plant?: string }

const listedChecks = (text: string): string[] => (/^ {4}checks:\s*\[([^\]\n]*)\]/m.exec(text)?.[1] ?? '').split(',').map((name) => name.trim()).filter(Boolean);

async function approveSpec({ w, hub }: Shop, names: readonly string[]): Promise<void> {
  const onDisk = (): string[] => listedChecks(readFileSync(join(w.repo, SPEC_FILE), 'utf8'));
  let said: Line;
  try {
    said = await control(hub, 'box.say', { words: WORDS, repo: w.repo }, SETUP_MS);
  } catch (error) {
    throw unsettled(`the box must take "${WORDS}" as a proposed change: ${error instanceof Error ? error.message : String(error)}`);
  }
  const card = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === said.ask);
  if (!card) throw Error(`BLOCKED: "${WORDS}" must come back as an ask the record holds: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw unsettled(`your answer "apply" must approve the change: ${shown(answered)}`);
  const applied = (events: readonly Ev[]): boolean => onDisk().join() === names.join() && events.some((e) => e.kind === 'decision.created' && String(e.data.answer).startsWith('approved in '));
  if (!applied(await settle(hub, applied, SETUP_MS))) throw unsettled(`the approved spec must be recorded and written with the checks ${names.join(', ')}: the file lists ${onDisk().join(', ')}; ${stderrOf(hub)}`);
  git(w.tmp, w.repo, ['commit', '-q', '-a', '-m', 'the spec you approved']);
}

export async function openShop(o: ShopOptions = {}): Promise<Shop> {
  for (const binary of ['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list']) {
    if (!existsSync(join(REPO, 'target/debug', binary))) throw Error(`BLOCKED: target/debug/${binary} isn't built`);
  }
  if (!existsSync(CLI)) throw Error("BLOCKED: packages/cli/dist/main.js isn't built");
  const kept = o.legacy ? ['unit', 'legacy'] as const : ['unit'] as const;
  const w = makeWorld({
    spec: specOf(['lint', ...kept]), files: FILES, drafts: o.drafts ?? [HANDED],
    ...(o.answers ? { answers: o.answers } : {}), ...(o.reservePct === undefined ? {} : { reservePct: o.reservePct }),
  });
  await trustRepo(w);
  const shop = { w, hub: await startHub(w, { plant: o.plant }) };
  await approveSpec(shop, kept);
  return shop;
}

export async function inShop<T>(o: ShopOptions, scene: (shop: Shop) => Promise<T>): Promise<T> {
  const shop = await openShop(o);
  try {
    return await scene(shop);
  } finally {
    await stopHub(shop.hub);
  }
}

export interface Work { s: Session; task: string }
export async function startWork({ w, hub }: Shop, prompt = BEHAVIOR): Promise<Work> {
  const s = new Session(w);
  await s.start();
  await s.typed(prompt);
  await s.read(FIX.file);
  const events = await settle(hub, (all) => itemTask(all, s) !== undefined, SETUP_MS);
  const task = itemTask(events, s);
  if (!task) throw unsettled(`the prompt "${prompt}" must open one task: the record holds ${events.map((e) => e.kind).join(', ')}; ${stderrOf(hub)}`);
  return { s, task };
}
export async function lockOf({ hub }: Shop, task: string): Promise<Ev | undefined> {
  return lockedFor(await settle(hub, (all) => lockedFor(all, task).length > 0, SETUP_MS), task)[0];
}
export async function startLocked(shop: Shop, prompt = BEHAVIOR): Promise<Work> {
  const work = await startWork(shop, prompt);
  if (!await lockOf(shop, work.task)) throw unsettled(`${work.task}'s handed definition must lock; ${stderrOf(shop.hub)}`);
  return work;
}

const callsEnded = (events: readonly Ev[], s: Session): number => events.filter((e) => e.kind === 'tool.after' && e.session === s.id).length;
export async function change({ w, hub }: Shop, s: Session, ...edits: readonly Edit[]): Promise<void> {
  for (const { file, from, to } of edits) {
    await s.edit(file, from, to);
    const now = readFileSync(join(w.repo, file), 'utf8');
    if (!now.includes(to)) throw Error(`BLOCKED: the edit of ${file} to "${to}" didn't land: ${JSON.stringify(now)}`);
  }
  const made = s.hooks.filter((h) => h.event === 'PostToolUse').length;
  const seen = callsEnded(await settle(hub, (all) => callsEnded(all, s) >= made, SETUP_MS), s);
  if (seen < made) throw unsettled(`the record must hold the session's ${made} tool calls before it stops: it holds ${seen}`);
}

async function missedTheHub({ w, hub }: Shop, s: Session, event: string, ran: Ran, since: number): Promise<boolean> {
  const folder = join(w.root, 'spool');
  const lines = existsSync(folder) ? readdirSync(folder).flatMap((file) => readFileSync(join(folder, file), 'utf8').split('\n')) : [];
  if (lines.some((line) => line.includes(s.id) && line.includes(`"${event}"`))) return true;
  if (/deep-hook: (?:spooled|could not spool)/.test(ran.stderr)) return true;
  return (await allEvents(hub)).some((e) => e.log_pos > since && e.kind === 'session.reading' && e.session === s.id && new RegExp(`let ${event} \\S+ through as late`).test(String(e.data.reading)));
}

export interface Stopped { ran: Ran; said: string; since: number }
export async function stop(shop: Shop, s: Session, words = 'Done.'): Promise<Stopped> {
  const since = await lastPos(shop.hub);
  const ran = await s.stop(words);
  const said = replyText(ran);
  if (said === '' && await missedTheHub(shop, s, 'Stop', ran, since)) throw inconclusive(`deep-hook couldn't hand the stop to the hub in time, so it wasn't held: ${shown(ran)}`);
  return { ran, said, since };
}
export async function stopForChecks(shop: Shop, s: Session, words?: string): Promise<Stopped> {
  const stopped = await stop(shop, s, words);
  if (decision(stopped.ran) === 'allow' && /\bchecks? (?:running|queued)\b/.test(stopped.said)) throw inconclusive(`the hold ended with checks still to run, so the reply can't show their result: ${shown(stopped.ran)}`);
  return stopped;
}
export async function bash(shop: Shop, s: Session, command: string): Promise<{ allowed: boolean; said: string; before: Ran }> {
  const since = await lastPos(shop.hub);
  const { allowed, before } = await s.bash(command);
  if (allowed && await missedTheHub(shop, s, 'PreToolUse', before, since)) throw inconclusive(`deep-hook couldn't hand the call to the hub in time, so nothing judged it: ${shown(before)}`);
  return { allowed, said: replyText(before), before };
}

export interface ClaimRead { claims: string[]; verdicts: Ev[]; last: Ev | undefined; outcome: string | undefined; reasons: string; runs: { check: string; outcome: string | undefined; ended: number | undefined }[]; text: string }
export function readClaim(events: readonly Ev[], task: string, since: number): ClaimRead {
  const claims = claimsOf(events, task, since).map((e) => `claim:${e.id}`);
  const claim = claims[0];
  const verdicts = claim ? verdictsOf(events, claim) : [];
  const last = verdicts.at(-1);
  const runs = runsOf(events, task, since).filter((r) => r.started.data.claim === claim).map(({ started, finished }) => ({ check: String(started.data.check), outcome: finished ? String(finished.data.outcome) : undefined, ended: finished?.ts }));
  const text = `${claim ?? 'no claim'}: verdicts ${listed(verdicts)}; runs ${runs.map((r) => `${r.check} ${r.outcome ?? 'unfinished'}`).join(', ') || 'none'}`;
  return { claims, verdicts, last, outcome: last && String(last.data.outcome), reasons: ((last?.data.reasons ?? []) as string[]).join('\n'), runs, text };
}
export const ended = (c: ClaimRead, check: string): boolean => c.runs.some((r) => r.check === check && r.outcome !== undefined);
export const requirement = (c: ClaimRead, id: string): Line | undefined => ((c.last?.data.requirements ?? []) as Line[]).find((r) => String(r.req).endsWith(`#${id}`));
export async function claimOnce({ hub }: Shop, task: string, since: number, done: (c: ClaimRead) => boolean): Promise<ClaimRead> {
  return readClaim(await settle(hub, (all) => done(readClaim(all, task, since)), JUDGED_MS), task, since);
}
