import '../3539/from-source.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git, simulateAt } from '../3539/base.mjs';
import { placeKey, placeName, REPO, rowsOf, scenarioOf } from '../3539/validate.mjs';

export { placeKey, placeName, rowsOf, scenarioOf };

export const AC1 = '#3563.01e2a8e7';
export const AC2 = '#3563.be819a58';
export const AC3 = '#3563.cbdfa4f5';

export const SCRIPTS = 'docs/spikes/3539/scripts';
export const OUT = 'docs/spikes/3539/out';
export const TWELVE = [
  'alone-pool-2', 'alone-pool-4', 'alone-pool-9',
  'beside-1-pool-2', 'beside-1-pool-4', 'beside-1-pool-9',
  'beside-3-pool-2', 'beside-3-pool-4', 'beside-3-pool-9',
  'beside-6-pool-2', 'beside-6-pool-4', 'beside-6-pool-9',
];
export const NEVER_STOPS = 'never-stops';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function blocked(why) {
  return Error(`BLOCKED: ${why}`);
}

export async function simulateHere() {
  let entry;
  try {
    entry = await import(pathToFileURL(join(REPO, 'packages/gate/src/index.ts')).href);
  } catch (error) {
    throw blocked(`the gate package's public entry, packages/gate/src/index.ts, doesn't load from source: ${error?.message ?? error}`);
  }
  if (typeof entry.simulate !== 'function') throw blocked('the gate package\'s public entry exports no simulate');
  return entry.simulate;
}

export function mergeBase() {
  const r = git(['merge-base', 'HEAD', 'origin/main']);
  const sha = String(r.stdout ?? '').trim();
  if (r.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw blocked(`git merge-base HEAD origin/main found no merge base: ${String(r.stderr ?? '').trim() || r.error?.message}`);
  return sha;
}

export const simulateAtMergeBase = () => simulateAt(mergeBase());

export function script(name) {
  const path = `${SCRIPTS}/${name}.json`;
  let bytes;
  try {
    bytes = readFileSync(join(REPO, path));
  } catch (error) {
    throw blocked(`${path} can't be read: ${error?.message ?? error}`);
  }
  return { path, sha: sha256(bytes), script: JSON.parse(bytes.toString('utf8')) };
}

export function keptPersonFirst(name, sha) {
  const path = `${OUT}/${name}.person-first.json`;
  let kept;
  try {
    kept = JSON.parse(readFileSync(join(REPO, path), 'utf8'));
  } catch (error) {
    throw blocked(`the kept output ${path} can't be read: ${error?.message ?? error}`);
  }
  if (kept.script_sha256 !== sha) throw blocked(`${path} is the output of another script: its script_sha256 is not the sha256 of ${SCRIPTS}/${name}.json`);
  if (kept.order !== 'person-first' || !Array.isArray(kept.places) || !Array.isArray(kept.stops)) throw blocked(`${path} is not a person-first output with places and stops`);
  return { path, kept };
}

const shownTime = (t) => (t === null || t === undefined ? 'never' : `at ${t}`);
const stopKey = (s) => `${s.session}\0${s.stop}`;

export function rowProblems(name, rows, kept) {
  const at = `${SCRIPTS}/${name}.json`;
  const got = new Map(rows.places.map((p) => [placeKey(p), p]));
  const want = new Map(kept.places.map((p) => [placeKey(p), p]));
  const moved = kept.places
    .filter((p) => !got.has(placeKey(p)) || got.get(placeKey(p)).started_at !== p.started_at)
    .map((p) => ({ p, g: got.get(placeKey(p)), when: Math.min(...[p.started_at, got.get(placeKey(p))?.started_at].filter((t) => typeof t === 'number'), Infinity) }))
    .sort((a, b) => a.when - b.when);
  const problems = [];
  if (moved.length) {
    const { p, g } = moved[0];
    problems.push(`${at}: the first place that starts at another time is ${placeName(p)}: the kept person-first output starts it ${shownTime(p.started_at)}, simulate ${g ? shownTime(g.started_at) : 'gives no such place'} (${moved.length} of ${kept.places.length} places start at another time)`);
  }
  const others = [];
  for (const p of kept.places) {
    const g = got.get(placeKey(p));
    if (g && g.started_at === p.started_at && (g.queued_at !== p.queued_at || g.ended_at !== p.ended_at)) others.push(`${placeName(p)} queued ${shownTime(g.queued_at)} and ended ${shownTime(g.ended_at)}, the kept output's ${shownTime(p.queued_at)} and ${shownTime(p.ended_at)}`);
  }
  for (const g of rows.places) if (!want.has(placeKey(g))) others.push(`simulate gives ${placeName(g)}, which the kept output has no row for`);
  const stops = new Map(rows.stops.map((s) => [stopKey(s), s]));
  for (const s of kept.stops) {
    const g = stops.get(stopKey(s));
    if (!g) others.push(`the green stop ${s.stop} of ${s.session} is not in simulate's rows`);
    else if (g.at !== s.at || g.snapshot !== s.snapshot || g.verdict_at !== s.verdict_at) others.push(`the verdict of ${s.session}'s green stop ${s.stop} lands ${shownTime(g.verdict_at)}, the kept output's ${shownTime(s.verdict_at)}`);
  }
  if (rows.stops.length !== kept.stops.length) others.push(`simulate gives ${rows.stops.length} green stops, the kept output ${kept.stops.length}`);
  if (others.length) problems.push(`${at}: ${others[0]}${others.length > 1 ? ` (and ${others.length - 1} more rows differ)` : ''}`);
  return problems;
}

export function firstDifference(a, b, path = 'trace') {
  if (Object.is(a, b)) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return `${path}: ${JSON.stringify(a)?.slice(0, 300)} where the merge base gives ${JSON.stringify(b)?.slice(0, 300)}`;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  for (const k of keys) {
    const d = firstDifference(a[k], b[k], Array.isArray(a) ? `${path}[${k}]` : `${path}.${k}`);
    if (d) return d;
  }
  return null;
}
