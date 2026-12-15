import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openRecord, type Connection } from '../../../packages/record/src/index.ts';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import { projectIdOf } from '../../../packages/hub/src/paths.ts';
import { control, makeHome, REPO, run, startHub, tempDir, ulid, type Line } from '../16/helpers.ts';
import {
  App, appBin, axFlat, axTexts, blocked, CHOICE, cleanup, copyRecord, DAY, eventsOf, finishWorld, flat, MINUTE, probeBin, quote, Replica, SECOND, sleep, snapTexts, world,
  type Ask, type Ev, type World,
} from '../1806/helpers.ts';

export { App, blocked, cleanup, eventsOf, finishWorld, MINUTE, quote, type Ask, type World };

export const ID = { ac1: '#5208.49e76250', ac2: '#5208.0de2fc5e' } as const;
export const PLANT = 'refusal-reads-message';

const COPY = JSON.parse(readFileSync(join(REPO, 'crates/deep-app/copy/en.json'), 'utf8')) as Record<string, string>;
export const GENERIC = [COPY['plain.hub_refused'], COPY['card.not_sent']].filter((line): line is string => typeof line === 'string' && line.length > 0);
export const genericIn = (texts: string[]): string[] => texts.filter((t) => GENERIC.some((g) => t.includes(g)));

export const NOTE_WORDS = 'Keep the release notes in plain files';
export const NOTE_REFUSAL = /No session \S+ has reached the hub; send the note to one deep status lists\./;
export const WHY_WORDS = 'Bob keeps the release notes';
export const handRefusal = (ask: Ask): string => `bob isn't on ${ask.handle}'s project, whose people are you`;

const said = (v: unknown, n = 400): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

async function probe(...args: (string | number)[]): Promise<void> {
  const r = await run(await probeBin(), args.map(String), { timeoutMs: 60_000 });
  if (r.code !== 0) blocked(`probe ${String(args[0])} failed: ${r.stderr.slice(-300)}`);
}
export async function writeInBox(app: App, words: string): Promise<void> {
  await probe('front', app.pid);
  await probe('key', app.pid, 45, 'cmd');
  await sleep(300);
  await probe('type', app.pid, words);
  await sleep(300);
  const nodes = await app.nodes();
  if (!nodes.some((n) => n.identifier === 'box-draft')) blocked('the window draws no box-draft to write in');
  if (!axTexts(nodes).some((t) => t.includes(words))) blocked(`⌘N and typing "${words}" left it nowhere in the window, which reads ${quote(axTexts(nodes))}`);
}
export async function sendBox(app: App): Promise<void> {
  await probe('front', app.pid);
  await probe('key', app.pid, 36);
}
export async function windowTexts(app: App): Promise<string[]> {
  return axTexts(await app.nodes());
}
export async function textsUntil(read: () => Promise<string[]>, done: (texts: string[]) => boolean, ms = 15 * SECOND): Promise<string[]> {
  const by = Date.now() + ms;
  let texts = await read();
  while (!done(texts) && Date.now() < by) {
    await sleep(300);
    texts = await read();
  }
  return texts;
}

export function noteWorld(): Promise<World> {
  return world([{ key: 'notes', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * DAY }]);
}
export const sessionAddress = (w: World): string => `session/${w.sessions[0] ?? blocked('the world has no session')}`;

