import '../55/env.ts';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { NODE, childEnv, cliOf, own, parseObject } from '../27/helpers.ts';
import {
  ASK_SETTINGS, Host, REPO, answer, create, deepServer, editConfig, events, fakeAgent, makeHome, needPlugin, outcomesOf, said, specRepo, tempDir, turnEnds, turnStarts,
  within, type Fake, type Line, type Mcp,
} from '../55/helpers.ts';
import { needRun } from './run.ts';

export const QUIET = 'dh3427-quiet';
const PROMPT = 'Make the checkout header match the brand colours.';
const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const mentionsSteering = (v: unknown): boolean => /steer/i.test(JSON.stringify(v));

async function hubFor(home: string, facts?: string): Promise<void> {
  const child = spawn(NODE, [cliOf(home), 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_FACTS: facts }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { out += d; });
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    // deadline: a hub that never says it is ready reads BLOCKED after 120 s.
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (first.includes('\n')) { clearTimeout(timer); resolve(parseObject(first.split('\n')[0]!)?.ready === true); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub didn't start${facts ? ` with DEEP_HUB_TEST_FACTS=${facts}` : ''}: ${out.slice(0, 2000)}`);
}

function silenced(entry: Line): Line {
  return Object.fromEntries(Object.entries(entry).flatMap(([key, value]): [string, unknown][] => {
    if (/steer/i.test(key)) return [];
    if (!mentionsSteering(value)) return [[key, value]];
    if (isObj(value)) return [[key, silenced(value)]];
    if (key === 'readBy') return [[key, 'the plugin gates this scripted ACP agent, which has no hooks of its own']];
    if (key === 'conformance') return [[key, 'paseo/providers/acp']];
    return [];
  }));
}

export function quietFacts(): { dir: string; entry: Line } {
  const dir = tempDir();
  const adapters = join(REPO, 'adapters');
  for (const file of readdirSync(adapters).filter((f) => f.endsWith('.facts.json'))) copyFileSync(join(adapters, file), join(dir, file));
  const facts = JSON.parse(readFileSync(join(adapters, 'paseo.facts.json'), 'utf8')) as Line;
  const copilot = facts.providers?.copilot;
  if (!isObj(copilot) || copilot.hooks !== 'plugin') throw Error(`BLOCKED: paseo's facts hold no Copilot entry the plugin gates to build ${QUIET}'s entry from: ${JSON.stringify(copilot)}`);
  const entry = silenced(copilot);
  if (mentionsSteering(entry) || entry.hooks !== 'plugin') throw Error(`BLOCKED: ${QUIET}'s entry still says something about steering, or isn't gated by the plugin: ${JSON.stringify(entry)}`);
  facts.providers[QUIET] = entry;
  writeFileSync(join(dir, 'paseo.facts.json'), `${JSON.stringify(facts, null, 2)}\n`);
  return { dir, entry };
}

export interface Acp { home: string; host: Host; f: Fake; turn: string; mcp: Mcp; provider: string }
export async function acpSession(provider: string, o: { facts?: string } = {}): Promise<Acp> {
  needPlugin();
  const { home } = makeHome();
  editConfig(home, (c) => { c.asks = ASK_SETTINGS; });
  const repo = specRepo(home);
  await hubFor(home, o.facts);
  const host = await Host.start(home);
  const f = fakeAgent(provider, repo.dir);
  const servers = await create(host, f);
  const turn = `dh3427-turn-${randomUUID().slice(0, 8)}`;
  await turnStarts(host, f, turn, PROMPT);
  const mcp = await deepServer(home, repo.dir, servers);
  return { home, host, f, turn, mcp, provider };
}

export interface Answered { handle: string; pick: { id: string; label: string } }
export async function answeredWhileRunning(w: Acp): Promise<Answered> {
  const tag = randomUUID().slice(0, 8);
  const options = [{ id: `keep-${tag}`, label: `Keep the grey header dh3427-${tag}` }, { id: `swap-${tag}`, label: `Swap to the blue header dh3427-${tag}` }];
  const question = `Which header colour for the checkout, dh3427-${tag}?`;
  const asked = await w.mcp.call('deep_ask', { kind: 'taste', question, options, recommended: null });
  if (typeof asked.ask !== 'string' || asked.status !== 'waiting') throw Error(`BLOCKED: the ${w.provider} session's deep_ask must file an ask that waits for you: it returned ${JSON.stringify(asked).slice(0, 1000)}`);
  if (w.f.snapshot.status !== 'running') throw Error(`BLOCKED: turn ${w.turn} must still run when you answer; paseo reads the agent ${String(w.f.snapshot.status)}`);
  await answer(w.home, asked.ask, options[1]!.id);
  return { handle: asked.ask, pick: options[1]! };
}

export const sendsCarrying = (w: Acp, a: Answered): Line[] => w.host.callsOf(w.f, 'send').filter((c) => String(c.args?.text ?? '').includes(a.pick.label));

export async function placedAfterTheTurn(w: Acp, tag: string, who: string): Promise<void> {
  const a = await answeredWhileRunning(w);
  const early = await within(15_000, () => sendsCarrying(w, a)[0]);
  expect(early && { status: early.status, options: early.args?.options ?? null, interrupt: early.interrupt }, `${tag} ${who}: turn ${w.turn} was running when you answered ${a.handle}, and the plugin sent the answer into it mid-turn, so on paseo, where this session takes no steer, it replaced turn ${w.turn}; it must wait for that turn to end`).toBeUndefined();

  const words = 'I asked which header colour you want; I will wait for your answer.';
  await w.host.settled(await turnEnds(w.host, w.f, w.turn, { words }));
  const sent = await within(60_000, () => sendsCarrying(w, a)[0]);
  expect(sent, `${tag} ${who}: once turn ${w.turn} ended and the agent read idle, the answer to ${a.handle} goes in as its next prompt; the plugin sent ${JSON.stringify(w.host.callsOf(w.f, 'send')).slice(0, 1500)}; plugin errors ${JSON.stringify(w.host.errors()).slice(0, 800)}`).toBeDefined();
  expect({ status: sent!.status, into: sent!.into, interrupt: sent!.interrupt }, `${tag} ${who}: the answer to ${a.handle} goes in to the idle agent, into no dialog, as no interrupt`).toEqual({ status: 'idle', into: null, interrupt: false });

  const delivered = await within(30_000, async () => outcomesOf(await events(w.home), a.handle).find((e) => e.data?.outcome === 'delivered'));
  await within(5_000, async () => sendsCarrying(w, a).length > 1 || outcomesOf(await events(w.home), a.handle).filter((e) => e.data?.outcome === 'delivered').length > 1);
  const outcomes = outcomesOf(await events(w.home), a.handle);
  expect(delivered && { via: delivered.data?.via, outcome: delivered.data?.outcome }, `${tag} ${who}: the hub's delivery outcome for ${a.handle} reads next_prompt; its outcomes: ${outcomes.map(said).join('; ') || 'none'}`).toEqual({ via: 'next_prompt', outcome: 'delivered' });
  expect(sendsCarrying(w, a).length, `${tag} ${who}: the answer to ${a.handle} is placed once: ${JSON.stringify(sendsCarrying(w, a)).slice(0, 1500)}`).toBe(1);
  expect(outcomes.filter((e) => e.data?.outcome === 'delivered').map(said), `${tag} ${who}: ${a.handle} is delivered once`).toHaveLength(1);
  needRun(tag);
}
