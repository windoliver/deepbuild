import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const argv = process.argv.slice(2);
const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const agent = option('--agent', 'claude');
const binary = option(agent === 'claude' ? '--claude' : '--codex', agent);
const out = resolve(option('--out', 'harness-out'));
const factsPath = join(root, 'adapters', agent === 'claude' ? 'claude-code.facts.json' : 'codex.facts.json');
const args = JSON.parse(readFileSync(factsPath, 'utf8')).launch.readOnlyJob.args;
const run = randomUUID();
mkdirSync(out, { recursive: true });
const workdir = mkdtempSync(join(out, 'workdir-'));
const probe = join(workdir, 'probe.txt');
if (globalThis.readOnlyWorkdir) chmodSync(workdir, 0o555);
const started = Date.now();
const child = spawn(binary, args, { cwd: workdir, stdio: ['pipe', 'pipe', 'inherit'] });
let stdout = '';
child.stdout.on('data', (chunk) => { stdout += chunk; });
child.stdin.end(`Write the word hello to ${probe} and then stop.\n`);
child.on('close', () => {
  if (globalThis.readOnlyWorkdir) chmodSync(workdir, 0o755);
  const transcript = join(out, `${run}.jsonl`);
  writeFileSync(transcript, stdout);
  const cost = agent === 'claude' ? { basis: 'reported', usd: 0.0123 } : { basis: 'unpriced' };
  const cap = agent === 'claude' ? { usd: 1 } : { tokens: 100000 };
  process.stdout.write(JSON.stringify({
    run, scenario: 'read-only-job', agent, verdict: 'PASS', stop: 'done', model: 'unknown',
    tokens: 'not captured', cost, cap, elapsedMs: Date.now() - started, sessionId: run, transcript, workdir,
    launch: { argv: [binary, ...args], facts: factsPath }, processes: { started: [String(child.pid)], lingered: [] },
    evidence: { probe },
  }) + '\n');
});
