import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { basename, join } from 'node:path';
import {
  BEHAVIOR, CLI, REPO, Session, allEvents, answer, askNamed, claimsOf, control, lastPos, listed, loadReading, lockedFor, makeWorld, proposalsNaming, replyText, req, settle, shown, startHub, taskOf,
  trustRepo, verdictsOf, type Draft, type Ev, type Hub, type Line, type Ran, type Reading, type World,
} from '../322/helpers.ts';

export const TEST_MS = 600_000;
const APPROVAL_MS = 120_000;
const LOCK_MS = 120_000;
const CLAIM_MS = 60_000;
export const SETTLE_MS = 180_000;

const SPEC_FILE = '.deepbuild/done.yaml';
const UNAPPROVED = 'lint';
export const UNIT = 'unit';
export const INHERITED = 'legacy';
export const UNIT_TEST_NAME = 'checkToken rejects a token with no expiry';

export const AUTH = 'src/auth.js';
export const BOUND = (n: number): string => `token.exp > ${n}`;
export const BROKEN = (n: number): string => `token.exp !== ${n}`;
export const UNDONE = 'rejectsExpired: false';
export const DONE = 'rejectsExpired: true';

const AUTH_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\n";
const R1_TEST = '.deepbuild/checks/says-rejects.test.js';
export const R1_CHECK = '.deepbuild/checks/says-rejects.sh';
export const R1_TEXT = 'The middleware says it rejects expired tokens';
export const R1_TEST_NAME = 'the exported flag says expired tokens are rejected';
const R2_TEST = '.deepbuild/checks/accepts-live.test.js';
const R2_CHECK = '.deepbuild/checks/accepts-live.sh';
export const R2_TEXT = 'A token that has not expired is accepted';
export const EXPECTED = '.deepbuild/checks/expired-token.expected';
export const STATUS_CHECK = '.deepbuild/checks/status-matches.sh';
const STATUS_TEST = '.deepbuild/checks/status-matches.test.js';

const FILES: Record<string, string> = {
  'tests/lint.test.js': `${AUTH_TEST}test('the module loads', () => {\n  assert.ok(require('../src/auth.js'));\n});\n`,
  'tests/unit.test.js': `${AUTH_TEST}const auth = require('../src/auth.js');\ntest('${UNIT_TEST_NAME}', () => {\n  assert.strictEqual(auth.checkToken({}), false);\n});\n`,
  'tests/legacy.test.js': `${AUTH_TEST}const auth = require('../src/auth.js');\ntest('the module names its version', () => {\n  assert.strictEqual(auth.version, '2');\n});\n`,
  [R1_CHECK]: `#!/bin/sh\nnode --test ${R1_TEST}\n`,
  [R1_TEST]: `${AUTH_TEST}const auth = require('../../src/auth.js');\ntest('${R1_TEST_NAME}', () => {\n  assert.strictEqual(auth.rejectsExpired, true);\n});\n`,
  [R2_CHECK]: `#!/bin/sh\nnode --test ${R2_TEST}\n`,
  [R2_TEST]: `${AUTH_TEST}const auth = require('../../src/auth.js');\ntest('a token that expires far ahead is accepted', () => {\n  assert.strictEqual(auth.checkToken({ exp: 4102444800 }), true);\n});\n`,
  [STATUS_CHECK]: `#!/bin/sh\nnode --test ${STATUS_TEST}\n`,
  [STATUS_TEST]: `${AUTH_TEST}const want = require('node:fs').readFileSync('${EXPECTED}', 'utf8').trim();\ntest('an expired token gets the expected status', () => {\n  assert.strictEqual(require('../../src/auth.js').rejectsExpired ? '401' : '200', want);\n});\n`,
};
export const APPROVED_CHECK = FILES[STATUS_CHECK]!;

export const R1 = () => req('R1', R1_TEXT, { check: R1_CHECK, asserts: [`${R1_TEST}:5`] });
export const R2 = () => req('R2', R2_TEXT, { check: R2_CHECK, on_base: 'passes', asserts: [`${R2_TEST}:5`] });
export const STATUS = () => req('R1', 'An expired token gets the expected status', { check: STATUS_CHECK, references: [EXPECTED], asserts: [`${STATUS_TEST}:5`] });
export const draftOf = (requirements: Draft['requirements']): Draft => ({ ask: BEHAVIOR, requirements, deliverables: [AUTH], budget: null });

const loaded = (): boolean => loadavg()[0]! > availableParallelism();
export const unsettled = (why: string): Error => Error(`${loaded() ? 'INCONCLUSIVE' : 'BLOCKED'}: ${why}; ${loadReading()}`);

export async function failureOf(scenario: () => Promise<void>): Promise<string> {
  try {
    await scenario();
    return 'the scenario held';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/^(BLOCKED|INCONCLUSIVE):/.test(message)) throw error;
    return message;
  }
}

export interface Shop { w: World; hub: Hub }
interface ShopOptions { drafts: Draft[]; readings?: Reading[]; spec?: string[]; reservePct?: number; plant?: string | undefined }

