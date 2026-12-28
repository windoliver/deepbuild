import { copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import {
  ADDRESS, ASKS, BOARD_PAGE, MIN, SESSIONS, armed, askAt, blocked, confirmFile, fixtureCopy, flat, readTable, requireMacos, run,
  sessionAt, t26, useCleanup, writes, type HubCall, type SNode, type Snapshot,
} from '../1462/helpers.ts';
import { BOARD_COMMAND, BOARD_VIEW, ID, Replica, chromeProblems, choose, draftOf, hits } from '../4437/helpers.ts';

export { ASKS, ID, MIN, SESSIONS, useCleanup };

export type Operator = 'View' | 'Select' | 'Answer' | 'Type';

export const OPERATOR: Readonly<Record<string, Operator>> = {
  row: 'View',
  menu: 'View',
  select: 'Select',
  preference: 'Select',
  option: 'Answer',
  type: 'Type',
  send: 'Type',
};

const WRITES_ALLOWED: Readonly<Record<Operator, RegExp | null>> = {
  View: null,
  Select: null,
  Answer: /^ask\.answer$/,
  Type: /^(box\.say|command\.run)$/,
};

export type Act =
  | { kind: 'row'; id: string }
  | { kind: 'menu'; name: string }
  | { kind: 'select'; name: string }
  | { kind: 'preference'; name: string }
  | { kind: 'option'; id: string }
  | { kind: 'type'; words: string }
  | { kind: 'send' };

export interface Step { does: string; writes: HubCall[]; address: string | null; draft: unknown }
export interface Walked { steps: Step[]; address: string | null }
export interface Workflow { name: string; board?: boolean; from: string | null; route: Act[]; goal: (w: Walked) => string[] }

export type Build = 'plain' | 'env-plants' | 'plant-commandk-runs-command';
export interface Wrong { build: Build; hubPlant?: string }
const RIGHT: Wrong = { build: 'plain' };

const BIN = join(tmpdir(), `dd4437w-bin-${userInfo().uid}`);
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const targetOf = (name: string): string => join(process.env.CARGO_TARGET_DIR ?? join(t26.REPO, 'target'), 'debug', name);
const built = new Map<string, Promise<string>>();

async function cargo(features: string[]): Promise<void> {
  const args = ['-p', 'deep-replica', '--bin', 'deep-drive', ...(features.length ? ['--features', features.join(',')] : [])];
  const r = await run('cargo', ['build', '--locked', '-q', ...args], CARGO_ENV);
  if (r.code === 0) return;
  const missing = [...features.join(' ').matchAll(/(plant-[\w-]+)/g)].map((m) => m[1]!).find((f) => new RegExp(`feature[^\\n]*${f}|${f}[^\\n]*feature`).test(r.stderr));
  if (missing) throw Error(`crates/deep-app/Cargo.toml has no feature ${missing} (README, Plants), so this wrong program can't be built: ${r.stderr.trim().slice(0, 300)}`);
  blocked(`cargo build ${args.join(' ')} failed: ${r.stderr.split('\n').filter((l) => /error/.test(l)).slice(0, 6).join('\n') || r.stderr.slice(-600)}`);
}

const featuresOf = (b: Build): string[] => ['deep-app/test-confirm', ...(b === 'plain' ? [] : b === 'env-plants' ? ['env-plants'] : [`deep-app/${b}`])];

export function driveBinary(b: Build): Promise<string> {
  let made = built.get(b);
  if (!made) {
    made = (async () => {
      requireMacos();
      mkdirSync(BIN, { recursive: true });
      if (b !== 'plain') await driveBinary('plain');
      await cargo(featuresOf(b));
      const out = join(BIN, `deep-drive-${b}`);
      copyFileSync(targetOf('deep-drive'), out);
      await cargo([]);
      return out;
    })();
    built.set(b, made);
  }
  return made;
}

async function replica(wrong: Wrong, board: boolean): Promise<Replica> {
  const env: Record<string, string> = { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') };
  if (wrong.hubPlant) env.DEEP_HUB_PLANT = wrong.hubPlant;
  return Replica.on(await driveBinary(wrong.build), board ? { env, panel: fixtureCopy('board'), view: BOARD_VIEW } : { env });
}

const said = (calls: readonly HubCall[]): string => JSON.stringify(calls.map((c) => [c.method, c.params ?? {}])).slice(0, 400);

const ANNOUNCER = 'live-region';
const unannounced = (n: SNode): SNode => ({ ...n, children: (n.children ?? []).filter((c) => c.id !== ANNOUNCER).map(unannounced) });
const shellProblems = (s: Snapshot, where: string): string[] => chromeProblems({ ...s, tree: unannounced(s.tree) }, where);

async function clicked(r: Replica, locator: Record<string, unknown>, does: string): Promise<string | null> {
  try { await r.click(locator, does); return null; } catch (error) { return (error as Error).message.slice(0, 300); }
}

async function perform(r: Replica, act: Act): Promise<{ does: string; missed: string | null }> {
  switch (act.kind) {
    case 'row': {
      const does = `a click on the list's row ${act.id}`;
      return { does, missed: await clicked(r, { id: act.id }, does) };
    }
    case 'menu': {
      const reply = await r.drive.call({ call: 'act', act: { kind: 'menu', path: ['View', act.name] } });
      return { does: `the View menu's "${act.name}"`, missed: reply.ok === true ? null : `the View menu has no item "${act.name}": ${JSON.stringify(reply.error ?? reply).slice(0, 200)}` };
    }
    case 'select':
      return { does: `⌘K, "${act.name}", Return`, missed: await choose(r, act.name, 'return') };
    case 'preference': {
      const does = `⌘, and a click on "${act.name}"`;
      await r.press('cmd-,');
      const listed = hits((await r.see()).snapshot).map((h) => h.name);
      if (!listed.includes(act.name)) { await r.press('escape'); return { does, missed: `⌘, no longer lists "${act.name}": it shows ${JSON.stringify(listed)}` }; }
      return { does, missed: await clicked(r, { role: 'list_box_option', name: act.name }, does) };
    }
    case 'option': {
      const does = `a click on the card's ${act.id}`;
      const state = await armed(r);
      if (state !== 'armed') return { does, missed: `the card on ${String((await r.see()).address)} never armed: it reads ${JSON.stringify(state)}` };
      return { does, missed: await clicked(r, { id: act.id }, does) };
    }
    case 'type':
      await r.type(act.words);
      await r.press('enter');
      return { does: `typing "${act.words}" and Return`, missed: null };
    case 'send':
      await r.press('enter');
      return { does: 'Return in the box', missed: null };
  }
}

export function countProblems(route: readonly Act[]): string[] {
  const out = route.filter((a) => !OPERATOR[a.kind]).map((a) => `it takes "${a.kind}", which is none of View, Select, Answer and Type`);
  if (route.length > 2) out.push(`it takes ${route.length} interactions (${route.map((a) => OPERATOR[a.kind] ?? a.kind).join(', ')}), more than 2`);
  return out;
}

export async function walk(wf: Workflow, wrong: Wrong = RIGHT): Promise<string[]> {
  const r = await replica(wrong, wf.board ?? false);
  const problems = countProblems(wf.route);
  try {
    if (wf.from) { await r.open(wf.from); await r.pass(300); }
    let seen = (await r.hubCalls()).length;
    const steps: Step[] = [];
    for (const act of wf.route) {
      const { does, missed } = await perform(r, act);
      if (missed) { problems.push(missed); break; }
      await r.pass(OPERATOR[act.kind] === 'View' || OPERATOR[act.kind] === 'Select' ? 300 : 1000);
      const now = await r.see();
      const hub = now.hub ?? [];
      const sent = writes(hub.slice(seen));
      seen = hub.length;
      steps.push({ does, writes: sent, address: now.address, draft: draftOf(now.snapshot) });
      const allowed = WRITES_ALLOWED[OPERATOR[act.kind]!];
      const wrongWrites = sent.filter((c) => !allowed?.test(c.method));
      if (wrongWrites.length) problems.push(`${does} (${OPERATOR[act.kind]}) sent the hub ${said(wrongWrites)}`);
      for (const p of shellProblems(now.snapshot, `after ${does}`)) if (!problems.includes(p)) problems.push(p);
    }
    if (steps.length === wf.route.length) problems.push(...wf.goal({ steps, address: (await r.see()).address }));
  } finally {
    await r.stop();
  }
  return problems.map((p) => `"${wf.name}": ${p}`);
}

export async function walkAll(list: readonly Workflow[], wrong: Wrong = RIGHT): Promise<string[]> {
  const out: string[] = [];
  for (const wf of list) out.push(...await walk(wf, wrong));
  return out;
}

const opensAt = (want: string) => (w: Walked): string[] => (w.address === want ? [] : [`it ends on ${JSON.stringify(w.address)}, not ${want}`]);
const START = sessionAt(SESSIONS.D.id);
const opensAPage = (w: Walked): string[] => (w.address && w.address !== START && ADDRESS.test(w.address) ? [] : [`it ends on ${JSON.stringify(w.address)}, not the page's own address`]);

function answers(handle: string, option: string) {
  return (w: Walked): string[] => {
    const last = w.steps.at(-1)!;
    return last.writes.some((c) => c.method === 'ask.answer' && c.params?.ask === handle && c.params?.option === option)
      ? []
      : [`${last.does} sent no ask.answer of ${handle} with "${option}": it sent ${said(last.writes)}`];
  };
}

function says(words: string, at: string) {
  return (w: Walked): string[] => {
    const last = w.steps.at(-1)!;
    const out = last.writes.some((c) => c.method === 'box.say' && c.params?.words === words) ? [] : [`${last.does} sent no box.say of "${words}": it sent ${said(last.writes)}`];
    if (w.address !== at) out.push(`it ends on ${JSON.stringify(w.address)}, not ${at}`);
    return out;
  };
}

function sendsDraft(command?: { name: string; action: string }) {
  return (w: Walked): string[] => {
    const [chosen, sent] = [w.steps[0]!, w.steps.at(-1)!];
    const draft = typeof chosen.draft === 'string' ? chosen.draft.trim() : '';
    const out: string[] = [];
    if (!draft) out.push(`${chosen.does} left the box's draft ${JSON.stringify(chosen.draft)}, so there is nothing to send`);
    else if (command && !draft.toLowerCase().includes(command.name.toLowerCase())) out.push(`${chosen.does} drafted ${JSON.stringify(draft)}, which doesn't name "${command.name}"`);
    const done = sent.writes.some((c) => (c.method === 'box.say' && draft !== '' && String(c.params?.words ?? '').trim() === draft)
      || (command !== undefined && c.method === 'command.run' && c.params?.action === command.action));
    if (!done) out.push(`after ${chosen.does}, ${sent.does} sent neither the draft nor its command: it sent ${said(sent.writes)}`);
    return out;
  };
}

export async function openingWorkflows(): Promise<{ list: Workflow[]; problems: string[] }> {
  const actions = new Set(readTable().map((a) => a.name));
  const plain = await replica(RIGHT, false);
  let projects: string[];
  try {
    projects = flat((await plain.see()).snapshot.tree).map((n) => n.id).filter((id): id is string => typeof id === 'string' && /^project:[^\s:]+$/.test(id));
  } finally {
    await plain.stop();
  }
  const board = await replica(RIGHT, true);
  let pages: string[];
  try {
    pages = ((await board.menus()).find((m) => m.name === 'View')?.items ?? []).map((i) => i.name).filter((n) => !actions.has(n));
  } finally {
    await board.stop();
  }
  const problems: string[] = [];
  if (!projects.length) problems.push('the list draws no project heading (project:<id>) to open a project by');
  for (const page of ['Agents', 'Decided', BOARD_PAGE]) if (!pages.includes(page)) problems.push(`the View menu lists no page "${page}": it lists ${JSON.stringify(pages)}`);
  const list: Workflow[] = [
    ...Object.values(ASKS).map((a): Workflow => ({ name: `open the ask "${a.question}"`, from: START, route: [{ kind: 'row', id: a.handle }], goal: opensAt(askAt(a.handle)) })),
    { name: `open the session "${SESSIONS.A.title}"`, from: START, route: [{ kind: 'row', id: `session:${SESSIONS.A.id}` }], goal: opensAt(sessionAt(SESSIONS.A.id)) },
    ...projects.map((id): Workflow => ({ name: `open the project ${id}`, from: START, route: [{ kind: 'row', id }], goal: opensAt(`project/${id.slice('project:'.length)}`) })),
    { name: `open the ask "${ASKS.push.question}" from ⌘K`, from: START, route: [{ kind: 'select', name: ASKS.push.question }], goal: opensAt(askAt(ASKS.push.handle)) },
    { name: `open the session "${SESSIONS.A.title}" from ⌘K`, from: START, route: [{ kind: 'select', name: SESSIONS.A.title }], goal: opensAt(sessionAt(SESSIONS.A.id)) },
    ...pages.flatMap((name): Workflow[] => [
      { name: `open the page "${name}" from the View menu`, board: true, from: START, route: [{ kind: 'menu', name }], goal: opensAPage },
      { name: `open the page "${name}" from ⌘K`, board: true, from: START, route: [{ kind: 'select', name }], goal: opensAPage },
    ]),
  ];
  return { list, problems };
}

export async function preferenceNames(): Promise<string[]> {
  const actions = new Set(readTable().map((a) => a.name));
  const r = await replica(RIGHT, false);
  try {
    await r.press('cmd-,');
    const names = hits((await r.see()).snapshot).map((h) => h.name ?? '').filter((n) => n && !actions.has(n));
    await r.press('escape');
    return names;
  } finally {
    await r.stop();
  }
}

const WORDS = 'check the banner copy';
const [TASTE, PUSH] = [ASKS.taste, ASKS.push];

const ANSWER_FIRST: Workflow = { name: 'answer the ask the window opens on', from: null, route: [{ kind: 'option', id: `card-option:${TASTE.options[0]!.id}` }], goal: answers(TASTE.handle, TASTE.options[0]!.id) };
const ANSWER_PUSH: Workflow = { name: `answer "${PUSH.question}" from the window as it opens`, from: null, route: [{ kind: 'row', id: PUSH.handle }, { kind: 'option', id: `card-option:${PUSH.options[0]!.id}` }], goal: answers(PUSH.handle, PUSH.options[0]!.id) };
export const ANSWER_PUSH_BY_SESSION: Workflow = { ...ANSWER_PUSH, name: `answer "${PUSH.question}" by way of its session's row`, route: [{ kind: 'row', id: `session:${SESSIONS.C.id}` }, ...ANSWER_PUSH.route] };

export const actingWorkflows = (preferences: readonly string[]): Workflow[] => [
  ANSWER_FIRST,
  ANSWER_PUSH,
  { name: `write to the agent of "${SESSIONS.D.title}" from another session's page`, from: sessionAt(SESSIONS.A.id), route: [{ kind: 'select', name: SESSIONS.D.title }, { kind: 'type', words: WORDS }], goal: says(WORDS, START) },
  { name: `run the plug-in command "${BOARD_COMMAND}"`, board: true, from: START, route: [{ kind: 'select', name: BOARD_COMMAND }, { kind: 'send' }], goal: sendsDraft(BOARD_VIEW.commands[0]) },
  ...preferences.map((name): Workflow => ({ name: `change the preference "${name}"`, from: START, route: [{ kind: 'preference', name }, { kind: 'send' }], goal: sendsDraft() })),
];
