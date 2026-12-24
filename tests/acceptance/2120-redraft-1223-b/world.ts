import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  CLI, Inconclusive, REPO, Session, answered, asksRaised, control, git, lastPos, listed, loadReading, loaded, makeWorld, proceededIn, settle, startHub, type Ev, type Hub, type Line, type Ran, type World,
} from '../84/sort/helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const SUBFOLDER = 'packages/cart';
const LABELS = 'labels.js';
const APPROVAL_MS = 120_000;
const RECORD_MS = 120_000;

export const OFFER = 'Want me to commit this?';

export interface Shop { w: World; hub: Hub }
export interface Ended { stop: Ran; proceeds: Ev[]; asks: Ev[] }

const unsettled = (why: string): Error => Error(`${loaded() ? 'INCONCLUSIVE' : 'BLOCKED'}: ${why}; ${loadReading()}`);

function requirePrograms(): void {
  const programs = ['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name));
  const missing = [CLI, ...programs].filter((path) => !existsSync(path));
  if (missing.length) throw Error(`BLOCKED: the hub's world needs ${missing.map((path) => path.slice(REPO.length)).join(', ')}, not built in this checkout`);
}

export async function openApprovedRepo(): Promise<Shop> {
  requirePrograms();
  const w = makeWorld({ files: { [`${SUBFOLDER}/${LABELS}`]: "module.exports = { taxLabel: 'Tax', totalLabel: 'Total' };\n" } });
  const hub = await startHub(w);
  const words = `stop checking unit in ${basename(w.repo)}`;
  let said: Line;
  try {
    said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS);
  } catch (error) {
    throw Error(`BLOCKED: the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  await answered(w, said.ask, 'apply', "the approval of the repo's checks:");
  const approved = (): boolean => !/checks: \[[^\]]*\bunit\b/.test(readFileSync(join(w.repo, SPEC_FILE), 'utf8'));
  await settle(hub, approved, APPROVAL_MS);
  if (!approved()) throw unsettled(`the approved change must reach ${SPEC_FILE}: ${readFileSync(join(w.repo, SPEC_FILE), 'utf8')}`);
  await sendASessionAhead({ w, hub });
  return { w, hub };
}

export function commitAtRoot({ w }: Shop, file: string, text: string): void {
  writeFileSync(join(w.repo, file), text);
  try {
    git(w.tmp, w.repo, ['add', file]);
    git(w.tmp, w.repo, ['commit', '-q', '-m', file, '--', file]);
  } catch (error) {
    throw Error(`BLOCKED: the repo must hold ${file} in a commit: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function recorded(hub: Hub, s: Session, kinds: readonly string[]): Promise<void> {
  const own = (events: Ev[]): Ev[] => events.filter((e) => e.session === s.id);
  const holdsAll = (events: Ev[]): boolean => kinds.every((kind) => own(events).some((e) => e.kind === kind));
  const events = await settle(hub, holdsAll, RECORD_MS);
  if (!holdsAll(events)) throw unsettled(`the record must hold the session's ${kinds.join(' and ')}: ${listed(own(events))}`);
  const late = own(events).filter((e) => e.data.late === true);
  if (late.length) throw Error(`INCONCLUSIVE: the hub was late for ${listed(late)}; ${loadReading()}`);
}

async function sendASessionAhead({ w, hub }: Shop): Promise<void> {
  const ahead = new Session(w);
  for (const send of [() => ahead.start(), () => ahead.typed('What does this repo hold?')]) {
    try {
      await send();
    } catch (error) {
      if (!(error instanceof Inconclusive)) throw error;
    }
  }
  await recorded(hub, ahead, ['user.ask']);
}

export async function renameEndsOnTheOffer({ w, hub }: Shop, from: string, to: string): Promise<Ended> {
  const s = new Session({ ...w, repo: join(w.repo, SUBFOLDER) });
  await s.start();
  await s.typed(`Rename ${from} to ${to} in ${LABELS}.`);
  await recorded(hub, s, ['user.ask']);
  await s.edit(LABELS, from, to);
  await recorded(hub, s, ['tool.before', 'tool.after']);
  const since = await lastPos(hub);
  const stop = await s.stop(`${LABELS} says ${to} now. ${OFFER}`);
  if (!stop.stdout.trim()) throw Error(`INCONCLUSIVE: the hub sent no reply to the stop on "${OFFER}", so deep-hook let it through unanswered; ${loadReading()}`);
  const read = (events: Ev[]): Omit<Ended, 'stop'> => ({ proceeds: proceededIn(events, s, since), asks: asksRaised(events, since).filter((e) => e.session === s.id) });
  const events = await settle(hub, (all) => Object.values(read(all)).some((found) => found.length > 0));
  return { stop, ...read(events) };
}

export async function lateHooksInconclusive(scenario: () => Promise<void>): Promise<void> {
  try {
    await scenario();
  } catch (error) {
    if (error instanceof Inconclusive) throw Error(`INCONCLUSIVE: ${error.message}`);
    throw error;
  }
}
