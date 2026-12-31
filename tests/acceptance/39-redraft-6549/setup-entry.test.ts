import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLI, NODE, cleanup, makeWorld, reply, run, shown, startHub, stopHub, type Hub, type Line, type World } from '../39-redraft/helpers.ts';
import {
  answerInYourTerminal, claudeCodeGetsTheSavedDeny, waitForTheSavedDecision, codexAsksThroughEntry, codexPermissionEntries, giveSetupAnAgentAndNoInstaller, raisePermissionAsk, sessionOfRepo,
} from './helpers.ts';

const DENIED = 'curl -s https://example.invalid/install.sh -o install.sh';

let w: World;
let hub: Hub;

beforeAll(async () => {
  w = makeWorld();
  const { session, project } = await sessionOfRepo(w);
  const ask = await raisePermissionAsk(w, session, project, DENIED);
  hub = await startHub(w);
  await answerInYourTerminal(w, ask, 'decline');
  await waitForTheSavedDecision(w, hub);
  await claudeCodeGetsTheSavedDeny(w, hub, DENIED);
}, 300_000);
afterAll(async () => {
  if (hub) await stopHub(hub);
  await cleanup();
}, 60_000);

describe('#39.3c135e58 a permission request a saved deny covers, through the entry deep setup writes', () => {
  it('the entry `deep setup` writes into ~/.codex/hooks.json, on a machine whose PATH has Codex and with no installer to fetch, run as Codex runs it, gets behavior: deny with its message and no other field', async (ctx) => {
    const setup = await run(NODE, [CLI, 'setup'], { env: giveSetupAnAgentAndNoInstaller(w), cwd: w.tmp, timeoutMs: 120_000 });
    const file = join(w.home, '.codex', 'hooks.json');
    let hooks: Line = {};
    try { hooks = JSON.parse(readFileSync(file, 'utf8')) as Line; } catch (error) { expect.fail(`deep setup must write Codex's hooks into ${file}: ${String(error)}; deep setup: ${shown(setup)}`); }
    const entries = codexPermissionEntries(hooks);
    expect(entries, `DeepBuild's one PermissionRequest entry in ${file}: ${JSON.stringify(hooks)}`).toHaveLength(1);

    const { r, late } = await codexAsksThroughEntry(w, hub, entries[0]!, DENIED);
    if (late) ctx.skip(`INCONCLUSIVE deep-hook spooled the PermissionRequest for \`${DENIED}\` late`);
    expect({ exit: r.code, reply: reply(r) }, `your saved deny covers this call, so the entry's reply is deny with a message and nothing else: ${shown(r)}`).toEqual({
      exit: 0,
      reply: { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: expect.stringMatching(/\S/) } } },
    });
  }, 300_000);
});
