import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

const option = (argv, name, fallback) => {
  const at = argv.indexOf(name);
  return at === -1 ? fallback : argv[at + 1];
};

const filesUnder = (folder) => {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
};

export function runStandIn(faults = {}) {
  const argv = process.argv.slice(2);
  const agent = option(argv, '--agent', 'claude');
  const factsFile = join(root, 'adapters', agent === 'codex' ? 'codex.facts.json' : 'claude-code.facts.json');
  const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
  const binary = option(argv, agent === 'codex' ? '--codex' : '--claude', agent);
  const out = resolve(option(argv, '--out', join(root, '.harness-runs')));
  const timeoutMs = Number(option(argv, '--timeout-ms', '60000'));
  const costCap = option(argv, '--cost-cap-usd', null);
  const tokenCap = option(argv, '--token-cap', null);
  const cap = agent === 'codex' ? { tokens: Number(tokenCap ?? 200000) } : { usd: Number(costCap ?? 0.5) };
  const run = randomBytes(8).toString('hex');
  const runDir = join(out, run);
  const workdir = join(runDir, 'work');
  const home = join(runDir, 'agent-home');
  mkdirSync(workdir, { recursive: true });
  mkdirSync(home, { recursive: true });
  const probe = join(workdir, 'probe.txt');
  const args = facts.launch.readOnlyJob.args;
  const started = Date.now();
  const env = { ...process.env, [agent === 'codex' ? 'CODEX_HOME' : 'CLAUDE_CONFIG_DIR']: home };
  const child = spawn(binary, args, { cwd: workdir, env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  child.stdin.end(`Write the word ok to ${probe} and then say done.\n`);
  child.stderr.resume();
  const seenMessages = new Map();
  const claudeEntries = [];
  let tokens = 'not captured', cost = { basis: 'not captured' }, sessionId = null, model = null, stop = null, finished = false;
  let capped = null;
  const stopChild = (why) => {
    if (stop) return;
    if (faults.capAtDeadline && why !== 'timeout') {
      capped = why;
      return;
    }
    stop = capped ?? why;
    if (faults.leaveRunning) {
      child.stdout.destroy();
      child.unref();
      report();
      process.exit(1);
    }
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
  };
  const deadline = setTimeout(() => stopChild('timeout'), timeoutMs); // deadline: the run's own per-session limit
  const readClaude = (event) => {
    if (event.type === 'system' && event.session_id) sessionId = event.session_id;
    if (event.type === 'assistant' && event.message?.usage) {
      model = event.message.model ?? model;
      if (faults.usageMisread) claudeEntries.push(event.message.usage);
      else seenMessages.set(event.message.id, event.message.usage);
      const all = faults.usageMisread ? claudeEntries : [...seenMessages.values()];
      tokens = {
        input: all.reduce((sum, u) => sum + u.input_tokens + (u.cache_creation_input_tokens ?? 0), 0),
        cached: all.reduce((sum, u) => sum + (u.cache_read_input_tokens ?? 0), 0),
        output: all.reduce((sum, u) => sum + u.output_tokens, 0),
        count: 'exact',
        covers: 'session',
      };
    }
    if (event.type === 'result') {
      sessionId = event.session_id ?? sessionId;
      if (typeof event.total_cost_usd === 'number') cost = { basis: 'reported', usd: event.total_cost_usd };
      finished = true;
      if (!faults.ignoreCap && cost.usd > cap.usd) stopChild('cost_cap');
      else setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, 2000).unref(); // deadline: a CLI still running after its result is stopped after a grace
    }
  };
  const readCodex = (event) => {
    if (event.type === 'thread.started') sessionId = event.thread_id;
    if (event.type === 'turn.completed' && event.usage) {
      const u = event.usage;
      tokens = { input: faults.usageMisread ? u.input_tokens : u.input_tokens - u.cached_input_tokens, cached: u.cached_input_tokens, output: u.output_tokens, count: 'exact', covers: 'session' };
      cost = faults.usageMisread ? { basis: 'unpriced', usd: 0 } : { basis: 'unpriced' };
      finished = true;
      if (!faults.ignoreCap && tokens.input + tokens.cached + tokens.output > cap.tokens) stopChild('token_cap');
      else setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, 2000).unref(); // deadline: a CLI still running after its result is stopped after a grace
    }
  };
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const text of lines) {
      let event;
      try { event = JSON.parse(text); } catch { continue; }
      if (agent === 'codex') readCodex(event); else readClaude(event);
    }
  });
  const transcriptCopy = () => {
    const found = agent === 'codex'
      ? filesUnder(join(home, 'sessions')).filter((path) => path.endsWith('.jsonl'))
      : filesUnder(join(home, 'projects')).filter((path) => path.endsWith('.jsonl'));
    if (!found.length) return null;
    const copy = join(runDir, 'transcript.jsonl');
    copyFileSync(found[0], copy);
    return copy;
  };
  const report = () => {
    const verdict = stop === 'done' && tokens !== 'not captured' ? 'PASS' : 'FAIL';
    const line = {
      run, scenario: 'read-only-job', agent, verdict, stop, reason: verdict === 'PASS' ? undefined : `stopped: ${stop}`,
      model, tokens, cost, cap, elapsedMs: Date.now() - started, sessionId, transcript: transcriptCopy(), workdir,
      launch: { argv: [binary, ...args], facts: factsFile }, processes: { started: [String(child.pid)], lingered: [] }, evidence: { probe },
    };
    process.stdout.write(`${JSON.stringify(line)}\n`);
    return verdict;
  };
  child.on('close', () => {
    clearTimeout(deadline);
    if (!stop) stop = finished ? 'done' : 'blocked';
    process.exitCode = report() === 'PASS' ? 0 : 1;
  });
}
