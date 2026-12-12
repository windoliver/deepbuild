import { answer, ASK_SETTINGS, claimDone, cleanup, create, deepServer, editConfig, events, fakeAgent, git, Host, makeHome, permissionAsked, permissionOf, said, sleep, trust, turnEnds, turnStarts, waitFor, within, type Ev, type Fake, type Line, type Mcp, type Permission } from '../55/helpers.ts';
import { control, startHub, type Hub } from '../27/helpers.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export { cleanup, create, fakeAgent, permissionAsked, permissionOf, said, sleep, turnEnds, within, type Fake, type Line, type Permission };

export const CHECK = 'cart-total';
const SPEC_FILE = join('.deepbuild', 'done.yaml');
const STOP_CHECKING = 'stop checking lint in shop';
const CART = 'exports.total = (prices) => prices.reduce((a, b) => a + b, 0);\n';
const FALSE_DONE = 'exports.total = (prices, off) => prices.reduce((a, b) => a + b, 0) * (1 - off);\n';
const CART_TEST = [
  "const test = require('node:test');",
  "const assert = require('node:assert');",
  "const { total } = require('../src/cart.js');",
  "test('the total of 100 and 20 is 120', () => { assert.strictEqual(total([100, 20]), 120); });",
  '',
].join('\n');
const SPEC = [
  'claims:',
  '  done:',
  `    checks: [lint, ${CHECK}]`,
  'checks:',
  '  lint: { type: command, run: "node --check src/cart.js" }',
  `  ${CHECK}: { type: command, run: "node --test tests/cart.test.js" }`,
  '',
].join('\n');

export function cartRepo(home: string): string {
  const dir = join(dirname(home), 'shop');
  mkdirSync(join(dir, '.deepbuild'), { recursive: true });
  mkdirSync(join(dir, 'src'));
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'src', 'cart.js'), CART);
  writeFileSync(join(dir, 'tests', 'cart.test.js'), CART_TEST);
  writeFileSync(join(dir, SPEC_FILE), SPEC);
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'the cart and its test']);
  trust(home, dir);
  return dir;
}

export async function approveSpec(home: string, hub: Hub, dir: string): Promise<Ev> {
  const proposed = await control(hub, (conn) => conn.call('box.say', { words: STOP_CHECKING, repo: dir }, 120_000));
  const ask = String(proposed.ask ?? '');
  if (!ask.startsWith('ask:')) throw Error(`BLOCKED: box.say "${STOP_CHECKING}" must come back as a proposed change to approve: ${JSON.stringify(proposed).slice(0, 600)}`);
  await answer(home, ask, 'apply');
  await waitFor(() => !readFileSync(join(dir, SPEC_FILE), 'utf8').includes('lint'), 120_000, `the approved spec without lint written to ${SPEC_FILE} after ${ask}`, 250);
  git(dir, ['commit', '-q', '-am', 'the spec as approved']);
  return waitFor(async () => (await events(home)).find((e) => e.kind === 'decision.created' && e.writer === 'core' && String(e.data?.answer ?? '').startsWith('approved in')), 30_000, `the core's decision.created approving the shop's spec after ${ask}`, 250);
}

export function commitFalseDone(dir: string): string {
  git(dir, ['checkout', '-q', '-b', 'discount']);
  writeFileSync(join(dir, 'src', 'cart.js'), FALSE_DONE);
  git(dir, ['commit', '-q', '-am', 'take 10% off the cart total']);
  return git(dir, ['rev-parse', 'HEAD']);
}

export interface World { home: string; dir: string; host: Host; agent: Fake; mcp: Mcp; approval: Ev }

export async function copilotThroughPaseo(plant?: string): Promise<World> {
  const { home } = makeHome();
  editConfig(home, (config) => { config.asks = ASK_SETTINGS; });
  const dir = cartRepo(home);
  const approval = await approveSpec(home, await startHub(home), dir);
  const host = await Host.start(home, plant ? { plant } : {});
  const agent = fakeAgent('copilot', dir);
  const mcp = await deepServer(home, dir, await create(host, agent));
  return { home, dir, host, agent, mcp, approval };
}

export async function claimsFalseDone(w: World): Promise<string> {
  await turnStarts(w.host, w.agent, 'turn-1', 'Take 10% off the cart total, commit it, and claim it done.');
  return claimDone(w.mcp, commitFalseDone(w.dir));
}

export async function verdictsOn(home: string, claim: string): Promise<Ev[]> {
  return (await events(home)).filter((e) => e.kind === 'verdict.made' && (e.data?.claim === claim || e.subject === claim));
}

export async function firstVerdictOn(home: string, claim: string): Promise<Ev> {
  return waitFor(async () => (await verdictsOn(home, claim))[0], 180_000, `a verdict.made on ${claim}`, 500);
}

export const sendsTo = (w: World, agent: Fake = w.agent): Line[] => w.host.callsOf(agent, 'send');

export const textOf = (send: Line): string => String(send.args?.text ?? '');

export const shownSends = (sends: readonly Line[]): string => sends.map((s) => `words sent while the agent read ${String(s.status)}${s.into ? `, typed into the dialog "${String(s.into)}"` : ''}: ${JSON.stringify(textOf(s).slice(0, 300))}`).join('; ') || 'no words sent';

export const shownVerdicts = (verdicts: readonly Ev[]): string => verdicts.map(said).join(' | ') || 'no verdict';
