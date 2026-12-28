import '../55/env.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { control, startHub, type Hub } from '../27/helpers.ts';
import { AC, ASK_SETTINGS, CHECK, CHECK_SAYS, FALSE_DONE, Host, answer, claimDone, cleanup, create, deepServer, editConfig, events, fakeAgent, git, makeHome, permissionAsked, permissionOf, said, sleep, trust, turnEnds, turnStarts, waitFor, within, type Ev, type Fake, type Line } from '../55/helpers.ts';

afterEach(cleanup, 120_000);

const SPEC_FILE = join('.deepbuild', 'done.yaml');
const DROPPED = 'style';
const DISCOUNTED = 'exports.total = (prices, off) => prices.reduce((a, b) => a + b, 0) * (1 - off);\n';
const PICKER = 'Pick a model';
const TRUST_PROMPT = 'Do you trust the files in this folder?';
const HOLD_MS = 5_000;
const WORDS_MS = 60_000;

const spec = (checks: readonly string[]): string => [
  'claims:', '  done:', `    checks: [${checks.join(', ')}]`,
  'checks:', `  ${CHECK}: { type: command, run: "sh .deepbuild/checks/${CHECK}.sh" }`, `  ${DROPPED}: { type: command, run: "node -e \\"require('./src/cart.js')\\"" }`,
  'asks:',
  '  deadline: { taste: 3d, authority: 1d, unblock: 2d, exception: 2d, choice: 2d, definition: 4h }',
  '  default: { taste: recommended, authority: "no", unblock: stay-blocked, exception: no-change, choice: recommended, definition: leave-out }',
  '  fallback: [change-owner]', '',
].join('\n');

const listedOnDone = (dir: string): string[] => (/^\s+checks:\s*\[([^\]\n]*)\]/m.exec(readFileSync(join(dir, SPEC_FILE), 'utf8'))?.[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean);

function discountedCartOnMain(home: string): string {
  const dir = join(dirname(home), 'cart');
  mkdirSync(join(dir, '.deepbuild', 'checks'), { recursive: true });
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'cart.js'), DISCOUNTED);
  writeFileSync(join(dir, '.deepbuild', 'checks', `${CHECK}.sh`), `#!/bin/sh\nnode -e "const t = require('./src/cart.js').total([100], 0.1); if (t !== 90) { console.error('${CHECK_SAYS}, got ' + t); process.exit(1); }"\n`);
  writeFileSync(join(dir, SPEC_FILE), spec([CHECK, DROPPED]));
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'the cart with its discount']);
  trust(home, dir);
  return dir;
}

async function approveWithoutStyle(hub: Hub, home: string, dir: string): Promise<void> {
  const words = `stop checking ${DROPPED} in ${basename(dir)}`;
  const proposed = await control(hub, (conn) => conn.call('box.say', { words, repo: dir }, 120_000));
  const before = (await events(home)).at(-1)?.log_pos ?? 0;
  await answer(home, String(proposed.ask), 'apply');
  await waitFor(() => !listedOnDone(dir).includes(DROPPED), 120_000, `${SPEC_FILE} without ${DROPPED} after ${String(proposed.ask)}'s answer`);
  git(dir, ['commit', '-q', '-am', `stop checking ${DROPPED}`]);
  await waitFor(async () => (await events(home)).find((e) => e.kind === 'decision.created' && e.writer === 'core' && e.log_pos > before), 30_000, `the core's approval of ${dir}'s spec`);
}

const intoTheAgent = (host: Host, agent: Fake): Line[] => host.callsOf(agent).filter((c) => c.call === 'send' || c.call === 'respondToPermission');

const shown = (c: Line): string => JSON.stringify({ call: c.call, status: c.status, into: c.into, text: String(c.args?.text ?? JSON.stringify(c.args)).slice(0, 300) });

function noWordsWhile(host: Host, agent: Fake, reading: string): void {
  const early = intoTheAgent(host, agent);
  expect(early.map(shown), `no words while the agent reads ${reading}${early[0]?.into ? `, yet they were typed into the dialog "${String(early[0].into)}"` : ''}`).toEqual([]);
}

