import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hookRequest, REPO } from '../16/helpers.ts';
import {
  agentReads, answer, callAs, callOwner, choice, cleanup, failureOf, FIRST, needsYou, PersonSession, reaching, record, world,
  type Ev, type Line, type Person, type Raised, type World,
} from '../1340/helpers.ts';

export { answer, cleanup, failureOf, PersonSession, reaching, record, world };
export type { Ev, Line, Person, World };

export const AC = {
  2: 'AC2 #3407.36fa6e02',
  4: 'AC4 #3407.d7af19e3',
  7: 'AC7 #3407.694bea11',
} as const;

export const SURFACE = {
  handOn: 'ask.hand_on',
  handed: 'ask.handed',
  card: 'ask.card',
  approvers: '.deepbuild/approvers',
  guard: 'no-approval-tag-push',
  needsYou: 'inbox.read',
  plants: { notifyFirst: 'notify-first-as-ask', whyToAgent: 'why-to-agent' },
} as const;

export const DRAFT = [{ id: 'keep-seven-days', label: 'Keep draft orders for seven days' }, { id: 'drop-drafts', label: 'Drop draft orders' }];
export const DRAFT_QUESTION = 'Should an order keep a draft state before it is placed?';
export const MARKER = 'marker-why-7f3a';
export const WHY = `Bob owns the order lifecycle since the billing move, ${MARKER}`;

export interface Handed { by: string; to: string; why: string; at: number }
export interface HandOnOffer { to: string[]; refused: string | null }

export async function cardAs(w: World, person: Person, handle: string): Promise<Line> {
  const reply = await callAs(w, person, SURFACE.card, { ask: handle });
  if ('error' in reply) throw Error(`${person.name}'s card for ${handle} (${SURFACE.card} on ${person.name}'s own connection) was refused: ${JSON.stringify(reply.error)}`);
  return reply.result as Line;
}

export async function rowOf(w: World, person: Person, handle: string): Promise<Line | undefined> {
  const reply = await callAs(w, person, SURFACE.needsYou, {});
  if ('error' in reply) throw Error(`${person.name}'s Needs you (${SURFACE.needsYou} on ${person.name}'s own connection) was refused: ${JSON.stringify(reply.error)}`);
  return (((reply.result as Line | undefined)?.asks ?? []) as Line[]).find((r) => r.ask === handle);
}

export async function openInNeedsYouThroughout(w: World, person: Person, forMs: number): Promise<string[]> {
  const seen: string[] = [];
  const until = Date.now() + forMs;
  while (Date.now() < until) {
    for (const h of await needsYou(w, person)) if (!seen.includes(h)) seen.push(h);
  }
  return seen;
}

export const handOn = (w: World, person: Person, handle: string, to: string, why = WHY): Promise<Line> => callAs(w, person, SURFACE.handOn, { ask: handle, to, why });

export async function handOnAccepted(w: World, person: Person, handle: string, to: string, why = WHY): Promise<void> {
  const reply = await handOn(w, person, handle, to, why);
  if ('error' in reply) throw Error(`${person.name}'s ${SURFACE.handOn} of ${handle} to ${to} was refused: ${JSON.stringify(reply.error)}`);
}

export const handedOf = (events: Ev[], handle: string): Ev[] => events.filter((e) => e.kind === SURFACE.handed && e.subject === handle);

async function recordUntil(w: World, enough: (events: Ev[]) => boolean, timeoutMs: number): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const events = await record(w);
    if (enough(events) || Date.now() > deadline) return events;
  }
}

export interface Raising { session: PersonSession; raised: Raised }
export async function mayaAsksOnHerPath(w: World): Promise<Raising> {
  const session = await PersonSession.open(w, w.maya);
  await session.change(FIRST.maya);
  const raised = await session.raise(choice(DRAFT_QUESTION, 'req:orderdraft', DRAFT));
  const open = await reaching(w, w.maya, raised.handle);
  if (!open.includes(raised.handle)) throw Error(`BLOCKED: ${raised.handle}, raised in maya's session after it changed ${FIRST.maya} (mapped to maya first), never reached maya's Needs you: ${JSON.stringify(open)}`);
  return { session, raised };
}

export interface Delivery { name: string; text: string[] }
export async function whatTheSessionReceives(raising: Raising): Promise<Delivery[]> {
  const reply = await raising.raised.reply;
  const out: Delivery[] = [{ name: `the deep_ask reply to ${raising.raised.handle}`, text: agentReads([reply]) }];
  for (const n of [1, 2]) {
    const next = await raising.session.hook('UserPromptSubmit', { prompt: `Go on with the orders, turn ${n}.` });
    out.push({ name: `the reply to maya's session's UserPromptSubmit #${n} after the answer`, text: agentReads(next.lines) });
  }
  return out;
}

