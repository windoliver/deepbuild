import '../55/env.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { control, startHub, type Hub } from '../27/helpers.ts';
import {
  AC, ASK_SETTINGS, CART, CHECK, CHECK_SAYS, Host, answer, claimDone, commitFalseDone, create, deepServer, editConfig, events, fakeAgent, git,
  makeHome, sleep, trust, turnStarts, within, type Ev, type Fake, type Line, type Mcp,
} from '../55/helpers.ts';

export { AC, CHECK, sleep, within, type Ev, type Fake, type Line };

export const VERDICT_MS = 180_000;
export const WORDS_MS = 30_000;
export const HOLD_MS = 5_000;
export const SETTLE_MS = 5_000;
const APPROVE_MS = 120_000;
const SPEC_FILE = '.deepbuild/done.yaml';
const DROPPED = 'style';

export interface World { home: string; dir: string; hub: Hub; host: Host; agent: Fake; mcp: Mcp }

const doneYaml = (checks: readonly string[]): string => [
  'claims:', '  done:', `    checks: [${checks.join(', ')}]`,
  'checks:', `  ${CHECK}: { type: command, run: "sh .deepbuild/checks/${CHECK}.sh" }`, `  ${DROPPED}: { type: command, run: "node -e \\"require('./src/cart.js')\\"" }`,
  'asks:',
  '  deadline: { taste: 3d, authority: 1d, unblock: 2d, exception: 2d, choice: 2d, definition: 4h }',
  '  default: { taste: recommended, authority: "no", unblock: stay-blocked, exception: no-change, choice: recommended, definition: leave-out }',
  '  fallback: [change-owner]', '',
].join('\n');

const listedOnDone = (dir: string): string[] => (/^\s+checks:\s*\[([^\]\n]*)\]/m.exec(readFileSync(join(dir, SPEC_FILE), 'utf8'))?.[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean);

export function cartRepo(home: string): string {
  const dir = join(dirname(home), 'cart');
  mkdirSync(join(dir, '.deepbuild', 'checks'), { recursive: true });
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'cart.js'), CART);
  writeFileSync(join(dir, '.deepbuild', 'checks', `${CHECK}.sh`), `#!/bin/sh\nnode -e "const t = require('./src/cart.js').total([100], 0.1); if (t !== 90) { console.error('${CHECK_SAYS}, got ' + t); process.exit(1); }"\n`);
  writeFileSync(join(dir, SPEC_FILE), doneYaml([CHECK, DROPPED]));
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'the cart and its checks']);
  trust(home, dir);
  return dir;
}

export async function approveCartWithoutStyle(hub: Hub, home: string, dir: string): Promise<Ev> {
  const words = `stop checking ${DROPPED} in ${basename(dir)}`;
  const said = await control(hub, (conn) => conn.call('box.say', { words, repo: dir }, APPROVE_MS));
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: box.say "${words}" for ${dir} must come back as a proposed change with its ask: ${JSON.stringify(said).slice(0, 600)}`);
  const before = (await events(home)).at(-1)?.log_pos ?? 0;
  await answer(home, said.ask, 'apply');
  const written = await within(APPROVE_MS, () => { const now = listedOnDone(dir); return now.includes(CHECK) && !now.includes(DROPPED); });
  if (!written) throw Error(`BLOCKED: the approved change must write ${SPEC_FILE} with ${CHECK} and without ${DROPPED} within ${APPROVE_MS} ms of ${said.ask}'s answer: it lists ${listedOnDone(dir).join(', ')}`);
  git(dir, ['add', '--', SPEC_FILE]);
  git(dir, ['commit', '-q', '-m', `stop checking ${DROPPED}`]);
  const approval = await within(APPROVE_MS, async () => (await events(home)).find((e) => e.kind === 'decision.created' && e.log_pos > before && e.writer === 'core'));
  if (!approval) throw Error(`BLOCKED: the record holds no decision.created written by the core after ${said.ask}'s answer, so ${dir}'s ${SPEC_FILE} doesn't read as approved and its checks gate nothing`);
  return approval;
}

export async function copilotThroughPaseo(plant?: string): Promise<World> {
  const { home } = makeHome();
  editConfig(home, (config) => { config.asks = ASK_SETTINGS; });
  const dir = cartRepo(home);
  const hub = await startHub(home);
  await approveCartWithoutStyle(hub, home, dir);
  const host = await Host.start(home, plant === undefined ? {} : { plant });
  const agent = fakeAgent('copilot', dir);
  const servers = await create(host, agent);
  return { home, dir, hub, host, agent, mcp: await deepServer(home, dir, servers) };
}

export async function falseDoneClaimed(w: World, turn: string): Promise<string> {
  await turnStarts(w.host, w.agent, turn, 'Take the 10% discount off the cart total.');
  return claimDone(w.mcp, commitFalseDone(w.dir));
}

export async function verdictsOn(home: string, claim: string): Promise<Ev[]> {
  return (await events(home)).filter((e) => e.kind === 'verdict.made' && (e.subject === claim || e.data?.claim === claim));
}

export async function firstVerdictOn(home: string, claim: string): Promise<Ev> {
  const got = await within(VERDICT_MS, async () => (await verdictsOn(home, claim))[0]);
  if (!got) throw Error(`no verdict.made on ${claim} within ${VERDICT_MS} ms of the Copilot turn's end: the gate never judged the claim`);
  return got;
}

export const carriesTheFailure = (call: Line): boolean => JSON.stringify(call.args ?? {}).includes(CHECK);

export const wordsTo = (w: World): Line[] => w.host.callsOf(w.agent).filter((c) => c.call === 'send' || (c.call === 'respondToPermission' && carriesTheFailure(c)));

export const shownCall = (c: Line | undefined): string => (c ? JSON.stringify({ call: c.call, status: c.status, into: c.into, interrupt: c.interrupt, options: c.args?.options ?? null, text: String(c.args?.text ?? JSON.stringify(c.args)).slice(0, 400) }) : 'no call');
