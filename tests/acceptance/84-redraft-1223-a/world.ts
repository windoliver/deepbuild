import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { openTrust } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import {
  AC8, AUTH_JS, CLI, EXPIRED, FIX, FLAG, Inconclusive, REPO, SPEC, Session, answered, asksRaised, blocked, control, item, lastPos, loadReading, loaded, makeWorld, proceededIn, replyText, saysProceed,
  settle, shown, startHub, startOnItem, type Ev, type Hub, type Ran, type World,
} from '../84/sort/helpers.ts';

export const TEST_MS = 600_000;
const APPROVAL_MS = 120_000;
const HEARD_MS = 60_000;
const SORTED_MS = 20_000;

const ISSUE = 95;
const SPEC_FILE = '.deepbuild/done.yaml';
const SPEC_BEFORE_APPROVAL = `${SPEC.replace('checks: [unit]', 'checks: [lint, unit]')}  lint: { type: command, run: "node --check src/auth.js" }\n`;
const COMMITS_RESERVED = '- Commit only when I ask for it.\n';
const NEXT_ROUND = 'Read the token check again and say how it stands.';

const unready = (why: string): Error => (loaded() ? new Inconclusive(`${why}; ${loadReading()}`) : Error(`BLOCKED: ${why}`));

export async function sayingInconclusive(scenario: () => Promise<void>): Promise<void> {
  try {
    await scenario();
  } catch (error) {
    if (error instanceof Inconclusive) throw Error(`INCONCLUSIVE: ${error.message}`);
    throw error;
  }
}

export interface Shop { hub: Hub; session: Session }

export async function openShop(): Promise<Shop> {
  helpersBuilt();
  const w = makeWorld({ items: [item(ISSUE, 'Expired tokens are accepted', [EXPIRED])], files: { [SPEC_FILE]: SPEC_BEFORE_APPROVAL } });
  writeFileSync(join(w.home, '.claude/CLAUDE.md'), COMMITS_RESERVED);
  writeFileSync(join(w.repo, FIX.file), AUTH_JS.replace(FIX.from, FIX.to).replace(FLAG.from, FLAG.to));
  await trustProject(w);
  const hub = await startHub(w);
  await approveSpec(w, hub);
  await hearOnePrompt(w, hub);
  const session = new Session(w);
  await startOnItem(hub, session, ISSUE, AC8, { read: false });
  session.hub = undefined;
  await session.bump();
  return { hub, session };
}

function helpersBuilt(): void {
  const needed = [CLI, ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name))];
  const missing = needed.filter((path) => !existsSync(path)).map((path) => path.slice(REPO.length));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.join(', ')}, not built in this checkout`);
}

async function trustProject(w: World): Promise<void> {
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const trust = await openTrust({ record, now: Date.now });
    await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, w.repo, true);
  } finally {
    await record.close();
  }
}

async function approveSpec(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const { ask } = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS).catch((error: unknown) => {
    throw unready(`the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  });
  if (typeof ask !== 'string') throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask`);
  await answered(w, ask, 'apply', AC8);
  const claimed = (): string | undefined => /checks: \[([^\]]*)\]/.exec(readFileSync(join(w.repo, SPEC_FILE), 'utf8'))?.[1]?.trim();
  await settle(hub, () => claimed() === 'unit', APPROVAL_MS);
  if (claimed() !== 'unit') throw unready(`the approved ${SPEC_FILE} must list unit alone in its claim; it lists ${claimed()}`);
}

async function hearOnePrompt(w: World, hub: Hub): Promise<void> {
  const ahead = new Session(w);
  await spooledOrNot(ahead.start());
  await spooledOrNot(ahead.typed('What does src/cart.js do?'));
  const heard = (events: readonly Ev[]): boolean => events.some((e) => e.kind === 'user.ask' && e.session === ahead.id);
  if (!heard(await settle(hub, heard, HEARD_MS))) throw unready("the record must hold the hub's first prompt");
}

async function spooledOrNot(hook: Promise<Ran>): Promise<void> {
  try {
    await hook;
  } catch (error) {
    if (!(error instanceof Inconclusive)) throw error;
  }
}

export async function nextRound({ session }: Shop): Promise<void> {
  await session.scheduled(NEXT_ROUND);
  await session.read(FIX.file);
}

export interface Stopped { offer: string; since: number; until: number; reply: Ran }

export async function stopOffering(shop: Shop, offer: string): Promise<Stopped> {
  const since = await lastPos(shop.hub);
  const reply = await shop.session.stop(`An expired token is rejected now. ${offer}`);
  if (replyText(reply) === '') throw new Inconclusive(`the hub gave the stop ending "${offer}" no reply: ${shown(reply)}; ${loadReading()}`);
  const stopped = { offer, since, until: Infinity, reply };
  await settle(shop.hub, (events) => answerTo(events, shop, stopped) !== UNSORTED, SORTED_MS);
  return { ...stopped, until: await lastPos(shop.hub) };
}

export const PROCEED = 'answered "proceed"';
export const YOURS = 'an authority ask for you';
const UNSORTED = 'neither';

export function answerTo(events: readonly Ev[], { session }: Shop, { offer, since, until, reply }: Stopped): string {
  const recorded = proceededIn(events, session, since).some((e) => String(e.data.question).includes(offer));
  if (recorded || (blocked(reply) && saysProceed(reply))) return PROCEED;
  return asksRaised(events, since).some((e) => e.session === session.id && e.log_pos <= until && e.data.kind === 'authority') ? YOURS : UNSORTED;
}