export const carryingTheWhy = (deliveries: Delivery[]): Delivery[] => deliveries.filter((d) => d.text.some((t) => t.includes(MARKER)));

const GIT_ENV: NodeJS.ProcessEnv = {
  PATH: process.env.PATH, HOME: '/nonexistent', LC_ALL: 'C', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
};
const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const bareOf = (w: World): string => join(w.dir, 'o', 'shop.git');

export async function addCarol(w: World): Promise<Person> {
  const clone = join(w.dir, 'c', 'code', 'shop');
  mkdirSync(dirname(clone), { recursive: true });
  git(dirname(clone), 'clone', '-q', bareOf(w), clone);
  git(clone, 'remote', 'set-url', 'origin', 'https://github.com/acme/shop.git');
  const reply = await callOwner(w, 'person.add', { person: 'carol', repo: clone }, 30_000);
  const r = reply.result as Line | undefined;
  if ('error' in reply || r?.person !== 'carol' || typeof r?.token !== 'string') throw Error(`BLOCKED: person.add {person: carol} on the owner's control connection answered ${JSON.stringify(reply)}`);
  return { name: 'carol', token: r.token as string, home: join(w.dir, 'c'), clone };
}

export function approversAtBaseAndACommitOnTop(w: World, names: string[]): void {
  const clone = w.maya.clone;
  mkdirSync(join(clone, '.deepbuild'), { recursive: true });
  writeFileSync(join(clone, SURFACE.approvers), names.map((n) => `${n} ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFixture${n} ${n}@example.invalid\n`).join(''));
  git(clone, 'add', SURFACE.approvers);
  git(clone, 'commit', '-q', '-m', 'Approvers');
  git(clone, 'push', '-q', bareOf(w), 'HEAD:main');
  git(clone, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  writeFileSync(join(clone, FIRST.maya), 'export const orders = [] as string[];\n');
  git(clone, 'commit', '-q', '-am', 'Change orders');
}

export function installApprovalTagGuard(w: World): void {
  const shipped = JSON.parse(readFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), 'utf8')) as { entries: Record<string, Line> };
  const entry = shipped.entries[SURFACE.guard];
  if (entry?.mode !== 'block') throw Error(`BLOCKED: crates/deep-hook/default-rules.json holds no ${SURFACE.guard} entry in block mode: ${JSON.stringify(entry)}`);
  const file = join(w.hub.root, 'rules.json');
  const current = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Line : { v: 1 };
  const next = { ...current, entries: { ...(current.entries as Line | undefined), [SURFACE.guard]: entry } };
  writeFileSync(`${file}.next`, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${file}.next`, file);
}

const isApprovalAsk = (e: Ev, session: string): boolean => e.kind === 'ask.created' && e.session === session && String(e.data?.question ?? '').startsWith('Approve commit');

export async function signedApprovalAsk(w: World, session: PersonSession): Promise<string> {
  const internals = session as unknown as { agent: { send(command: Line, timeoutMs?: number): Promise<Line> } };
  const tool_input = { command: 'git push origin refs/tags/deep/approved/orders' };
  const request = { ...hookRequest(session.session, 'PreToolUse', { tool_name: 'Bash', tool_input, tool_use_id: `toolu_${randomBytes(10).toString('hex')}` }), matched: [SURFACE.guard] };
  const sent = await internals.agent.send({ op: 'hook', address: w.hub.socket, request, token: session.person.token, cwd: session.person.clone });
  const replies = (sent.lines as string[]).slice(1);
  const blocked = replies.some((l) => { try { return (JSON.parse(l) as Line).exit === 2; } catch { return false; } });
  if (!blocked) throw Error(`BLOCKED: the hub didn't block maya's session's push of an approval tag matched by ${SURFACE.guard} (installed in ${join(w.hub.root, 'rules.json')}): ${JSON.stringify(replies).slice(0, 1200)}`);
  const events = await recordUntil(w, (evs) => evs.some((e) => isApprovalAsk(e, session.session.id)), 20_000);
  const found = events.find((e) => isApprovalAsk(e, session.session.id));
  if (!found) throw Error(`BLOCKED: the push of an approval tag, blocked in maya's session, raised no signed approval ask in 20 s; the session's rows: ${JSON.stringify(events.filter((e) => e.session === session.session.id).map((e) => e.kind))}; hub stderr: ${w.hub.proc.stderr().slice(-1200)}`);
  return `ask:${found.id}`;
}