export interface NoteRun { line: string | null; texts: string[]; failures: string[] }
export async function noteOnRealApp(w: World, plant?: string): Promise<NoteRun> {
  const app = await App.launch(w, plant ? { plant } : {});
  const at = sessionAddress(w);
  const who = `session.note, sent from ${at}'s box with the hub refusing it${plant ? ` (DEEP_HUB_PLANT=${plant})` : ''}`;
  try {
    await app.open(at);
    if (!(await app.until(async () => (await app.address()) === at))) blocked(`deep open ${at} left the window on ${String(await app.address())}`);
    await writeInBox(app, NOTE_WORDS);
    await sendBox(app);
    const texts = await textsUntil(() => windowTexts(app), (t) => t.some((x) => NOTE_REFUSAL.test(x)) || genericIn(t).length > 0);
    const failures: string[] = [];
    const line = texts.find((t) => NOTE_REFUSAL.test(t)) ?? genericIn(texts)[0] ?? null;
    if (!texts.some((t) => NOTE_REFUSAL.test(t))) failures.push(`${who}: the window doesn't show the hub's remediation ("No session … has reached the hub; send the note to one deep status lists."); it reads ${quote(texts)}`);
    for (const t of genericIn(texts)) failures.push(`${who}: the window shows the generic line: "${t.slice(0, 200)}"`);
    return { line, texts, failures };
  } finally {
    await app.stop();
  }
}

export interface ReplicaNote { line: string | null; error: string | null; texts: string[] }
export async function noteOnReplica(w: World, plant?: string): Promise<ReplicaNote> {
  const { file } = await copyRecord(w);
  const r = await Replica.on(file, plant ? { plant } : {});
  const at = sessionAddress(w);
  try {
    await r.must('the hub copy refusing writes', { call: 'hub', hub: { state: 'refusing' } });
    await r.open(at);
    const shown = (await r.see()).address;
    if (shown !== at) blocked(`the replica didn't open ${at}: it shows ${said(shown)}`);
    const before = (await r.see()).hub.length;
    await r.pressControl('box-draft');
    await r.type(NOTE_WORDS);
    await r.must('Return in the box', { call: 'act', act: { kind: 'press', keys: 'enter' } });
    for (let i = 0; i < 30; i++) {
      await r.at(r.now + 100);
      const seen = await r.see();
      const call = seen.hub.slice(before).find((c) => c.method === 'session.note');
      if (call) {
        const error = typeof call.error === 'string' ? call.error : null;
        await r.at(r.now + 500);
        const texts = snapTexts(flat((await r.see()).tree));
        const line = (error ? texts.find((t) => t.includes(error)) : undefined) ?? genericIn(texts)[0] ?? null;
        return { line, error, texts };
      }
    }
    return blocked(`the replica's box sent its hub copy no session.note from ${at}`);
  } finally {
    await r.stop();
  }
}

