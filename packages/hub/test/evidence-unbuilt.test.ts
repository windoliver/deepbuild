import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hookLine, recorded, reply } from './hub.js';
import { ulid } from '../src/wire.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const BUILD = 'cargo build -p deep-evidence';

function checkoutWithoutEvidence(): string {
  const copy = mkdtempSync(join(tmpdir(), 'deep-unbuilt-'));
  const clone = process.platform === 'darwin' ? ['-cR'] : ['-R', '--reflink=auto'];
  for (const entry of ['package.json', 'node_modules', 'packages', 'adapters', 'contracts', 'packs', 'crates']) execFileSync('/bin/cp', [...clone, join(REPO, entry), join(copy, entry)]);
  mkdirSync(join(copy, 'target', 'debug'), { recursive: true });
  for (const program of ['deep-hook', 'deep-js-list']) copyFileSync(join(REPO, 'target', 'debug', program), join(copy, 'target', 'debug', program));
  return copy;
}

async function hubRunFrom(copy: string, home: string): Promise<ChildProcess> {
  const hub = spawn(process.execPath, [join(copy, 'packages/cli/dist/main.js'), 'hub', 'run'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    hub.stdout!.once('data', resolve);
    hub.once('exit', () => reject(Error('the hub exited before it was ready')));
  });
  return hub;
}

function recordedCommands(home: string, session: string): string[] {
  const db = new DatabaseSync(join(home, '.deepbuild', 'ledger.db'), { readOnly: true });
  try {
    return (db.prepare("SELECT json_extract(data, '$.command') AS c FROM events WHERE session_id = ? AND kind = 'tool.before'").all(session) as { c: string }[]).map((r) => r.c);
  } finally {
    db.close();
  }
}

describe('a hub whose checkout has no deep-evidence built', () => {
  let copy: string;
  let home: string;
  let hub: ChildProcess;
  const preToolUse = (session: string, command: string, payload: Record<string, unknown> = {}) =>
    reply(join(home, '.deepbuild', 'hub.sock'), hookLine(ulid(Date.now()), 'PreToolUse', { session_id: session, cwd: home, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: `toolu_${session}`, ...payload }));

  beforeAll(async () => {
    copy = checkoutWithoutEvidence();
    home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-unbuilt-home-')));
    mkdirSync(join(home, '.deepbuild'), { recursive: true });
    hub = await hubRunFrom(copy, home);
  }, 120_000);

  afterAll(async () => {
    if (hub && hub.exitCode === null && hub.signalCode === null) {
      hub.kill('SIGTERM');
      await new Promise((resolve) => hub.once('exit', resolve));
    }
    rmSync(copy, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });

  it('holds deep-hook but no deep-evidence in its copy', () => {
    expect(readdirSync(join(copy, 'target', 'debug')).sort()).toEqual(['deep-hook', 'deep-js-list']);
    expect(existsSync(join(copy, 'packages', 'evidence', 'dist', 'deep-evidence'))).toBe(false);
  });

  it('blocks a gh pr create whose body it cannot scrub to check, naming the build', async () => {
    const answer = await preToolUse('pr', 'gh pr create --title t --body "Closes #12"');
    expect(answer.exit).toBe(2);
    expect(answer.stderr).toBe(`DeepBuild blocked this: deep-evidence isn't built, so this pull request command couldn't be scrubbed and its body's Closes line can't be checked; run ${BUILD}\n`);
  });

  it('only watches a gh pr create from a session past its facts', async () => {
    const transcript = join(home, 'past.jsonl');
    writeFileSync(transcript, `${JSON.stringify({ type: 'user', version: '2.1.400' })}\n`);
    const answer = await preToolUse('past', 'gh pr create --title t --body "Closes #12"', { transcript_path: transcript });
    expect(answer.exit).toBe(0);
    expect(answer.stderr).not.toContain(BUILD);
  });

  it('answers any other shell call and records its command withheld, never raw', async () => {
    const answer = await preToolUse('echo', 'echo secret-word-here');
    expect(answer.exit).toBe(0);
    expect(answer.stderr).not.toContain(BUILD);
    expect(await recorded(join(home, '.deepbuild'), 'echo', 'tool.before', 1)).toBe(1);
    const commands = recordedCommands(home, 'echo');
    expect(commands[0]).toContain(BUILD);
    expect(commands[0]).not.toContain('secret-word-here');
  });
}, 120_000);
