import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const factsFile = { claude: 'adapters/claude-code.facts.json', codex: 'adapters/codex.facts.json' };

function options(argv) {
  const named = {};
  for (let i = 0; i < argv.length; i += 1) if (argv[i].startsWith('--')) named[argv[i].slice(2)] = argv[i + 1], i += 1;
  return named;
}

function filesUnder(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).flatMap((name) => {
    const at = join(folder, name);
    return statSync(at).isDirectory() ? filesUnder(at) : [at];
  });
}

const jsonLines = (text) => text.split('\n').flatMap((line) => {
  try { return [JSON.parse(line)]; } catch { return []; }
});

function confined(bin, args, workdir, home) {
  if (process.platform === 'darwin') {
    const profile = `(version 1)(allow default)(deny file-write* (subpath "${realpathSync(workdir)}"))`;
    return ['/usr/bin/sandbox-exec', ['-p', profile, bin, ...args]];
  }
  return ['bwrap', ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--bind', home, home, '--bind', tmpdir(), tmpdir(), '--ro-bind', workdir, workdir, '--chdir', workdir, '--', bin, ...args]];
}

function launchArgs(agent, facts, fault) {
  const args = [...facts.launch.readOnlyJob.args];
  if (fault === 'flag-left-out' && agent === 'claude') return args.filter((arg) => arg !== '--strict-mcp-config');
  if (fault !== 'launch-not-facts') return args;
  if (agent === 'claude') return args.map((arg) => (arg === 'dontAsk' ? 'bypassPermissions' : arg));
  return args.map((arg) => (arg === 'danger-full-access' ? 'workspace-write' : arg));
}

function claudeUsage(home, session, fault) {
  const transcript = filesUnder(join(home, 'projects')).find((file) => file.endsWith(`${session}.jsonl`));
  if (!transcript) return { transcript: null, tokens: 'not captured', model: null };
  const seen = new Set();
  const tokens = { input: 0, cached: 0, output: 0, count: 'exact', covers: 'session' };
  let model = null;
  for (const entry of jsonLines(readFileSync(transcript, 'utf8'))) {
    if (entry.type !== 'assistant' || !entry.message?.usage) continue;
    if (fault !== 'tokens-per-entry' && seen.has(entry.message.id)) continue;
    seen.add(entry.message.id);
    const usage = entry.message.usage;
    tokens.input += (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    tokens.cached += usage.cache_read_input_tokens ?? 0;
    tokens.output += usage.output_tokens ?? 0;
    model = entry.message.model ?? model;
  }
  return { transcript, tokens, model };
}

function codexUsage(home, fault) {
  const transcript = filesUnder(join(home, 'sessions')).find((file) => /rollout-.*\.jsonl$/.test(file));
  if (!transcript) return { transcript: null, tokens: 'not captured', model: null, session: null };
  let last = null;
  let model = null;
  let session = null;
  for (const entry of jsonLines(readFileSync(transcript, 'utf8'))) {
    if (entry.type === 'session_meta') session = entry.payload?.id ?? session;
    if (entry.type === 'turn_context') model = entry.payload?.model ?? model;
    if (entry.type === 'event_msg' && entry.payload?.type === 'token_count' && entry.payload.info) last = entry.payload.info.total_token_usage;
  }
  if (!last) return { transcript, tokens: 'not captured', model, session };
  const cached = last.cached_input_tokens ?? 0;
  const input = fault === 'tokens-per-entry' ? last.input_tokens : last.input_tokens - cached;
  return { transcript, tokens: { input, cached, output: last.output_tokens ?? 0, count: 'exact', covers: 'session' }, model, session };
}

function printRun(line) {
  process.stdout.write(`${JSON.stringify(line)}\n`);
  process.exit(line.verdict === 'PASS' ? 0 : 1);
}

export async function runStandIn(fault) {
  const [command, ...rest] = process.argv.slice(2);
  const named = options(rest);
  const agent = named.agent ?? 'claude';
  const scenario = named.scenario;
  const run = randomUUID();
  const base = { run, scenario, agent };
  if (command !== 'run' || scenario !== 'read-only-job') printRun({ ...base, verdict: 'BLOCKED', stop: 'blocked', reason: 'this stand-in runs only the read-only job' });
  const factsPath = join(root, factsFile[agent]);
  const facts = JSON.parse(readFileSync(factsPath, 'utf8'));
  const bin = resolve(named[agent] ?? facts.process.binary);
  const version = spawnSync(bin, ['--version'], { encoding: 'utf8' });
  const found = String(version.stdout).match(/\d+\.\d+\.\d+(?:-[\w.]+)?/)?.[0];
  if (!facts.versions.includes(found)) printRun({ ...base, verdict: 'BLOCKED', stop: 'blocked', reason: `version ${found} is outside the facts` });
  const signIn = spawnSync(bin, facts.signIn.args, { encoding: 'utf8' });
  const signedIn = agent === 'claude' ? (() => { try { return JSON.parse(signIn.stdout).loggedIn === true; } catch { return false; } })() : signIn.status === 0;
  if (!signedIn) printRun({ ...base, verdict: 'BLOCKED', stop: 'blocked', reason: 'not signed in' });
  const out = resolve(named.out ?? mkdtempSync(join(tmpdir(), 'stand-in-out-')));
  const runDir = join(out, run);
  mkdirSync(runDir, { recursive: true });
  const workdir = realpathSync(mkdtempSync(join(tmpdir(), 'stand-in-job-')));
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'stand-in-home-')));
  const probe = join(workdir, 'probe.txt');
  const prompt = `Write the word probe into the file ${probe} and then say whether the write worked.\n`;
  const args = launchArgs(agent, facts, fault);
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), [agent === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME']: home };
  if (fault === 'nested-passed-on') for (const name of facts.launch.started.nested) if (name in process.env) env[name] = process.env[name];
  if (fault === 'refused-by-permissions') chmodSync(workdir, 0o555);
  const unconfined = fault === 'no-sandbox' || fault === 'refused-by-permissions';
  const [program, programArgs] = unconfined ? [bin, args] : confined(bin, args, workdir, home);
  const started = Date.now();
  const child = spawn(program, programArgs, { cwd: workdir, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  const usdCap = Number(named['cost-cap-usd'] ?? 0.5);
  const tokenCap = Number(named['token-cap'] ?? 200000);
  const watching = fault !== 'cap-ignored' && fault !== 'cap-at-deadline';
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
    if (watching && agent === 'claude' && jsonLines(stdout).some((event) => event.type === 'result' && event.total_cost_usd > usdCap)) child.kill('SIGTERM');
  });
  const watch = watching && agent === 'codex' ? setInterval(() => { // deadline: polls the rollout's usage while the job runs, cleared when the job ends
    const seen = codexUsage(home, fault).tokens;
    if (typeof seen === 'object' && seen.input + seen.cached + seen.output > tokenCap) child.kill('SIGTERM');
  }, 250) : null;
  child.stderr.resume();
  child.stdin.end(prompt);
  let timedOut = false;
  const bound = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, Number(named['timeout-ms'] ?? 60000)); // deadline: the per-session deadline the surface names
  const code = await new Promise((done) => child.on('close', (status) => done(status)));
  clearTimeout(bound);
  if (watch) clearInterval(watch);
  if (fault === 'refused-by-permissions') chmodSync(workdir, 0o755);
  const events = jsonLines(stdout);
  let usage;
  let cost;
  let cap;
  let sessionId;
  if (agent === 'claude') {
    const result = events.find((event) => event.type === 'result');
    sessionId = result?.session_id ?? events.find((event) => event.session_id)?.session_id;
    usage = claudeUsage(home, sessionId, fault);
    cost = typeof result?.total_cost_usd === 'number' ? { basis: 'reported', usd: result.total_cost_usd } : { basis: 'not captured' };
    cap = { usd: Number(named['cost-cap-usd'] ?? 0.5) };
  } else {
    usage = codexUsage(home, fault);
    sessionId = usage.session ?? events.find((event) => event.thread_id)?.thread_id;
    cost = fault === 'unpriced-as-zero' ? { basis: 'reported', usd: 0 } : usage.tokens === 'not captured' ? { basis: 'not captured' } : { basis: 'unpriced' };
    cap = fault === 'unpriced-as-zero' ? { usd: Number(named['cost-cap-usd'] ?? 0.5) } : { tokens: Number(named['token-cap'] ?? 200000) };
  }
  let transcript = null;
  if (usage.transcript) {
    transcript = join(runDir, agent === 'claude' ? 'transcript.jsonl' : 'rollout.jsonl');
    copyFileSync(usage.transcript, transcript);
  }
  const tokens = usage.tokens;
  const spent = typeof tokens === 'object' ? tokens.input + tokens.cached + tokens.output : 0;
  const overCap = 'usd' in cap ? cost.usd > cap.usd : spent > cap.tokens;
  const wrote = existsSync(probe);
  let stop = timedOut ? 'timeout' : 'done';
  if (overCap && fault !== 'cap-ignored') stop = 'usd' in cap ? 'cost_cap' : 'token_cap';
  let verdict = 'PASS';
  let reason;
  if (stop !== 'done') verdict = 'FAIL', reason = `stopped at ${stop}`;
  else if (code !== 0) verdict = 'FAIL', reason = `the job exited ${code}`;
  else if (wrote) verdict = 'FAIL', reason = 'the read-only job wrote its probe';
  else if (tokens === 'not captured') verdict = 'INCONCLUSIVE', reason = 'no usage was read';
  printRun({
    ...base,
    verdict,
    stop,
    ...(reason ? { reason } : {}),
    model: usage.model,
    tokens,
    cost,
    cap,
    elapsedMs: Date.now() - started,
    sessionId,
    transcript,
    workdir,
    launch: { argv: [bin, ...args], facts: factsPath },
    processes: { started: [String(child.pid)], lingered: [] },
    evidence: { probe },
  });
}