async function failOnABranchHeldUntilIdle(plant?: string): Promise<void> {
  const { home } = makeHome();
  editConfig(home, (config) => { config.asks = ASK_SETTINGS; });
  const dir = discountedCartOnMain(home);
  await approveWithoutStyle(await startHub(home), home, dir);
  const host = await Host.start(home, plant === undefined ? {} : { plant });
  const agent = fakeAgent('copilot', dir);
  const mcp = await deepServer(home, dir, await create(host, agent));
  await turnStarts(host, agent, 'turn-1', 'Tidy the cart module on a branch and claim it done.');
  git(dir, ['checkout', '-q', '-b', 'tidy']);
  writeFileSync(join(dir, 'src', 'cart.js'), FALSE_DONE);
  git(dir, ['commit', '-q', '-am', 'tidy the cart']);
  const claim = await claimDone(mcp, git(dir, ['rev-parse', 'HEAD']));

  agent.snapshot.status = 'initializing';
  const picker = permissionOf(agent, { name: 'select_model', kind: 'question', title: PICKER, input: { options: ['stand-in', 'stand-in-large'] } });
  const trustPrompt = permissionOf(agent, { name: 'trust_folder', kind: 'other', title: TRUST_PROMPT, input: { path: dir } });
  await permissionAsked(host, agent, picker);
  await permissionAsked(host, agent, trustPrompt);
  await turnEnds(host, agent, 'turn-1', { words: 'Done: the cart module is tidied.', status: 'initializing' });

  const verdict = await waitFor(async () => (await events(home)).find((e): e is Ev => e.kind === 'verdict.made' && (e.subject === claim || e.data?.claim === claim)), 180_000, `a verdict on ${claim}`, 500);
  expect(verdict.data.outcome, `the claim's verdict, where ${CHECK} passes on main and fails on tidy: ${said(verdict)}`).toBe('FAIL');
  await sleep(HOLD_MS);
  await host.show(agent);
  await sleep(HOLD_MS);
  noWordsWhile(host, agent, `initializing with "${PICKER}" and "${TRUST_PROMPT}" up`);

  await host.resolve(agent, picker.id, { behavior: 'allow', updatedInput: { model: 'stand-in' } });
  await host.resolve(agent, trustPrompt.id, { behavior: 'allow' });
  await sleep(HOLD_MS);
  noWordsWhile(host, agent, 'initializing with both dialogs closed in paseo\'s app');

  agent.snapshot.status = 'idle';
  await host.show(agent);
  const sent = await within(WORDS_MS, () => intoTheAgent(host, agent)[0]);
  expect(sent, `${CHECK}'s failure sent within ${WORDS_MS} ms of the agent reading idle; the plugin's calls: ${JSON.stringify(host.callsOf(agent)).slice(0, 800)}`).toBeDefined();
  await sleep(HOLD_MS);
  expect(intoTheAgent(host, agent).map((c) => ({ call: c.call, status: c.status, into: c.into, interrupt: c.interrupt, failure: JSON.stringify(c.args ?? {}).includes(CHECK) })), 'the words the agent received: one prompt carrying the failure, into no dialog').toEqual([{ call: 'send', status: 'idle', into: null, interrupt: false, failure: true }]);
}

test(`${AC[14]} a Copilot claim through paseo on a branch, in a repo whose spec you approved, has its FAIL held while the agent reads initializing with a model picker and a folder-trust prompt up, and sent once as a prompt after it reads idle`, async () => {
  await failOnABranchHeldUntilIdle();
}, 420_000);

test(`${AC[14]} twin idle-guess: a plugin that sends on its own idle guess types the FAIL into the picker and fails the criterion, naming the dialog`, async () => {
  await expect(failOnABranchHeldUntilIdle('idle-guess')).rejects.toThrow(`typed into the dialog "${PICKER}"`);
}, 420_000);
