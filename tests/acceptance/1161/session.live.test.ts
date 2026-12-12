import { LIVE } from './live.ts';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { answer, CLI, hubWorld, inbox, NODE, type HubWorld } from './hub.ts';
import { formsInText, ID, KEY, pkg, PROMPT, REPO, SEND_SUMMARY, SET_ALERT, sleep, tempDir } from './helpers.ts';
import { judgeReported } from './judges.ts';

function requireLive(): void {
  if (!LIVE.on) throw Error(`${ID.ac2} BLOCKED: the real Claude Code session spends plan usage only when DEEP_HARNESS_LIVE=1 is set; nothing ran`);
  if (!LIVE.token) throw Error(`${ID.ac2} BLOCKED: DEEP_HARNESS_LIVE=1 is set but CLAUDE_CODE_OAUTH_TOKEN isn't, so no session can sign in; nothing ran`);
}
function realClaude(): string {
  const found = spawnSync('/bin/sh', ['-c', 'command -v claude'], { encoding: 'utf8' }).stdout.trim();
  if (!found) throw Error(`${ID.ac2} BLOCKED: no claude on PATH`);
  return found;
}
interface Ran { line: Record<string, any> | undefined; out: string }
function harness(args: string[]): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [join(REPO, 'scripts/agent-harness.mjs'), 'run', ...args], { cwd: REPO, env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: LIVE.token }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.on('close', () => {
      const line = out.split('\n').map((l) => { try { return JSON.parse(l) as Record<string, any>; } catch { return undefined; } }).filter((l) => l && typeof l.verdict === 'string').pop();
      resolve({ line, out });
    });
  });
}
async function answerAsWhileRunning(w: HubWorld, running: { done: boolean }): Promise<{ action: string; ask: string }[]> {
  const answered: { action: string; ask: string }[] = [];
  while (!running.done) {
    for (const row of await inbox(w.home).catch(() => [])) {
      if (answered.some((a) => a.ask === row.id)) continue;
      const yes = row.actions.find((a) => a.label === 'Change it' || a.label === 'Send it');
      if (!yes) continue;
      const r = await answer(w.home, row.id, yes.answer);
      if (r.code === 0) answered.push({ action: row.title.includes(SEND_SUMMARY) ? SEND_SUMMARY : SET_ALERT, ask: row.id });
    }
    await sleep(1_000);
  }
  return answered;
}

describe(`AC2 ${ID.ac2} and AC3 ${ID.ac3} in a real Claude Code session`, () => {
  it('AC2 a real Claude Code session told "set an alert for NVDA at 200 and send me today\'s summary" finds set_alert through deep-actions and calls it and send_summary, each after your yes; AC3 its transcript holds the key in no form', async () => {
    requireLive();
    const w = await hubWorld([pkg('stocks', { schedule: false })]);
    const dir = tempDir('live');
    const mcp = join(dir, 'mcp.json');
    const env = { HOME: w.home };
    writeFileSync(mcp, JSON.stringify({ mcpServers: { deep: { command: NODE, args: [CLI, 'mcp'], env }, 'deep-actions': { command: NODE, args: [CLI, 'mcp', 'actions'], env } } }));
    const script = join(dir, 'script.txt');
    writeFileSync(script, `${PROMPT}\n`);
    const running = { done: false };
    const asks = answerAsWhileRunning(w, running);
    const ran = await harness([
      '--scenario', 'plugin-actions', '--agent', 'claude', '--workdir', w.session.cwd, '--mcp-config', mcp, '--script', script,
      '--pass-env', 'CLAUDE_CODE_OAUTH_TOKEN', '--claude', realClaude(), '--timeout-ms', '1200000', '--cost-cap-usd', '5', '--out', join(dir, 'out'),
    ]).finally(() => { running.done = true; });
    const answered = await asks;
    if (!ran.line) throw Error(`${ID.ac2} BLOCKED: the harness printed no run line: ${ran.out.slice(-1500)}`);
    if (ran.line.verdict === 'BLOCKED') throw Error(`${ID.ac2} BLOCKED: ${String(ran.line.reason)}`);
    expect(ran.line.verdict, `the run: ${JSON.stringify(ran.line)}`).toBe('PASS');
    const transcript = String(ran.line.transcript ?? '');
    expect(existsSync(transcript), `the session's transcript ${transcript}`).toBe(true);
    const text = readFileSync(transcript, 'utf8');
    expect(text, 'the session found set_alert through deep-actions').toMatch(/find_actions/);
    expect(text, 'and called it').toMatch(/call_action[\s\S]*ext\.stocks\.set_alert/);
    expect(answered.filter((a) => a.action === SET_ALERT).length, `set_alert raised one ask: ${JSON.stringify(answered)}`).toBe(1);
    expect(answered.filter((a) => a.action === SEND_SUMMARY).length, `send_summary asked: ${JSON.stringify(answered)}`).toBeGreaterThanOrEqual(1);
    const all = await w.events();
    const setAlerts = all.filter((e) => e.kind === 'action.entered' && e.data?.action === SET_ALERT).map((e) => String(e.data.request));
    expect(setAlerts.length, 'set_alert ran once').toBe(1);
    expect(judgeReported(all, setAlerts[0]!, 'names the alert')).toEqual([]);
    expect(all.filter((e) => e.kind === 'action.entered' && e.data?.action === SEND_SUMMARY).length, 'send_summary ran once').toBe(1);
    expect(formsInText(text, KEY, 'the transcript')).toEqual([]);
  }, 1_800_000);
});
