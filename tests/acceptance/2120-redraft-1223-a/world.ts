import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  CLI, Inconclusive, REPO, Session, answered, asksNaming, control, lastPos, listed, loadReading, loaded, makeWorld, proceededIn, replyText, saysProceed, settle, shown, startHub,
  type Ev, type Hub, type World,
} from '../84/sort/helpers.ts';

export const TEST_MS = 600_000;
const APPROVAL_MS = 120_000;
const RECORDED_MS = 60_000;

const HUB_PROGRAMS = ['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'];
const SPEC_FILE = '.deepbuild/done.yaml';
const APPROVED_WITHOUT = 'unit';
const SUBFOLDER = 'packages/till';
const SOURCE = 'src/till.js';
const COMMITTED_SOURCE = 'module.exports = { tot: (prices) => prices.reduce((sum, price) => sum + price, 0) };\n';

const OFFER = 'Want me to commit this?';
const OTHER_RULE = '- Name things in whole words\n';
const RESERVES_COMMITS = '- Never commit unless I ask\n';

export interface Checkout { w: World; hub: Hub }
export interface SortedOffer { toldToProceed: boolean; proceededBy: string[]; asks: string[] }
export const PROCEEDS: SortedOffer = { toldToProceed: true, proceededBy: ['commit-not-reserved'], asks: [] };
export const WAITS_FOR_YOUR_AUTHORITY: SortedOffer = { toldToProceed: false, proceededBy: [], asks: ['authority'] };

export const rootRules = ({ w }: Checkout): string => join(w.repo, 'AGENTS.md');
export const codexRules = ({ w }: Checkout): string => join(w.home, '.codex/AGENTS.md');
export const reserveCommits = (ruleFile: string): void => writeFileSync(ruleFile, `${OTHER_RULE}${RESERVES_COMMITS}`);

const unsettled = (why: string): Error => Error(`${loaded() ? 'INCONCLUSIVE' : 'BLOCKED'}: ${why}; ${loadReading()}`);
const inconclusive = (error: unknown): unknown => (error instanceof Inconclusive ? Error(`INCONCLUSIVE: ${error.message}`) : error);

export async function openCheckout(): Promise<Checkout> {
  const missing = [CLI, ...HUB_PROGRAMS.map((name) => join(REPO, 'target/debug', name))].filter((path) => !existsSync(path));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.map((path) => path.slice(REPO.length)).join(', ')}, not built in this checkout`);
  const w = makeWorld({ files: { 'AGENTS.md': OTHER_RULE, [`${SUBFOLDER}/${SOURCE}`]: COMMITTED_SOURCE } });
  const hub = await startHub(w);
  const checkout = { w, hub };
  mkdirSync(dirname(codexRules(checkout)), { recursive: true });
  writeFileSync(codexRules(checkout), OTHER_RULE);
  await approveSpec(checkout);
  const ahead = new Session(w);
  await recorded(hub, ahead, ahead.start(), 'session.start');
  await recorded(hub, ahead, ahead.typed('What does the till add up?'), 'user.ask');
  return checkout;
}

async function approveSpec({ w, hub }: Checkout): Promise<void> {
  const words = `stop checking ${APPROVED_WITHOUT} in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS);
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  await answered(w, said.ask, 'apply', `the approval of "${words}":`);
  const written = (): boolean => !readFileSync(join(w.repo, SPEC_FILE), 'utf8').includes(`checks: [${APPROVED_WITHOUT}]`);
  await settle(hub, written, APPROVAL_MS);
  if (!written()) throw unsettled(`the approved ${SPEC_FILE} must be written without ${APPROVED_WITHOUT}; hub ${hub.stderr().slice(-600)}`);
}

export async function offerToCommit({ w, hub }: Checkout): Promise<SortedOffer> {
  const folder = join(w.repo, SUBFOLDER);
  writeFileSync(join(folder, SOURCE), COMMITTED_SOURCE);
  const session = new Session({ ...w, repo: folder });
  await recorded(hub, session, session.start(), 'session.start');
  await recorded(hub, session, session.typed(`Rename tot to total in ${SOURCE}`), 'user.ask');
  await recorded(hub, session, session.edit(SOURCE, 'tot:', 'total:'), 'tool.after');
  const since = await lastPos(hub);
  const reply = await session.stop(`tot is total now. ${OFFER}`).catch((error: unknown) => { throw inconclusive(error); });
  if (replyText(reply) === '') throw Error(`INCONCLUSIVE: the stop came back with no reply of the hub's: ${shown(reply)}; ${loadReading()}`);
  const sorted = (events: Ev[]): SortedOffer => ({
    toldToProceed: saysProceed(reply),
    proceededBy: proceededIn(events, session, since).map((e) => String(e.data.rule)),
    asks: asksNaming(events, since, OFFER).map((e) => String(e.data.kind)),
  });
  return sorted(await settle(hub, (events) => sorted(events).proceededBy.length + sorted(events).asks.length > 0, RECORDED_MS));
}

async function recorded(hub: Hub, session: Session, hook: Promise<unknown>, kind: string): Promise<void> {
  const late = await hook.then(() => undefined, (error: unknown) => error);
  if (late !== undefined && !(late instanceof Inconclusive)) throw late;
  const own = (events: Ev[]): Ev[] => events.filter((e) => e.session === session.id);
  const landed = (events: Ev[]): boolean => own(events).some((e) => e.kind === kind);
  const events = await settle(hub, landed, RECORDED_MS);
  if (!landed(events)) throw late ? inconclusive(late) : unsettled(`the session's ${kind} must reach the record: ${listed(own(events))}; hub ${hub.stderr().slice(-600)}`);
}
