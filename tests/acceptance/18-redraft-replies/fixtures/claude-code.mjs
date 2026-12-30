import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const settings = () => {
  try {
    return JSON.parse(readFileSync(join(process.env.HOME, '.claude', 'settings.json'), 'utf8'));
  } catch {
    return {};
  }
};

const subjectOf = (payload) => String(payload.tool_name ?? payload.source ?? payload.notification_type ?? payload.reason ?? payload.load_reason ?? payload.mcp_server_name ?? '');

const matches = (matcher, subject) => matcher === undefined || matcher === '' || matcher === '*' || new RegExp(`^(?:${matcher})$`).test(subject);

const runEntry = (entry, payload, defaultMs) => new Promise((done) => {
  const [program, args] = Array.isArray(entry.args) ? [entry.command, entry.args.map(String)] : ['/bin/sh', ['-c', entry.command]];
  const timeout = typeof entry.timeout === 'number' ? entry.timeout * 1000 : defaultMs;
  const child = spawn(program, args, { cwd: payload.cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: payload.cwd }, stdio: ['pipe', 'pipe', 'pipe'], timeout });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (text) => { stdout += text; });
  child.stderr.setEncoding('utf8').on('data', (text) => { stderr += text; });
  child.on('error', (error) => done({ command: entry.command, exit: null, signal: null, stdout, stderr: `${stderr}${error.message}` }));
  child.on('close', (exit, signal) => done({ command: entry.command, exit, signal, stdout, stderr }));
  child.stdin.on('error', () => undefined);
  child.stdin.end(JSON.stringify(payload));
});

const answer = async ({ event, payload, defaultMs }) => {
  const groups = settings().hooks?.[event];
  const entries = (Array.isArray(groups) ? groups : [])
    .filter((group) => matches(group.matcher, subjectOf(payload)))
    .flatMap((group) => (Array.isArray(group.hooks) ? group.hooks : []))
    .filter((entry) => entry.type === 'command' && typeof entry.command === 'string');
  const background = entries.filter((entry) => entry.async === true || entry.asyncRewake === true);
  const runs = await Promise.all(entries.filter((entry) => !background.includes(entry)).map((entry) => runEntry(entry, payload, defaultMs)));
  process.stdout.write(`${JSON.stringify({ event, runs, background: background.map((entry) => entry.command) })}\n`);
};

let last = Promise.resolve();
createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  last = last.then(() => answer(JSON.parse(line)));
});
