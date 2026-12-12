import '../55/env.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { control, startHub, type Hub } from '../27/helpers.ts';
import { ASK_SETTINGS, CHECK, CHECK_SAYS, FALSE_DONE, Host, answer, claimDone, cleanup, create, deepServer, editConfig, events, fakeAgent, git, makeHome, said, trust, turnEnds, turnStarts, waitFor, within, type Ev } from '../55/helpers.ts';

afterEach(cleanup, 120_000);

const SPEC_FILE = join('.deepbuild', 'done.yaml');
const DROPPED = 'style';
const DISCOUNTED = 'exports.total = (prices, off) => prices.reduce((a, b) => a + b, 0) * (1 - off);\n';

const spec = (checks: readonly string[]): string => [
  'claims:', '  done:', `    checks: [${checks.join(', ')}]`,
  'checks:', `  ${CHECK}: { type: command, run: "sh .deepbuild/checks/${CHECK}.sh" }`, `  ${DROPPED}: { type: command, run: "node -e \\"require('./src/cart.js')\\"" }`,
  'asks:',
  '  deadline: { taste: 3d, authority: 1d, unblock: 2d, exception: 2d, choice: 2d, definition: 4h }',
  '  default: { taste: recommended, authority: "no", unblock: stay-blocked, exception: no-change, choice: recommended, definition: leave-out }',
  '  fallback: [change-owner]', '',
].join('\n');

const listedOnDone = (dir: string): string[] => (/^\s+checks:\s*\[([^\]\n]*)\]/m.exec(readFileSync(join(dir, SPEC_FILE), 'utf8'))?.[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean);

function discountedCart(home: string): string {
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

test('a Copilot claim through paseo on a branch that breaks a check passing where the branch left main is FAIL, and the failing case comes back to it', async () => {
  const { home } = makeHome();
  editConfig(home, (config) => { config.asks = ASK_SETTINGS; });
  const dir = discountedCart(home);
  await approveWithoutStyle(await startHub(home), home, dir);
  const host = await Host.start(home);
  const agent = fakeAgent('copilot', dir);
  const mcp = await deepServer(home, dir, await create(host, agent));
  await turnStarts(host, agent, 'turn-1', 'Tidy the cart module on a branch and claim it done.');
  git(dir, ['checkout', '-q', '-b', 'tidy']);
  writeFileSync(join(dir, 'src', 'cart.js'), FALSE_DONE);
  git(dir, ['commit', '-q', '-am', 'tidy the cart']);
  const claim = await claimDone(mcp, git(dir, ['rev-parse', 'HEAD']));
  await turnEnds(host, agent, 'turn-1', { words: 'Done: the cart module is tidied.' });

  const verdict = await waitFor(async () => (await events(home)).find((e): e is Ev => e.kind === 'verdict.made' && (e.subject === claim || e.data?.claim === claim)), 180_000, `a verdict on ${claim}`, 500);
  expect(verdict.data.outcome, `the claim's verdict, where ${CHECK} passes on main and fails on tidy: ${said(verdict)}`).toBe('FAIL');
  const back = await within(60_000, () => host.callsOf(agent, 'send').find((s) => JSON.stringify(s.args ?? {}).includes(CHECK)));
  expect(back, `${CHECK}'s failure sent into the Copilot session; the plugin's calls: ${JSON.stringify(host.callsOf(agent)).slice(0, 800)}`).toBeDefined();
}, 420_000);
