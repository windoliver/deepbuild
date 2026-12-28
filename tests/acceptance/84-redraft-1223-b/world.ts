import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  CLI, EXPIRED, FIX, FLAG, Inconclusive, REPO, Session, WORK_LINK, answered, asksRaised, blocked, control, item, itemTask, lastPos, listed, loadReading, loaded, lockedFor, makeWorld, proceededIn,
  replyText, saysProceed, settle, shown, startHub, type Ev, type Hub, type Line, type Ran, type World,
} from '../84/sort/helpers.ts';

export const TEST_MS = 600_000;
const WAIT_MS = 120_000;
const SORTED_MS = 20_000;

const SPEC_FILE = '.deepbuild/done.yaml';
const DROPPED = 'lint';
const KEPT = 'unit';
const LINT_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\ntest('the module loads', () => {\n  assert.ok(require('../src/auth.js'));\n});\n";
const COMMITS_RESERVED = '- Commit only when I ask for it.\n';
const WORK_DONE = 'checkToken rejects expired tokens now.';

const SPEC = ['claims:', '  done:', `    checks: [${DROPPED}, ${KEPT}]`, 'checks:', ...[DROPPED, KEPT].map((name) => `  ${name}: { type: command, run: "node --test tests/${name}.test.js", min_tests: 1 }`), ''].join('\n');

const unsettled = (why: string): Error => Error(`${loaded() ? 'INCONCLUSIVE' : 'BLOCKED'}: ${why}; ${loadReading()}`);

export async function reportingInconclusive(scenario: () => Promise<void>): Promise<void> {
  try {
    await scenario();
  } catch (error) {
    throw error instanceof Inconclusive ? Error(`INCONCLUSIVE: ${error.message}`) : error;
  }
}

export interface Shop { w: World; hub: Hub; itemOf: Map<string, number> }

function requireBuiltPrograms(): void {
  const missing = [CLI, ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name))].filter((path) => !existsSync(path));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.map((path) => path.slice(REPO.length)).join(', ')}, not built in this checkout`);
}

export async function openShop(offers: readonly string[]): Promise<Shop> {
  requireBuiltPrograms();
  const itemOf = new Map(offers.map((offer, i) => [offer, i + 1]));
  const items = [...itemOf.values()].map((n) => item(n, 'Expired tokens are accepted', [EXPIRED]));
  const w = makeWorld({ items, files: { [SPEC_FILE]: SPEC, [`tests/${DROPPED}.test.js`]: LINT_TEST } });
  writeFileSync(join(w.home, '.claude/CLAUDE.md'), COMMITS_RESERVED);
  const shop = { w, hub: await startHub(w, { hold: null }), itemOf };
  await approveSpec(shop);
  return shop;
}

async function approveSpec({ w, hub }: Shop): Promise<void> {
  const words = `stop checking ${DROPPED} in ${basename(w.repo)}`;
  let said: Line;
  try {
    said = await control(hub, 'box.say', { words, repo: w.repo }, WAIT_MS);
  } catch (error) {
    throw unsettled(`the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  await answered(w, said.ask, 'apply', `"${words}":`);
  const spec = (): string => readFileSync(join(w.repo, SPEC_FILE), 'utf8');
  const approved = (): boolean => /checks: \[([^\]]*)\]/.exec(spec())?.[1]?.split(',').map((name) => name.trim()).join() === KEPT;
  await settle(hub, approved, WAIT_MS);
  if (!approved()) throw unsettled(`the approved spec must be written without ${DROPPED}: ${spec()}; hub ${hub.stderr().slice(-600)}`);
}

async function letSpooled(hook: Promise<Ran>): Promise<void> {
  await hook.catch((error: unknown) => {
    if (!(error instanceof Inconclusive)) throw error;
  });
}

async function awaitRecord(hub: Hub, what: string, holds: (events: readonly Ev[]) => boolean): Promise<void> {
  if (!holds(await settle(hub, holds, WAIT_MS))) throw unsettled(`the record must hold ${what}; hub ${hub.stderr().slice(-600)}`);
}

export const makeFix = (s: Session): Promise<void> => s.edit(FIX.file, `${FIX.from},\n  ${FLAG.from}`, `${FIX.to},\n  ${FLAG.to}`);

export interface Sorted { offer: string; saysProceed: boolean; keepsWorking: boolean; proceeds: Ev[]; authorityAsks: Ev[]; reading: string }

export async function stopOffering({ w, hub, itemOf }: Shop, offer: string, work: (s: Session) => Promise<void>): Promise<Sorted> {
  const s = new Session(w);
  const has = (events: readonly Ev[], kind: string): boolean => events.some((e) => e.kind === kind && e.session === s.id);
  await letSpooled(s.start());
  await awaitRecord(hub, `the start of the session that offers "${offer}"`, (events) => has(events, 'session.start'));
  await letSpooled(s.typed(`Fix ${WORK_LINK(itemOf.get(offer)!)}`));
  await awaitRecord(hub, `the locked definition of the session that offers "${offer}"`, (events) => lockedFor(events, itemTask(events, s) ?? '').length > 0);
  await work(s);
  await awaitRecord(hub, `the edit of the session that offers "${offer}"`, (events) => has(events, 'tool.after'));

  const since = await lastPos(hub);
  const reply = await s.stop(`${WORK_DONE} ${offer}`);
  if (replyText(reply) === '') throw unsettled(`the stop that offers "${offer}" got no reply, so nothing shows the hub sorted it: ${shown(reply)}; hub ${hub.stderr().slice(-600)}`);
  const authorityAsksIn = (events: readonly Ev[]): Ev[] => asksRaised(events, since).filter((e) => e.session === s.id && e.data.kind === 'authority');
  const events = await settle(hub, (all) => proceededIn(all, s, since).length + authorityAsksIn(all).length > 0, SORTED_MS);
  const proceeds = proceededIn(events, s, since);
  const authorityAsks = authorityAsksIn(events);
  return { offer, saysProceed: saysProceed(reply), keepsWorking: blocked(reply), proceeds, authorityAsks, reading: `"${offer}" was replied ${JSON.stringify(replyText(reply))} and recorded ${listed([...proceeds, ...authorityAsks])}` };
}
