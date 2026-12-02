import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const [hooksFile, session, cwd, out] = process.argv.slice(2);
const hooks = JSON.parse(readFileSync(hooksFile, 'utf8')).hooks;
const handed = (event, fields) => {
  const line = hooks[event][0].hooks[0].command;
  const payload = { session_id: session, transcript_path: null, cwd, hook_event_name: event, model: 'gpt-5.3-codex', permission_mode: 'default', ...fields };
  const ran = spawnSync(process.env.ComSpec, ['/C', `"${line}"`], { windowsVerbatimArguments: true, windowsHide: true, cwd, encoding: 'utf8', input: JSON.stringify(payload) });
  return { event, status: ran.status, stderr: ran.stderr };
};
const ran = [handed('SessionStart', { source: 'startup' }), handed('UserPromptSubmit', { prompt: 'Fix the cart total', turn_id: 'turn-1' })];
writeFileSync(out, JSON.stringify({ pid: process.pid, ran }));
setInterval(() => {}, 1000);
