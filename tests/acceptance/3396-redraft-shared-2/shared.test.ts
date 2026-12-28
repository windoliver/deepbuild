import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, deepOn, hook, joined, record, recordUntil, shown, world, type Ev, type Ran, type World } from '../1338/helpers.ts';
import { newSession, startHub, stopHub, type Session } from '../16/helpers.ts';
import { Agent, callTool, cleanup as cleanupAgents, doneYaml, initialize, valueOf, type Hub as AgentHub } from '../26/helpers.ts';

afterAll(async () => {
  await cleanupAgents();
  await cleanup();
}, 120_000);

const PLANT = 'drops-shared-quote';
const HISTORY = 'What did you learn this week?';
const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function sayInSession(s: Session, words: string): string {
  const said = randomUUID();
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', uuid: said, sessionId: s.id, cwd: s.cwd, message: { role: 'user', content: words } })}\n`);
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'assistant', uuid: randomUUID(), sessionId: s.id, cwd: s.cwd, message: { role: 'assistant', content: [{ type: 'text', text: 'Noted.' }] } })}\n`);
  return said;
}

async function restartWith(w: World, plant: string | undefined): Promise<void> {
  await stopHub(w.hub);
  w.hub = await startHub({ home: w.maya, ...(plant !== undefined && { plant }), env: w.env }, 60_000);
}

function shareWithProject(w: World, s: Session): void {
  const copy = join(w.maya, '.claude', 'projects', s.cwd.replace(/[^A-Za-z0-9]/g, '-'), `${s.id}.jsonl`);
  mkdirSync(dirname(copy), { recursive: true });
  copyFileSync(s.transcript, copy);
}

interface Proposed { change: string; target: string; words: string; handle: string; quote: string; kept: Ev | undefined; history: Ran }

async function proposeFromBobsSharedSession(plant?: string): Promise<Proposed> {
  const w = await world(plant === undefined ? {} : { plant });
  const bob = await joined(w, 'bob');
  const marker = randomBytes(4).toString('hex');
  const quote = `build the shop invoices with make invoices-${marker} before you deploy`;
  const s = newSession(bob.home, 'claude-code', bob.clone);
  const message = sayInSession(s, `Remember: ${quote}, every time.`);
  for (const event of ['SessionStart', 'UserPromptSubmit']) await hook(bob.home, s, event, {}, bob.path);
  const bobs = await recordUntil(w, (evs) => evs.filter((e) => e.session === s.id).length >= 2, 30_000);
  if (bobs.filter((e) => e.session === s.id).length < 2) throw Error(`BLOCKED: bob's session ${s.id} never reached the project's record from his machine`);

  shareWithProject(w, s);
  await restartWith(w, plant);
  const linked = (evs: Ev[]) => evs.some((e) => e.kind === 'transcript.archived' && e.data?.session === `session:${letters(s.id)}`);
  if (!linked(await recordUntil(w, linked, 60_000))) throw Error(`BLOCKED: the project's record never linked bob's session ${s.id} to an archived transcript (transcript.archived), so it isn't shared with the project`);

  w.link.cut();
  const handle = `session:${letters(s.id)}#${message}`;
  const target = `wiki:repos/shop.md#invoices-${marker}`;
  const words = `the shop's invoices are built with make invoices-${marker}`;
  mkdirSync(join(w.shop, '.deepbuild'), { recursive: true });
  writeFileSync(join(w.shop, '.deepbuild', 'done.yaml'), doneYaml());
  const agent = Agent.start(w.maya, w.shop);
  const own = agent.session(w.shop);
  const hubForAgent = { socket: w.hub.socket } as unknown as AgentHub;
  await agent.establish(hubForAgent, own);
  await initialize(agent);
  const value = valueOf(await callTool(agent, 'deep_propose', { target, change: words, evidence: [{ at: handle, quote }] }), `maya's agent's deep_propose citing ${handle} in bob's shared session, with bob's machine unreachable`);
  const change = String(value?.proposal ?? '');
  const kept = (await record(w)).find((e) => e.kind === 'learn.proposed' && `doc:${e.id}` === change);
  const history = await deepOn(w.me, [HISTORY], 180_000);
  return { change, target, words, handle, quote, kept, history };
}

function listedWithItsQuote(p: Proposed): void {
  const named = `${p.change || '(no proposal handle)'} (${p.target})`;
  if (!p.kept) throw Error(`the project's record holds no learn.proposed for ${named}`);
  const evidence = (Array.isArray(p.kept.data?.evidence) ? p.kept.data.evidence : []) as { at?: unknown; quote?: unknown }[];
  if (!evidence.some((q) => q.at === p.handle && q.quote === p.quote)) throw Error(`the project's record keeps ${named} without its quote at ${p.handle} in bob's shared session: its evidence is ${JSON.stringify(evidence).slice(0, 1500)}`);
  const out = flat(`${p.history.stdout}\n${p.history.stderr}`);
  const listsChange = [p.change, p.target, p.words].some((n) => n && out.includes(n));
  if (p.history.code !== 0 || !listsChange || !out.includes(p.quote)) throw Error(`"${HISTORY}" doesn't list ${named} with its quote "${p.quote}": ${shown(p.history)}`);
}

describe('#3396.404547b0 a shared session\'s quote is read by the project\'s hub at append, kept, and listed in the history', () => {
  it('#3396.404547b0 a change citing bob\'s shared session is read at append with bob\'s machine unreachable, keeps its quote in the record, and "What did you learn this week?" lists it with its quote', async () => {
    listedWithItsQuote(await proposeFromBobsSharedSession());
  }, 600_000);

  it(`#3396.404547b0 (wrong program) a hub that drops the quote of a shared session (DEEP_HUB_PLANT=${PLANT}) fails, naming the change`, async () => {
    const planted = await proposeFromBobsSharedSession(PLANT);
    let failure: Error | undefined;
    try { listedWithItsQuote(planted); } catch (error) { failure = error as Error; }
    expect(failure, `the planted hub passed: the record kept ${planted.change} with its quote and the history listed it`).toBeDefined();
    expect(planted.change, 'deep_propose answered with the proposal\'s handle').toMatch(/^doc:[0-9A-Za-z]+$/);
    expect(failure!.message, 'the failure names the change').toContain(planted.change);
  }, 600_000);
});
