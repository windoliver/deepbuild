import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const [repo, shop, mode] = process.argv.slice(2);
if (!repo || !shop || !['journey', 'keys'].includes(mode ?? '')) throw Error('usage: node rounds.mjs <repo> <shop> journey|keys');
const JOURNEY = '.deepbuild/journeys/checkout.yaml';
const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const dist = (name) => import(pathToFileURL(join(repo, 'packages', name, 'dist', 'index.js')).href);

const [{ openAsks }, journeys, { newRun }, { openEvidenceStore }, { openRecord }, { openSupervisor }] = await Promise.all(
  ['asks', 'checks-journey', 'env-local', 'evidence', 'record', 'supervisor'].map(dist),
);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dj3237r-world-')));
const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
const evidence = await openEvidenceStore({ root: join(dir, 'evidence') });

async function round() {
  const o = { host: sup, evidence, run: newRun(), checkout: shop, journey: JOURNEY, trees: { checkout: shop, worktree: '', others: [], digests: {} } };
  const at = performance.now();
  const run = await journeys.runJourney(o);
  const journeyMs = performance.now() - at;
  if (run.outcome !== 'passed') return { ok: false, error: `the journey ${JOURNEY} ${run.outcome} in ${repo}: ${run.cause ?? JSON.stringify(run.failures)}`, journeyMs };
  if (mode === 'journey') return { ok: true, journeyMs };
  if (typeof journeys.readKeys !== 'function') return { ok: false, error: `no keys run is recorded for the journey ${JOURNEY}: the journey kind in ${repo} has no readKeys`, journeyMs };
  const then = performance.now();
  const reading = await journeys.readKeys(run, o);
  const keysMs = performance.now() - then;
  if (!reading) return { ok: false, error: `the passed journey ${JOURNEY} recorded no keys reading`, journeyMs, keysMs };
  return { ok: true, journeyMs, keysMs, outcome: reading.outcome, steps: reading.steps.map((s) => ({ id: s.id, state: s.state, stops: s.stops })) };
}

say({ kind: 'ready' });
try {
  for await (const line of createInterface({ input: process.stdin })) {
    if (line !== 'go') continue;
    try {
      say({ kind: 'round', ...(await round()) });
    } catch (error) {
      say({ kind: 'round', ok: false, error: String(error?.stack ?? error) });
    }
  }
} finally {
  await sup.close();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
}