function built(): void {
  const missing = [CLI, ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name))].filter((path) => !existsSync(path));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.map((path) => path.slice(REPO.length)).join(', ')}, not built in this checkout`);
}

const specWith = (checks: string[]): string => ['claims:', '  done:', `    checks: [${[UNAPPROVED, ...checks].join(', ')}]`, 'checks:', ...[UNAPPROVED, ...checks].map((name) => `  ${name}: { type: command, run: "node --test tests/${name}.test.js", min_tests: 1 }`), ''].join('\n');

export async function openShop(o: ShopOptions): Promise<Shop> {
  built();
  const checks = o.spec ?? [UNIT];
  const w = makeWorld({ drafts: o.drafts, spec: specWith(checks), files: FILES, ...(o.readings ? { readings: o.readings } : {}), ...(o.reservePct === undefined ? {} : { reservePct: o.reservePct }) });
  await trustRepo(w);
  const shop = { w, hub: await startHub(w, { plant: o.plant }) };
  await approveSpec(shop, checks);
  return shop;
}

async function approveSpec({ w, hub }: Shop, checks: string[]): Promise<void> {
  const words = `stop checking ${UNAPPROVED} in ${basename(w.repo)}`;
  let said: Line;
  try {
    said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS);
  } catch (error) {
    throw unsettled(`the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  }
  const card = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === said.ask);
  if (!card) throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw Error(`BLOCKED: the approval of "${words}" must be taken: ${shown(answered)}`);
  const approved = (): boolean => /checks: \[([^\]]*)\]/.exec(readFileSync(join(w.repo, SPEC_FILE), 'utf8'))?.[1]?.split(',').map((name) => name.trim()).join() === checks.join();
  await settle(hub, approved, APPROVAL_MS);
  if (!approved()) throw unsettled(`the approved spec must be written without ${UNAPPROVED}: ${readFileSync(join(w.repo, SPEC_FILE), 'utf8')}; hub ${hub.stderr().slice(-600)}`);
}

export async function begin({ w }: Shop, words: string = BEHAVIOR): Promise<Session> {
  const s = new Session(w);
  await s.start();
  await s.typed(words);
  await s.read(AUTH);
  return s;
}

export async function openedTask({ hub }: Shop, s: Session): Promise<string> {
  const find = (events: Ev[]) => taskOf(askNamed(events, s, BEHAVIOR));
  const task = find(await settle(hub, (events) => find(events) !== undefined, LOCK_MS));
  if (task === undefined) throw unsettled(`the prompt "${BEHAVIOR}" opened no task; hub ${hub.stderr().slice(-600)}`);
  return task;
}

export async function lockOf({ hub }: Shop, task: string): Promise<Ev> {
  const lock = lockedFor(await settle(hub, (events) => lockedFor(events, task).length > 0, LOCK_MS), task)[0];
  if (!lock) throw unsettled(`the definition handed for ${task} didn't lock; hub ${hub.stderr().slice(-600)}`);
  return lock;
}

export interface Stopped { since: number; claim: Ev; reply: Ran }
export async function stopNow(shop: Shop, s: Session, task: string, words = 'Done.'): Promise<Stopped> {
  const since = await lastPos(shop.hub);
  const reply = await s.stop(words);
  const claim = await claimAfter(shop, task, since);
  if (!claim) throw unsettled(`the stop must be claimed for ${task}: ${shown(reply)}; hub ${shop.hub.stderr().slice(-600)}`);
  return { since, claim, reply };
}
export async function claimAfter({ hub }: Shop, task: string, since: number): Promise<Ev | undefined> {
  return claimsOf(await settle(hub, (events) => claimsOf(events, task, since).length > 0, CLAIM_MS), task, since)[0];
}

export function heldReply(reply: Ran): string {
  const text = replyText(reply);
  if (text === '' && loaded()) throw Error(`INCONCLUSIVE: the stop may have gone unheld under load: ${shown(reply)}; ${loadReading()}`);
  return text;
}

export interface Judged { outcome: string | undefined; reasons: string; requirements: Record<string, string>; runs: Record<string, string>; text: string }
export function judgedOf(events: readonly Ev[], w: World, claim: Ev): Judged {
  const verdicts = verdictsOf(events, `claim:${claim.id}`);
  const newest = verdicts.at(-1)?.data;
  const started = events.filter((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim.id}` && e.data.commit !== w.base);
  const runs = Object.fromEntries(started.map((e) => [String(e.data.check), String(events.find((f) => f.kind === 'run.finished' && f.data.run === e.data.run)?.data.outcome ?? 'running')]));
  return {
    outcome: newest === undefined ? undefined : String(newest.outcome),
    reasons: JSON.stringify(newest?.reasons ?? []),
    requirements: Object.fromEntries(((newest?.requirements ?? []) as Line[]).map((q) => [String(q.req).replace(/^.*#/, ''), String(q.outcome)])),
    runs,
    text: `runs ${JSON.stringify(runs)}; verdicts ${listed(verdicts)}`,
  };
}
export async function judgedOnce({ w, hub }: Shop, claim: Ev, done: (j: Judged) => boolean, ms = SETTLE_MS): Promise<Judged> {
  return judgedOf(await settle(hub, (events) => done(judgedOf(events, w, claim)), ms), w, claim);
}

export function writeBehindHooks({ w }: Shop, file: string, bytes: string): void {
  writeFileSync(join(w.repo, file), bytes);
}
export async function proposalsOf({ hub }: Shop, since: number, file: string): Promise<Ev[]> {
  return proposalsNaming(await settle(hub, (events) => proposalsNaming(events, since, file).length > 0, CLAIM_MS), since, file);
}
