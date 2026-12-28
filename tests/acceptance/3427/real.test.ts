import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { Daemon, NODE, cleanup, jsonIn, until, type Line } from '../3429/daemon.ts';
import { AC, pinned, recordedRun } from './run.ts';

afterEach(cleanup, 120_000);

const AGENT = fileURLToPath(new URL('./fixtures/acp-agent.mjs', import.meta.url));
const OBSERVER = fileURLToPath(new URL('../3429/fixtures/observer/', import.meta.url));
const PROVIDER = 'dh3427-acp';
const HOLDING = 'dh3427-hold: keep working on the header until you are told otherwise.';
const STEER = 'dh3427-steer: make the header blue.';
const lines = (file: string): Line[] => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line) : []);
const did = (cwd: string): Line[] => lines(join(cwd, '.dh3427-agent.jsonl'));
const fired = (cwd: string): Line[] => lines(join(cwd, '.dh3429-hooks.jsonl')).filter((l) => typeof l.hook === 'string');
const turnHooks = (cwd: string): Line[] => fired(cwd).filter((l) => l.hook === 'agent.turn.before' || l.hook === 'agent.turn.after');
const outcomesAt = (cwd: string): string[] => fired(cwd).filter((l) => l.hook === 'agent.turn.after').map((l) => String(l.outcome));
const settled = (cwd: string): boolean => {
  const turns = turnHooks(cwd);
  return turns.length > 0 && turns.filter((l) => l.hook === 'agent.turn.before').length === turns.filter((l) => l.hook === 'agent.turn.after').length;
};
const took = (cwd: string): Line | undefined => did(cwd).find((l) => typeof l.prompt === 'string' && l.prompt === STEER);

async function statusOf(paseo: Daemon, id: string): Promise<string> {
  const got = await paseo.run(['inspect', id, '--json']);
  return got.code === 0 ? String(jsonIn(got.stdout).Status ?? '') : `inspect exited ${got.code}`;
}

it(`${AC.run} on the pinned paseo's real daemon, a scripted ACP agent added as a custom provider is sent a steer while its turn runs, and the corpus holds what paseo did to that turn`, async () => {
  const paseo = await Daemon.start({ [PROVIDER]: { extends: 'acp', label: 'DH3427 scripted ACP agent', command: [NODE, AGENT] } });
  await paseo.install(OBSERVER, 'dh3429-observer');
  const cwd = paseo.folder('steered');

  const started = await paseo.run(['run', '--provider', PROVIDER, '--cwd', cwd, '--no-wait', '--json', HOLDING]);
  if (started.code !== 0) throw Error(`BLOCKED: paseo run with the scripted ACP agent exited ${started.code}: ${started.stdout} ${started.stderr}; daemon ${paseo.output().slice(-800)}`);
  const made = jsonIn(started.stdout);
  const id = String(made.agentId ?? made.id ?? made.agent?.id);
  await until(() => did(cwd).some((l) => l.turn === 1 && l.prompt === HOLDING) && fired(cwd).some((l) => l.hook === 'agent.turn.before'), 120_000, () => `the agent's first turn to run: paseo fired ${fired(cwd).map((l) => l.hook).join(', ') || 'nothing'}, the agent did ${JSON.stringify(did(cwd))}`);
  const before = await statusOf(paseo, id);
  if (before !== 'running') throw Error(`BLOCKED: the steer must go into a running turn, and paseo reads agent ${id} as ${before}; the agent did ${JSON.stringify(did(cwd))}`);

  const steered = await paseo.run(['send', id, '--behavior', 'steer', '--no-wait', '--json', STEER]);
  if (steered.code !== 0) throw Error(`BLOCKED: paseo send --behavior steer exited ${steered.code}: ${steered.stdout} ${steered.stderr}; daemon ${paseo.output().slice(-800)}`);
  await until(async () => took(cwd) !== undefined && settled(cwd) && (await statusOf(paseo, id)) === 'idle', 120_000, () => `the steered agent to settle: paseo fired ${turnHooks(cwd).map((l) => `${String(l.hook)}${l.outcome ? ` ${String(l.outcome)}` : ''}`).join(', ') || 'nothing'}, the agent did ${JSON.stringify(did(cwd))}`);

  const outcomes = outcomesAt(cwd);
  const words = took(cwd)!;
  const ranOn = outcomes.length === 1 && outcomes[0] === 'completed' && words.turn === 1;
  const here = `on this daemon paseo ${pinned()} ${ranOn ? 'let the running turn run on and take the steer' : `ended the running turn (${outcomes[0]}) and ran the steer's words as turn ${String(words.turn)}`}: turn outcomes ${outcomes.join(', ')}; the agent did ${JSON.stringify(did(cwd).map(({ at: _at, ...rest }) => rest))}`;

  const recorded = recordedRun();
  expect(recorded.problems, `${AC.run} what paseo does to a running turn of a custom ACP provider on a steer is recorded for the corpus, as ${recorded.at} (README, The recorded run); ${here}`).toEqual([]);
  expect({ outcomes: recorded.outcomes }, `${AC.run} the run recorded at ${recorded.at} (${recorded.hooks.join(', ')}) says what this daemon does: ${here}`).toEqual({ outcomes });
  if (recorded.ranOn) {
    const entry = (JSON.parse(readFileSync(fileURLToPath(new URL('../../../adapters/paseo.facts.json', import.meta.url)), 'utf8')) as Line).providers?.copilot;
    expect(JSON.stringify(entry ?? {}), `${AC.run} the recorded turn ran on and took the words, so the facts say such an agent steers: Copilot's ACP entry`).toMatch(/steer/i);
  }
}, 900_000);
