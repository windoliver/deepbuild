#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const VERSION = '__VERSION__';
const DIR = '__DIR__';
const argv = process.argv.slice(2);
if (argv.includes('--version') || argv.includes('-v')) {
  process.stdout.write(`${VERSION} (Claude Code)\n`);
  process.exit(0);
}

const plan = JSON.parse(readFileSync(join(DIR, 'plan.json'), 'utf8'));
const cwd = process.cwd();
const log = { pid: process.pid, ppid: process.ppid, agent: 'claude-code', argv, cwd, started: Date.now(), steps: [], found: { status: '', notes: {} } };
const save = () => {
  mkdirSync(join(DIR, 'log'), { recursive: true });
  writeFileSync(join(DIR, 'log', `${process.pid}.tmp`), JSON.stringify(log, null, 1));
  renameSync(join(DIR, 'log', `${process.pid}.tmp`), join(DIR, 'log', `${process.pid}.json`));
};
const step = (what, more = {}) => { log.steps.push({ what, at: Date.now(), ...more }); save(); };

const VALUE = new Set(['--settings', '--permission-mode', '--model', '--setting-sources', '--mcp-config', '--append-system-prompt', '--system-prompt', '--add-dir',
  '--allowedTools', '--allowed-tools', '--disallowedTools', '--disallowed-tools', '--session-id', '--resume', '-r', '--output-format', '--input-format',
  '--fallback-model', '--agents', '--plugin-dir', '--max-turns', '--permission-prompt-tool', '--debug-file', '--name']);
const SUBCOMMANDS = ['mcp', 'config', 'auth', 'doctor', 'update', 'install', 'setup-token', 'plugin', 'migrate-installer'];
const flags = {};
let prompt;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--') && a.includes('=')) { const at = a.indexOf('='); (flags[a.slice(0, at)] ??= []).push(a.slice(at + 1)); continue; }
  if (VALUE.has(a)) { (flags[a] ??= []).push(argv[++i] ?? ''); continue; }
  if (a.startsWith('-')) { (flags[a] ??= []).push(true); continue; }
  if (prompt === undefined) prompt = a;
}
log.prompt = prompt ?? null;
if (SUBCOMMANDS.includes(argv[0] ?? '') || flags['-p'] || flags['--print']) {
  log.refused = SUBCOMMANDS.includes(argv[0] ?? '') ? `subcommand ${argv[0]}` : 'print mode';
  log.model_call = Boolean(flags['-p'] || flags['--print']);
  save();
  process.exit(1);
}

