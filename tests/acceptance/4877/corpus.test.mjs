import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { AC, CASE, KIT, REPO, kitEnv, load, manifest, removeTemp, requireBuilt, requireReferenceMac, shortTemp } from './helpers.mjs';

const KIT_MS = 120 * 60_000;
const AFTER = 3;

function kitRun(args, tmp) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [KIT, 'gate', ...args], { cwd: REPO, env: kitEnv(tmp), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let killed = false;
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr = `${stderr}${d}`.slice(-4000); });
    const timer = setTimeout(() => { killed = true; child.kill('SIGTERM'); }, KIT_MS);
    child.on('close', (code) => { clearTimeout(timer); done({ code, stdout, stderr, killed }); });
  });
}

function corpusHead() {
  const ids = manifest().cases.map((c) => c.id);
  return ids.slice(0, ids.indexOf(CASE) + 1 + AFTER);
}

test(`${AC[1]} on the reference Mac, gate run over the corpus from its first case through three past mode-hub-killed, three plays at once as in the whole corpus, reads INCONCLUSIVE for mode-hub-killed claim`, { timeout: KIT_MS + 5 * 60_000 }, async () => {
  const model = requireReferenceMac();
  requireBuilt();
  const ids = corpusHead();
  const tmp = shortTemp('k4877-');
  try {
    const loadAtStart = load();
    const r = await kitRun(['run', ...ids.flatMap((id) => ['--case', id])], tmp);
    const shown = `${model}, load ${loadAtStart} at the start and ${load()} at the end, cases ${ids.join(' ')}; exit ${r.code}${r.killed ? ' (stopped at the deadline)' : ''}; stdout:\n${r.stdout.trim()}\nstderr tail:\n${r.stderr.trim()}`;
    console.log(shown);
    const line = r.stdout.split('\n').find((l) => new RegExp(`^\\S+ ${CASE} claim: `).test(l));
    assert.ok(line, `the kit prints a line for ${CASE} claim: ${shown}`);
    assert.match(line, new RegExp(`^\\S+ ${CASE} claim: INCONCLUSIVE\\b`), `${CASE} claim reads INCONCLUSIVE: ${shown}`);
  } finally {
    removeTemp(tmp);
  }
});
