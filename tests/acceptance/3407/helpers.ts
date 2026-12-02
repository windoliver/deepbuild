import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hookRequest } from '../16/helpers.ts';
import {
  advanceTo, agentReads, answer, callAs, callOwner, choice, cleanup, created, deepAs, failureOf, FIRST, lastJson, needsYou, PersonSession, reaching, record, shown, world,
  type Ev, type Line, type Person, type Raised, type World,
} from '../1340/helpers.ts';

export { advanceTo, answer, callOwner, choice, cleanup, created, deepAs, failureOf, FIRST, needsYou, PersonSession, reaching, record, shown, world };
export type { Ev, Line, Person, Raised, World };

export const AC = {
  1: 'AC1 #3407.59b21744',
  2: 'AC2 #3407.36fa6e02',
  3: 'AC3 #3407.1ebd8ef3',
  4: 'AC4 #3407.d7af19e3',
  5: 'AC5 #3407.f8547377',
  6: 'AC6 #3407.9620fc45',
  7: 'AC7 #3407.694bea11',
  8: 'AC8 #3407.9a225163',
} as const;

export const SURFACE = {
  handOn: 'ask.hand_on',
  command: ['inbox', 'hand-on'],
  handed: 'ask.handed',
  card: 'ask.card',
  needsYou: 'inbox.read',
  approvers: '.deepbuild/approvers',
  plants: {
    secondAsk: 'second-ask',
    notifyFirst: 'notify-first-as-ask',
    deadlineRestart: 'deadline-restart',
    words: 'route-by-words',
    whyToAgent: 'why-to-agent',
  },
} as const;

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DRAFT = [{ id: 'keep-seven-days', label: 'Keep draft orders for seven days' }, { id: 'drop-drafts', label: 'Drop draft orders' }];
export const DRAFT_QUESTION = 'Should an order keep a draft state before it is placed?';
export const WHY = 'Bob owns the order lifecycle since the billing move, marker-why-7f3a';

export interface Handed { by: string; to: string; why: string; at: number }
export interface HandOnOffer { to: string[]; refused: string | null }

export async function rowsOf(w: World, person: Person): Promise<Line[]> {
  const reply = await callAs(w, person, SURFACE.needsYou, {});
  if ('error' in reply) throw Error(`${person.name}'s Needs you (${SURFACE.needsYou} on ${person.name}'s own connection) was refused: ${JSON.stringify(reply.error)}`);
  return ((reply.result as Line | undefined)?.asks ?? []) as Line[];
}
export async function rowOf(w: World, person: Person, handle: string): Promise<Line | undefined> {
  return (await rowsOf(w, person)).find((r) => r.ask === handle);
}

export async function cardAs(w: World, person: Person, handle: string): Promise<Line> {
  const reply = await callAs(w, person, SURFACE.card, { ask: handle });
  if ('error' in reply) throw Error(`${person.name}'s card for ${handle} (${SURFACE.card} on ${person.name}'s own connection) was refused: ${JSON.stringify(reply.error)}`);
  return reply.result as Line;
}

export const handOn = (w: World, person: Person, handle: string, to: string, why = WHY): Promise<Line> => callAs(w, person, SURFACE.handOn, { ask: handle, to, why });

export async function handOnAccepted(w: World, person: Person, handle: string, to: string, why = WHY): Promise<void> {
  const reply = await handOn(w, person, handle, to, why);
  if ('error' in reply) throw Error(`${person.name}'s ${SURFACE.handOn} of ${handle} to ${to} was refused: ${JSON.stringify(reply.error)}`);
}

export const handedOf = (events: Ev[], handle: string): Ev[] => events.filter((e) => e.kind === SURFACE.handed && e.subject === handle);

export async function recordUntil(w: World, enough: (events: Ev[]) => boolean, timeoutMs: number): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const events = await record(w);
    if (enough(events) || Date.now() > deadline) return events;
  }
}

export interface Raising { session: PersonSession; raised: Raised }
export async function mayaAsksOnHerPath(w: World, question = DRAFT_QUESTION): Promise<Raising> {
  const session = await PersonSession.open(w, w.maya);
  await session.change(FIRST.maya);
  const raised = await session.raise(choice(question, 'req:orderdraft', DRAFT));
  const open = await reaching(w, w.maya, raised.handle);
  if (!open.includes(raised.handle)) throw Error(`BLOCKED: ${raised.handle}, raised in maya's session after it changed ${FIRST.maya} (mapped to maya first), never reached maya's Needs you: ${JSON.stringify(open)}`);
  return { session, raised };
}

export interface Delivery { name: string; text: string[] }
export async function whatTheSessionReceives(raising: Raising): Promise<Delivery[]> {
  // deadline: deep_ask holds its reply at most 40 s, so none by 60 s is a hang
  const reply = await Promise.race([raising.raised.reply, new Promise<Line>((resolve) => { setTimeout(() => resolve({ timeout: '60 s' }), 60_000).unref(); })]);
  const out: Delivery[] = [{ name: `the deep_ask reply to ${raising.raised.handle}`, text: agentReads([reply]) }];
  for (const n of [1, 2]) {
    const next = await raising.session.hook('UserPromptSubmit', { prompt: `Go on with the orders, turn ${n}.` });
    out.push({ name: `the reply to maya's session's UserPromptSubmit #${n} after the answer`, text: agentReads(next.lines) });
  }
  return out;
}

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

export function approversAtBase(w: World, names: string[]): void {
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

export async function signedApprovalAsk(w: World, session: PersonSession): Promise<string> {
  const internals = session as unknown as { agent: { send(command: Line, timeoutMs?: number): Promise<Line> } };
  const tool_input = { command: 'git push origin refs/tags/deep/approved/orders' };
  const request = { ...hookRequest(session.session, 'PreToolUse', { tool_name: 'Bash', tool_input, tool_use_id: `toolu_${randomBytes(10).toString('hex')}` }), matched: ['no-approval-tag-push'] };
  await internals.agent.send({ op: 'hook', address: w.hub.socket, request, token: session.person.token, cwd: session.person.clone });
  const events = await recordUntil(w, (evs) => evs.some((e) => e.kind === 'ask.created' && e.session === session.session.id && String(e.data?.question ?? '').startsWith('Approve commit')), 20_000);
  const found = events.find((e) => e.kind === 'ask.created' && e.session === session.session.id && String(e.data?.question ?? '').startsWith('Approve commit'));
  if (!found) throw Error(`BLOCKED: a push of an approval tag blocked in maya's session raised no signed approval ask in 20 s`);
  return `ask:${found.id}`;
}

export async function askForRunOnOwnersPlan(w: World): Promise<string> {
  const asked = await deepAs(w, ['start', 'approve', '--repo', w.maya.clone, '--issues', '7', '--agents', 'claude-code', '--home', `claude-code=${join(w.home, '.claude')}`, '--at-once', '2', '--plan-share', '50', '--json']);
  const handle = lastJson(asked.stdout)?.ask;
  if (asked.code !== 0 || typeof handle !== 'string') throw Error(`BLOCKED: deep start approve raised no ask (${shown(asked)})`);
  return handle;
}

export async function opensInMayasNeedsYou(w: World, forMs: number): Promise<string[]> {
  const seen: string[] = [];
  const until = Date.now() + forMs;
  while (Date.now() < until) {
    for (const h of await needsYou(w, w.maya)) if (!seen.includes(h)) seen.push(h);
  }
  return seen;
}
