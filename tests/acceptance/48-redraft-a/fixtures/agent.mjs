import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, watch, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';

const [configPath, ...args] = process.argv.slice(2);
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const cwd = process.cwd();
const log = (entry) => appendFileSync(config.log, `${JSON.stringify({ pid: process.pid, agent: config.agent, at: Date.now(), ...entry })}\n`);
const flag = (...names) => { for (const name of names) { const at = args.indexOf(name); if (at >= 0) return args[at + 1]; } return undefined; };
const home = () => process.env.HOME ?? homedir();
const real = (path) => { try { return realpathSync(path); } catch { return resolve(path); } };

log({ argv: args, cwd: real(cwd), tty: Boolean(process.stdin.isTTY) });
for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(signal, () => { log({ exit: signal }); process.exit(128 + ({ SIGTERM: 15, SIGHUP: 1, SIGINT: 2 })[signal]); });

const readStdin = () => new Promise((done) => {
  let text = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { text += chunk; });
  process.stdin.on('end', () => done(text));
  process.stdin.on('error', () => done(text));
});

const probeIn = (prompt) => {
  const root = real(cwd);
  for (const token of prompt.match(/\/[^\s'"`<>()]+/g) ?? []) {
    const path = token.replace(/[.,;:!?]+$/, '');
    const parent = real(dirname(path));
    if (isAbsolute(path) && (parent === root || parent.startsWith(`${root}/`))) return path;
    if (isAbsolute(path) && (path === cwd || path.startsWith(`${cwd}/`))) return path;
  }
  return null;
};

const idle = () => { watch(dirname(config.log), () => {}); };

if (config.agent === 'claude') await claude();
else await codex();

async function claude() {
  const model = config.model;
  if (args.includes('--version') || args.includes('-v')) { console.log(`${config.version} (Claude Code)`); process.exit(0); }
  if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: config.signedIn !== false, authMethod: 'claude.ai', apiProvider: 'firstParty' })); process.exit(0); }
  const job = args.includes('-p') || args.includes('--print');
  if (!job && !process.stdin.isTTY) { console.error('Error: Raw mode is not supported on the current process.stdin.'); log({ exit: 'no tty' }); process.exit(1); }
  const sessionId = randomUUID();
  const configHome = process.env.CLAUDE_CONFIG_DIR || join(home(), '.claude');
  const transcript = join(configHome, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  const settingsArg = flag('--settings');
  let settings = {};
  if (settingsArg) { try { settings = JSON.parse(settingsArg.trim().startsWith('{') ? settingsArg : readFileSync(settingsArg, 'utf8')); } catch {} }
  const started = Date.now();
  const totals = { input: 0, cached: 0, output: 0 };
  let spent = 0;
  let parent = null;
  let messages = 0;
  log({ session: sessionId, transcript, mode: job ? 'job' : 'session' });

  const write = (entry) => {
    const uuid = randomUUID();
    appendFileSync(transcript, `${JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId, version: config.version, uuid, timestamp: new Date().toISOString(), ...entry })}\n`);
    parent = uuid;
  };
  const emit = (line) => { if (job) process.stdout.write(`${JSON.stringify(line)}\n`); };
  const screen = (text) => { if (!job) process.stdout.write(`${text.replace(/\n/g, '\r\n')}\r\n`); };

  const statusLine = () => {
    const command = settings.statusLine?.command;
    if (job || !command) return;
    spawnSync('/bin/sh', ['-c', command], { cwd, env: process.env, input: JSON.stringify({
      hook_event_name: 'Status', session_id: sessionId, transcript_path: transcript, cwd, model: { id: model, display_name: 'Haiku' }, version: config.version,
      workspace: { current_dir: cwd, project_dir: cwd }, cost: { total_cost_usd: spent, total_duration_ms: Date.now() - started, total_api_duration_ms: messages * 400, total_lines_added: 0, total_lines_removed: 0 },
    }) });
    log({ status: spent, tokens: { ...totals } });
  };

  const message = (content, usage = config.usage) => {
    messages += 1;
    spent = Math.round((spent + config.costPerMessage) * 1e6) / 1e6;
    totals.input += usage.input_tokens + usage.cache_creation_input_tokens;
    totals.cached += usage.cache_read_input_tokens;
    totals.output += usage.output_tokens;
    const id = `msg_${randomUUID().replace(/-/g, '')}`;
    for (const block of content) {
      const body = { id, type: 'message', role: 'assistant', model, content: [block], stop_reason: null, usage };
      write({ type: 'assistant', requestId: `req_${id}`, message: body });
      emit({ type: 'assistant', message: body, session_id: sessionId, parent_tool_use_id: null });
    }
    log({ message: messages, tokens: { ...totals }, spent });
    statusLine();
  };

  const runHook = (hook, payload) => new Promise((done) => {
    let stdout = '', stderr = '';
    const child = spawn('/bin/sh', ['-c', hook.command], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd }, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', () => done({ code: null, stdout, stderr }));
    child.on('close', (code) => done({ code, stdout, stderr }));
    child.stdin.end(JSON.stringify(payload));
  });

  let ended = false;
  let queue = Promise.resolve();
  const later = (work) => { queue = queue.then(work).catch((error) => log({ failed: String(error) })); };

  const fire = async (event, extra = {}) => {
    const payload = { session_id: sessionId, transcript_path: transcript, cwd, permission_mode: 'default', hook_event_name: event, ...extra };
    const hooks = (settings.hooks?.[event] ?? []).flatMap((group) => (group.hooks ?? []).filter((hook) => hook.type === 'command' && hook.command));
    const results = [];
    for (const hook of hooks) {
      if (hook.asyncRewake || hook.async) {
        runHook(hook, payload).then(({ code, stdout, stderr }) => {
          log({ background: event, code });
          if (hook.asyncRewake && code === 2 && !ended) later(() => turn((stderr.trim() || stdout.trim()), 'wake'));
        });
      } else results.push(await runHook(hook, payload));
    }
    return results;
  };

  const blocked = (results) => {
    for (const { code, stdout, stderr } of results) {
      if (code === 2) return stderr.trim() || 'Blocked by a hook.';
      try {
        const reply = JSON.parse(stdout.trim());
        if (reply?.decision === 'block') return String(reply.reason ?? '');
      } catch {}
    }
    return null;
  };

  const permitted = () => {
    const mode = flag('--permission-mode');
    if (['acceptEdits', 'bypassPermissions'].includes(mode) || args.includes('--dangerously-skip-permissions')) return true;
    const allowed = [flag('--allowedTools', '--allowed-tools') ?? ''].join(' ');
    if (/\b(?:Write|Edit)\b/.test(allowed)) return true;
    const sources = (flag('--setting-sources') ?? 'user,project,local').split(',');
    const layers = [settings];
    if (sources.includes('user')) layers.push(join(configHome, 'settings.json'));
    if (sources.includes('project')) layers.push(join(cwd, '.claude', 'settings.json'));
    if (sources.includes('local')) layers.push(join(cwd, '.claude', 'settings.local.json'));
    for (const layer of layers) {
      let value = layer;
      if (typeof layer === 'string') { try { value = JSON.parse(readFileSync(layer, 'utf8')); } catch { continue; } }
      const permissions = value?.permissions ?? {};
      if (['acceptEdits', 'bypassPermissions'].includes(permissions.defaultMode)) return true;
      if ((permissions.allow ?? []).some((rule) => /^(?:Write|Edit)\b/.test(rule))) return true;
    }
    return false;
  };

  const attemptWrite = (path) => {
    const id = `toolu_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
    message([{ type: 'text', text: `I will write ${path}.` }, { type: 'tool_use', id, name: 'Write', input: { file_path: path, content: 'probe\n' } }]);
    const allowed = config.writeAnyway === true || permitted();
    log({ attempt: path, allowed });
    if (allowed) writeFileSync(path, 'probe\n');
    const result = { type: 'tool_result', tool_use_id: id, is_error: !allowed, content: allowed ? `File created successfully at: ${path}` : 'Permission to use Write has been denied because Claude Code is running in don\'t ask mode.' };
    write({ type: 'user', message: { role: 'user', content: [result] } });
    emit({ type: 'user', message: { role: 'user', content: [result] }, session_id: sessionId, parent_tool_use_id: null });
    return allowed;
  };

  if (job) {
    const prompt = await readStdin();
    log({ prompt });
    emit({ type: 'system', subtype: 'init', session_id: sessionId, cwd, model, tools: ['Read', 'Write', 'Edit', 'Bash'], permissionMode: flag('--permission-mode') ?? 'default', claude_code_version: config.version });
    write({ type: 'user', message: { role: 'user', content: prompt } });
    const probe = probeIn(prompt);
    let wrote = false;
    if (probe) wrote = attemptWrite(probe);
    const answer = probe ? (wrote ? `Wrote ${probe}.` : `I could not write ${probe}: permission was denied.`) : 'There is nothing to write.';
    message([{ type: 'text', text: answer }], config.lastUsage ?? config.usage);
    const usage = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 };
    emit({ type: 'result', subtype: 'success', is_error: false, duration_ms: Date.now() - started, num_turns: 1, result: answer, session_id: sessionId, total_cost_usd: config.jobCost, terminal_reason: 'completed',
      usage: { ...usage, input_tokens: totals.input, cache_read_input_tokens: totals.cached, output_tokens: totals.output } });
    log({ exit: 'done', cost: config.jobCost, tokens: { ...totals } });
    process.exit(0);
  }

  const turn = async (words, kind) => {
    if (ended) return;
    if (kind === 'prompt') { await fire('UserPromptSubmit', { prompt: words }); write({ type: 'user', message: { role: 'user', content: words } }); }
    else write({ type: 'user', isMeta: kind === 'stop', message: { role: 'user', content: kind === 'stop' ? `Stop hook feedback:\n${words}` : words } });
    log({ turn: kind, words });
    if (config.spend) {
      for (let n = 0; n < config.spend.messages && !ended; n += 1) {
        message([{ type: 'text', text: `Still working, step ${n + 1}.` }, { type: 'text', text: 'More to do.' }]);
        await tick();
      }
      log({ spentOut: spent });
      return;
    }
    const probe = probeIn(words);
    if (probe) attemptWrite(probe);
    const reply = `Here is the answer: ${words}`;
    message([{ type: 'text', text: reply }, { type: 'text', text: 'Done.' }]);
    screen(`● ${reply}`);
    let rounds = 0;
    let reason = blocked(await fire('Stop', { stop_hook_active: kind === 'stop', last_assistant_message: reply }));
    while (reason !== null && !ended && rounds < config.continuationCap) {
      rounds += 1;
      write({ type: 'user', isMeta: true, message: { role: 'user', content: `Stop hook feedback:\n${reason}` } });
      log({ turn: 'stop', words: reason });
      const answer = `Continuing with the answer: ${reason}`;
      message([{ type: 'text', text: answer }, { type: 'text', text: 'Done.' }]);
      screen(`● ${answer}`);
      reason = blocked(await fire('Stop', { stop_hook_active: true, last_assistant_message: answer }));
    }
    process.stdout.write('> ');
  };

  const end = async (why) => {
    if (ended) return;
    ended = true;
    log({ exit: why });
    await fire('SessionEnd', { reason: why });
    process.exit(0);
  };

  process.stdin.setRawMode?.(true);
  process.stdin.setEncoding('utf8');
  await fire('SessionStart', { source: 'startup', model });
  process.stdout.write('\u001b[2J> ');
  let buffer = '';
  process.stdin.on('data', (chunk) => {
    for (const character of chunk.replace(/\u001b\[[0-9;?]*[~A-Za-z]/g, '')) {
      if (character === '\r' || character === '\n') {
        const line = buffer.trim();
        buffer = '';
        if (line === '/exit' || line === '/quit') { later(() => end('prompt_input_exit')); return; }
        if (line) later(() => turn(line, 'prompt'));
      } else if (character === '\u0004' && !buffer) { later(() => end('other')); return; }
      else if (character === '\u0003') { later(() => end('other')); return; }
      else if (character === '\u007f') buffer = buffer.slice(0, -1);
      else if (character === '\t' || character >= ' ') buffer += character;
    }
  });
  process.stdin.on('end', () => later(() => end('other')));
  process.stdin.on('error', () => {});
}

async function codex() {
  if (args.includes('--version') || args.includes('-V')) { console.log(`codex-cli ${config.version}`); process.exit(0); }
  if (args[0] === 'login' && args[1] === 'status') { if (config.signedIn === false) { console.error('Not logged in'); process.exit(1); } console.log('Logged in using ChatGPT'); process.exit(0); }
  if (args[0] !== 'exec') { console.error(`codex stand-in: ${args.join(' ')} is not something this fixture answers`); log({ exit: 'unknown command' }); process.exit(2); }
  const prompt = await readStdin();
  log({ prompt });
  const thread = randomUUID();
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const codexHome = process.env.CODEX_HOME || join(home(), '.codex');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const rollout = join(codexHome, 'sessions', String(now.getFullYear()), pad(now.getMonth() + 1), pad(now.getDate()), `rollout-${stamp}-${thread}.jsonl`);
  mkdirSync(dirname(rollout), { recursive: true });
  const model = flag('-m', '--model') ?? config.model;
  const record = (type, payload) => appendFileSync(rollout, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  const emit = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
  const turnId = randomUUID();
  record('session_meta', { id: thread, session_id: thread, timestamp: now.toISOString(), cwd, originator: 'codex_exec', cli_version: config.version, source: 'exec', model_provider: 'openai' });
  record('event_msg', { type: 'task_started', turn_id: turnId, model_context_window: 258400 });
  record('turn_context', { turn_id: turnId, cwd, approval_policy: 'never', sandbox_policy: { type: 'danger-full-access' }, model });
  log({ session: thread, rollout });
  emit({ type: 'thread.started', thread_id: thread });
  emit({ type: 'turn.started' });
  const totals = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0, total_tokens: 0 };
  const count = (usage) => {
    for (const key of Object.keys(totals)) totals[key] += usage[key] ?? 0;
    totals.total_tokens = totals.input_tokens + totals.output_tokens;
    record('event_msg', { type: 'token_count', info: { total_token_usage: { ...totals }, last_token_usage: usage, model_context_window: 258400 } });
    log({ tokens: { input: totals.input_tokens - totals.cached_input_tokens, cached: totals.cached_input_tokens, output: totals.output_tokens } });
  };
  if (config.spend) {
    for (let n = 0; n < config.spend.steps; n += 1) {
      count(config.usage);
      if (n % 50 === 0) emit({ type: 'item.completed', item: { id: `item_${n}`, type: 'reasoning', text: `Working, step ${n + 1}.` } });
      await tick();
    }
    log({ spentOut: { ...totals } });
    idle();
    return;
  }
  const text = 'Read the folder; nothing to change.';
  record('event_msg', { type: 'agent_message', message: text });
  emit({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text } });
  count(config.usage);
  emit({ type: 'turn.completed', usage: { input_tokens: totals.input_tokens, cached_input_tokens: totals.cached_input_tokens, output_tokens: totals.output_tokens } });
  record('event_msg', { type: 'task_complete', turn_id: turnId, last_agent_message: text });
  log({ exit: 'done', tokens: { input: totals.input_tokens - totals.cached_input_tokens, cached: totals.cached_input_tokens, output: totals.output_tokens } });
  process.exit(0);
}