export interface HandWorld { w: World; ask: Ask; repo: string }
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const FORGE_URL = 'https://github.com/acme/shop.git';
const FORGE = 'github.com/acme/shop';
export async function handWorld(): Promise<HandWorld> {
  if (!existsSync(join(REPO, 'packages/cli/dist/main.js'))) blocked('the CLI isn\'t built: run npm ci and npm run build --workspaces');
  await appBin();
  const home = makeHome();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const repo = join(tempDir(), 'shop');
  mkdirSync(repo, { recursive: true });
  const gitEnv = { PATH: '/usr/bin:/bin', HOME: repo, GIT_CONFIG_NOSYSTEM: '1' };
  for (const args of [['init', '-q'], ['remote', 'add', 'origin', FORGE_URL]]) {
    const git = await run('/usr/bin/git', args, { cwd: repo, env: gitEnv });
    if (git.code !== 0) blocked(`git ${args[0]} in the fixture's folder failed: ${git.stderr.slice(-200)}`);
  }
  const project = projectIdOf(FORGE);
  const start = Date.now() - 30 * MINUTE;
  let now = start;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  const who = { actor: 'you', scope: 'you' };
  const session = randomBytes(16).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  const question = 'Which store keeps the release notes?';
  let handle: string;
  let deadline: number;
  try {
    now += 2 * SECOND;
    await record.append({ writer: 'hook', ...who, session, project, agent: 'claude-code' } as Connection, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: repo, branch: 'main', thread: session } } as never);
    now += SECOND;
    await record.append({ writer: 'app', ...who, session, project } as Connection, { v: 1, id: ulid(now), kind: 'task.created', ts: now, data: { task_ref: `task:${ulid(now)}`, thread: session, owner: 'you', title: 'Release notes' } } as never);
    now += SECOND;
    const base = (askSources().find((r) => r.source === 'deep_ask.choice')?.fixture.ask ?? blocked('ask.sources has no row deep_ask.choice')) as Line;
    deadline = now + 2 * DAY;
    const data: Line = {
      kind: 'choice', may_answer: base.may_answer, question, options: CHOICE.options, recommended: CHOICE.recommended, deadline, fallback: 'you', default: CHOICE.default,
      provisional: false, owner: 'you', key: createHash('sha256').update(`choice:${question}`).digest('hex'),
      pinned_to: { kind: 'evidence', ref: createHash('sha256').update(question).digest('hex') },
    };
    handle = await (asks.raise as (...a: unknown[]) => Promise<string>)({ writer: 'core', ...who, session, project } as Connection, 'deep_ask.choice', data);
  } finally {
    await record.close();
  }
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  const confirm = join(tempDir(), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub({ home, env: { DEEP_HUB_TEST_CONFIRM: confirm } }, 10 * MINUTE);
  const ask: Ask = { key: 'notes', handle, ulid: handle.slice(4), session, question, options: CHOICE.options, deadline, spec: { key: 'notes', title: 'Release notes', question, ...CHOICE, due: 2 * DAY } };
  const w: World = { home, hub, asks: { notes: ask }, sessions: [session], repo, start };
  await hubCall(w, 'person.add', { person: 'bob', repo });
  return { w, ask, repo };
}
export async function hubCall(w: World, method: string, params: Line): Promise<void> {
  const conn = await control(w.hub);
  try {
    const reply = await conn.call(method, params, 60_000);
    if (reply.error) blocked(`${method} was refused: ${said(reply.error)}`);
  } finally { conn.close(); }
}

export const handedOn = (events: Ev[], ask: Ask): Ev[] => events.filter((e) => e.kind === 'ask.handed' && e.subject === ask.handle);

export interface HandRun { failures: string[] }
export async function handOnRefused(h: HandWorld, plant?: string): Promise<HandRun> {
  const { w, ask } = h;
  const app = await App.launch(w, plant ? { plant } : {});
  const who = `ask.hand_on of ${ask.handle} to bob, pressed on its card after bob left the project${plant ? ` (DEEP_HUB_PLANT=${plant})` : ''}`;
  try {
    await app.opened(ask);
    if (!(await app.until(async () => (await app.nodes()).some((n) => n.identifier === 'card-hand-on:0'), 30 * SECOND))) blocked(`${ask.handle}'s card offers no card-hand-on:0 with bob on its project: it reads ${quote((await app.card())?.texts ?? [])}`);
    await writeInBox(app, WHY_WORDS);
    await hubCall(w, 'person.revoke', { person: 'bob' });
    const pressed = await app.press('card-hand-on:0');
    if (!pressed.found) blocked(`${ask.handle}'s card lost card-hand-on:0 before the press`);
    const want = handRefusal(ask);
    const read = async (): Promise<string[]> => {
      const page = (await app.nodes()).find((n) => n.identifier === `ask/${ask.ulid}`);
      return page ? axTexts(axFlat(page)) : (await app.card())?.texts ?? [];
    };
    const texts = await textsUntil(read, (t) => t.some((x) => x.includes(want)) || genericIn(t).length > 0, 20 * SECOND);
    const failures: string[] = [];
    if (!texts.some((t) => t.includes(want))) failures.push(`${who}: the card doesn't show the hub's remediation "${want}"; it reads ${quote(texts)}`);
    for (const t of genericIn(texts)) failures.push(`${who}: the card shows the generic line: "${t.slice(0, 200)}"`);
    if (handedOn(await eventsOf(w), ask).length) failures.push(`${who}: the hub recorded the hand-on, so it never refused it`);
    return { failures };
  } finally {
    await app.stop();
  }
}