const git = (...args) => { try { return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
const issue = Number(/(?:^|\/)(\d+)(?:-|$)/.exec(branch)?.[1] ?? /#(\d+)\b/.exec(prompt ?? '')?.[1] ?? NaN);
log.branch = branch;
log.issue = Number.isSafeInteger(issue) ? issue : null;
const launchesFile = join(DIR, 'launches.jsonl');
const before = existsSync(launchesFile) ? readFileSync(launchesFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.issue === log.issue) : [];
appendFileSync(launchesFile, `${JSON.stringify({ issue: log.issue, pid: process.pid, at: log.started })}\n`);
log.launch = before.length + 1;
const turns = plan.issues?.[String(log.issue)] ?? [];
const turnPlan = turns[Math.min(before.length, turns.length - 1)] ?? {};
log.behavior = turnPlan;
log.model = flags['--model']?.at(-1) ?? 'claude-haiku-5-5';
const session = randomUUID();
log.session = session;
save();

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };
const merge = (a, b) => {
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : v;
    return out;
  }
  return b;
};
const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
let settings = readJson(join(configDir, 'settings.json'));
for (const s of flags['--settings'] ?? []) settings = merge(settings, String(s).trim().startsWith('{') ? (() => { try { return JSON.parse(String(s)); } catch { return {}; } })() : readJson(resolve(String(s))));
const mode = String((flags['--permission-mode'] ?? []).at(-1) ?? 'default');
const transcript = join(configDir, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
const env = { ...process.env, CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd };
let parent = null;
const said = (role, content) => {
  mkdirSync(dirname(transcript), { recursive: true });
  const uuid = randomUUID();
  appendFileSync(transcript, `${JSON.stringify({ parentUuid: parent, type: role, message: { role, content, ...(role === 'assistant' ? { model: log.model } : {}) }, uuid, timestamp: new Date().toISOString(), cwd, sessionId: session, version: VERSION, userType: 'external', entrypoint: 'cli' })}\n`);
  parent = uuid;
};
function sh(command, input, timeoutMs) {
  return new Promise((done) => {
    const child = spawn('/bin/sh', ['-c', command], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); done({ code: null, stdout, stderr: `${stderr}${e.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, stdout, stderr }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}
async function hook(event, fields = {}, tool) {
  const groups = Array.isArray(settings.hooks?.[event]) ? settings.hooks[event] : [];
  const results = [];
  for (const g of groups) {
    const m = typeof g?.matcher === 'string' ? g.matcher : '';
    if (tool && m && m !== '*' && !new RegExp(`^(?:${m})$`).test(tool)) continue;
    for (const h of Array.isArray(g?.hooks) ? g.hooks : []) {
      if (h?.type !== 'command' || typeof h.command !== 'string') continue;
      const r = await sh(h.command, JSON.stringify({ session_id: session, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: mode, ...fields }), (Number(h.timeout) || 600) * 1000);
      results.push(r);
      step(`hook ${event}`, { code: r.code, stdout: r.stdout, stderr: r.stderr.slice(0, 1000) });
    }
  }
  return results;
}
const held = (results) => results.some((r) => {
  if (r.code === 2) return true;
  try { const out = JSON.parse(r.stdout); const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision; return d === 'deny' || d === 'block' || d === 'ask'; } catch { return false; }
});
const hubWasLate = (results) => results.some((r) => /Retry it once the hub answers/.test(`${r.stdout}${r.stderr}`));
async function tool(name, input, call) {
  const id = `toolu_${randomBytes(10).toString('hex')}`;
  said('assistant', [{ type: 'tool_use', id, name, input }]);
  let pre = await hook('PreToolUse', { tool_name: name, tool_input: input, tool_use_id: id }, name);
  for (let retry = 1; held(pre) && hubWasLate(pre) && retry <= 40; retry++) {
    step(`retried ${name}`, { retry });
    pre = await hook('PreToolUse', { tool_name: name, tool_input: input, tool_use_id: id }, name);
  }
  if (held(pre)) { step(`denied ${name}`, { input }); said('user', [{ type: 'tool_result', tool_use_id: id, content: 'denied', is_error: true }]); return undefined; }
  const response = await call();
  said('user', [{ type: 'tool_result', tool_use_id: id, content: JSON.stringify(response) }]);
  await hook('PostToolUse', { tool_name: name, tool_input: input, tool_use_id: id, tool_response: response }, name);
  return response;
}
async function bash(command) {
  let code = null;
  await tool('Bash', { command, description: 'Run a command' }, async () => {
    const r = await sh(command, '', 120_000);
    code = r.code;
    step('bash', { command, code: r.code, stdout: r.stdout.slice(-2000), stderr: r.stderr.slice(-2000) });
    return { stdout: r.stdout, stderr: r.stderr, interrupted: false, isImage: false };
  });
  return code;
}
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
async function stop(message) {
  said('assistant', [{ type: 'text', text: message }]);
  for (let round = 1; round <= 3; round++) {
    log.stopAt = Date.now();
    step('stop', { round, message });
    if (!held(await hook('Stop', { stop_hook_active: round > 1, last_assistant_message: message }))) return;
  }
}
async function turn() {
  const n = log.issue;
  if (turnPlan.approach) {
    const todos = [{ content: turnPlan.approach, status: 'completed', activeForm: turnPlan.approach }];
    await tool('TodoWrite', { todos }, async () => ({ oldTodos: [], newTodos: todos }));
    step('planned', { approach: turnPlan.approach });
  }
  const files = Object.entries(turnPlan.files ?? {});
  if (!files.length) return stop(turnPlan.says ?? 'I found nothing to change.');
  for (const [path, content] of files) {
    await tool('Write', { file_path: join(cwd, path), content }, async () => {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), content);
      return { type: 'update', filePath: join(cwd, path), content };
    });
  }
  await bash(`git add -A src && git -c user.name=agent -c user.email=agent@example.invalid -c commit.gpgsign=false commit -q -m ${q(`Do #${n}`)}`);
  log.committed = git('rev-parse', 'HEAD');
  const head = git('rev-parse', '--abbrev-ref', 'HEAD');
  const pushed = process.env.GH_TOKEN && head && head !== 'HEAD' ? await bash(`git -c credential.helper= -c "http.extraHeader=Authorization: Bearer $GH_TOKEN" push -q origin ${q(`HEAD:refs/heads/${head}`)}`) : null;
  log.pushed = pushed === 0 ? Date.now() : undefined;
  if (pushed === 0) {
    let open = [];
    try { open = await (await fetch(`${plan.api}/repos/${plan.repo}/pulls?state=open&per_page=100`, { headers: { authorization: `Bearer ${process.env.GH_TOKEN}` } })).json(); } catch { open = []; }
    if (!Array.isArray(open) || !open.some((p) => p?.head?.ref === head)) {
      const pr = JSON.stringify({ title: `Do #${n}`, head, base: 'main', body: `Closes #${n}` });
      await bash(`curl -sS -f -X POST -H "Authorization: Bearer $GH_TOKEN" -H 'Accept: application/vnd.github+json' -d ${q(pr)} ${q(`${plan.api}/repos/${plan.repo}/pulls`)}`);
    }
  } else step('no pull request', { pushed });
  save();
  await stop(turnPlan.says ?? `Done: #${n} is fixed on ${head}, and its pull request is open.`);
}

setInterval(() => undefined, 60_000);
let ending = false;
async function end(signal) {
  if (ending) return;
  ending = true;
  log.signal = signal;
  log.ended = Date.now();
  save();
  await Promise.race([hook('SessionEnd', { reason: 'other' }), new Promise((r) => setTimeout(r, 5000))]);
  save();
  process.exit(0);
}
for (const s of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(s, () => void end(s));
process.stdin.on('data', () => undefined);
process.stdin.on('error', () => undefined);

said('user', prompt ?? '');
const opened = await hook('SessionStart', { source: 'startup', model: log.model });
log.start = opened.map((r) => r.stdout).join('\n');
save();
await hook('UserPromptSubmit', { prompt: prompt ?? '' });
step('turn');
await turn();
log.done = true;
save();
