import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, blocked, cleanup, events, makeWorld, requireWindows, startHub, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const TYPED = 'Fix the cart total: it adds a cent to every order';
const NEWEST_COVERED_VERSION = (JSON.parse(readFileSync(join(REPO, 'adapters', 'claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1);

describe('#1355 a Claude Code session on Windows', () => {
  it('#1355 the hub answers each hook while deep-hook waits, reads a prompt you typed as yours, and opens its task', async () => {
    requireWindows();
    const hook = join(REPO, 'target', 'debug', 'deep-hook.exe');
    if (!existsSync(hook)) blocked('target/debug/deep-hook.exe is missing; run cargo build --locked -p deep-hook first');
    const w = makeWorld();
    const hub = await startHub(w);
    const session = randomUUID();
    const transcript = join(w.home, '.claude', 'projects', 'dh1355', `${session}.jsonl`);
    mkdirSync(dirname(transcript), { recursive: true });
    writeFileSync(transcript, '');
    const handed = (event: string, fields: Record<string, unknown>) => spawnSync(hook, ['claude-code', event], { input: JSON.stringify({ session_id: session, transcript_path: transcript, cwd: w.dir, hook_event_name: event, permission_mode: 'default', ...fields }), env: w.env, cwd: w.dir, encoding: 'utf8', windowsHide: true });
    const started = handed('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    const prompt = randomUUID();
    appendFileSync(transcript, `${JSON.stringify({ parentUuid: null, isSidechain: false, promptId: prompt, type: 'user', message: { role: 'user', content: TYPED }, turnPosition: { promptIndex: 0, turnIndex: 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', uuid: randomUUID(), timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: w.dir, sessionId: session, version: NEWEST_COVERED_VERSION, gitBranch: 'main' })}\n`);
    const asked = handed('UserPromptSubmit', { prompt_id: prompt, prompt: TYPED });
    expect([started, asked].map((ran) => tilde(ran.stderr).trim()), 'neither hook was left for the spool: the hub acknowledged each within the hook\'s time').toEqual(['', '']);
    const prompts = async (): Promise<Record<string, unknown>[]> => (await events(hub)).filter((e) => e.kind === 'user.ask').map((e) => e.data);
    let recorded = await prompts();
    for (const deadline = Date.now() + MINUTE; !recorded.length && Date.now() < deadline;) recorded = await prompts();
    expect(recorded.map((ask) => [ask.text, ask.from, (ask.tasks as unknown[]).length]), 'the record holds the prompt once, as a person\'s, with the task it opened').toEqual([[TYPED, 'person', 1]]);
  }, 10 * MINUTE);
});
