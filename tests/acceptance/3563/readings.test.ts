import { describe, expect, it } from 'vitest';
import { readingsOf, recompute, type Reading, type RecordEvent } from '../../../packages/readings/src/index.ts';

const AC6 = '#3563.dc050322';
const SLOT_WAIT = 'a check slot';
const SECOND = 1000;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 10, 2, 9, 0, 0);
const SESSION = '0f3c2a9e7b1d4c5e8f6a2b3c4d5e6f7a';
const CHECK = '.deepbuild/checks/journey.sh';
const TURNS = 21;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let minted = 0;
function ulid(ms: number): string {
  let time = '';
  for (let t = ms, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  let tail = '';
  for (let n = ++minted, i = 0; i < 16; i++, n = Math.floor(n / 32)) tail = CROCKFORD[n % 32] + tail;
  return time + tail;
}
const event = (kind: string, v: number, ts: number, data: Record<string, unknown>): RecordEvent => ({ id: ulid(ts), kind, v, ts, session: SESSION, data });

const personWait = (i: number): number => (i + 1) * SECOND + 7;
const othersWait = (i: number): number => (i + 1) * MINUTE + 13;
const nearestRank = (xs: number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.ceil(p * xs.length) - 1]!;

interface Turn { from: 'person' | 'scheduled'; wait: number }
function turns(): Turn[] {
  const out: Turn[] = [];
  for (let i = 0; i < TURNS; i++) out.push({ from: 'person', wait: personWait(i) }, { from: 'scheduled', wait: othersWait(TURNS - 1 - i) });
  return out;
}

function record(): RecordEvent[] {
  const events: RecordEvent[] = [event('session.start', 3, T0, { agent: 'claude-code', worktree: '/work/shop', branch: 'main', thread: SESSION, billing: {}, loads: [] })];
  turns().forEach((t, i) => {
    const at = T0 + (i + 1) * HOUR;
    const claim = `claim:${ulid(at + 60 * SECOND)}`;
    const run = `run:${ulid(at + 70 * SECOND)}`;
    const snapshot = (i + 1).toString(16).padStart(40, 'a');
    const queued = at + 70 * SECOND;
    const started = queued + t.wait;
    const place = { session: `session:${SESSION}`, claim, check: CHECK, snapshot, held_at: queued, reason: SLOT_WAIT, replaced_by: null };
    events.push(
      event('user.ask', 1, at, { msg: i + 1, text: t.from === 'person' ? `does the cart total still hold after change ${i + 1}?` : '/loop keep the cart total right', tasks: [], from: t.from }),
      event('stop.held', 1, queued, { session: `session:${SESSION}`, stop: ulid(queued), claim, total: 4 * SECOND, question: 0, slow: 0, fast: 4 * SECOND, snapshot_start: 0, queue_wait: 0, code_changing: true, budget_cost: [] }),
      event('check.held', 1, queued, { ...place, started_at: null, started_by: null }),
      event('check.held', 1, started, { ...place, started_at: started, started_by: 'slot' }),
      event('run.started', 2, started, { run, check: CHECK, claim, commit: snapshot, host: 'local', needs: { cores: 1, memory_mb: 512, stack_slot: false, gpus: 0, expected_ms: 300 * SECOND }, lane: 'slow' }),
      event('run.finished', 1, started + 300 * SECOND, { run, outcome: 'passed', tests_run: 1, passed: 1, runs: 1, evidence: [], check: CHECK, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'local' }),
    );
  });
  return events;
}

const shown = (r: Reading): string => `${r.id}${r.subject ? ` (${r.subject})` : ''} = ${String(r.value)} ${r.unit}`;

describe(`${AC6} the readings split a slow check's wait for a slot by who opened its turn`, () => {
  it(`${AC6} the readings give a slow check's wait for a slot at p50 and p95, one pair for the turns a person opened and one for those nobody typed, never one number for both`, () => {
    const waits = turns();
    const person = waits.filter((t) => t.from === 'person').map((t) => t.wait);
    const others = waits.filter((t) => t.from === 'scheduled').map((t) => t.wait);
    const all = waits.map((t) => t.wait);
    const want = { person: { p50: nearestRank(person, 0.5), p95: nearestRank(person, 0.95) }, others: { p50: nearestRank(others, 0.5), p95: nearestRank(others, 0.95) } };
    const both = { p50: nearestRank(all, 0.5), p95: nearestRank(all, 0.95) };
    const readings = readingsOf(recompute(record()));
    const timed = readings.filter((r) => r.unit === 'ms' && typeof r.value === 'number');
    const named = timed.filter((r) => /p50|p95|wait|slot/.test(r.id));
    const find = (p: 'p50' | 'p95', value: number): Reading | undefined => timed.find((r) => r.value === value && r.id.includes(p));
    console.log(`${AC6}: ${waits.length} slow checks waited for a slot, ${person.length} in turns a person opened (p50 ${want.person.p50} ms, p95 ${want.person.p95} ms) and ${others.length} in turns a scheduled prompt opened (p50 ${want.others.p50} ms, p95 ${want.others.p95} ms); one number for both would be p50 ${both.p50} ms, p95 ${both.p95} ms. Readings in ms that name a percentile, a wait or a slot: ${named.map(shown).join('; ') || 'none'}`);
    const found = { person: { p50: find('p50', want.person.p50), p95: find('p95', want.person.p95) }, others: { p50: find('p50', want.others.p50), p95: find('p95', want.others.p95) } };
    const missing = (['person', 'others'] as const).flatMap((who) => (['p50', 'p95'] as const).filter((p) => !found[who][p]).map((p) => `${p} of the slot waits in turns ${who === 'person' ? 'a person opened' : 'nobody typed'}: ${want[who][p]} ms`));
    expect(missing, `the readings give no reading for ${missing.join('; ')}. Readings in ms that name a percentile, a wait or a slot: ${named.map(shown).join('; ') || 'none'}`).toEqual([]);
    const key = (r: Reading | undefined): string => `${r?.id}\0${r?.subject}`;
    expect(key(found.person.p50), `the person's p50 (${shown(found.person.p50!)}) and the others' p50 (${shown(found.others.p50!)}) are two readings, each named for whose turns it reads`).not.toBe(key(found.others.p50));
    expect(key(found.person.p95), `the person's p95 (${shown(found.person.p95!)}) and the others' p95 (${shown(found.others.p95!)}) are two readings`).not.toBe(key(found.others.p95));
  });
});
