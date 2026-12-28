import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST_MARK, LIMIT_BYTES, SHOWS, showThreeThousandTwoHundred } from './shows.mjs';

const AC3 = '#4214.b9df09dd';
let pending;
const shown = () => (pending ??= showThreeThousandTwoHundred());
const mib = (bytes) => (bytes / 1024 / 1024).toFixed(1);
const describeLine = (l) => `line ${l.line} (${l.what})`;

test('AC3 #4214.b9df09dd over 3,200 shows of four six-item documents, no line of deep-show canvas plays more calls than the core holds documents plus one', { timeout: 50 * 60_000 }, async (t) => {
  const run = await shown();
  const bound = run.docs + 1;
  for (const l of run.lines) {
    assert.ok(Array.isArray(l.played) && l.played.every((e) => e === null || typeof e === 'string'), `AC3 ${AC3}: ${describeLine(l)} carries no \`played\` array of document IDs or null: it carries ${JSON.stringify(l.played) ?? 'nothing'}`);
    if (l.doc !== null) assert.ok(l.played.some((e) => typeof e === 'string' && e.toLowerCase() === l.doc.toLowerCase()), `AC3 ${AC3}: ${describeLine(l)} on document ${l.doc} does not list its own call in \`played\` (${JSON.stringify(l.played.slice(0, 8))})`);
  }
  const most = run.lines.reduce((a, l) => (l.played.length > a.played.length ? l : a));
  const first = run.lines.find((l) => l.played.length > bound);
  t.diagnostic(`${run.lines.length} lines in ${run.minutes} min; the most a line played: ${most.played.length}, at ${describeLine(most)}`);
  assert.ok(first === undefined, first && `AC3 ${AC3}: ${describeLine(first)} plays ${first?.played.length} calls, more than the ${run.docs} documents the core holds plus one (${bound}); the most any line plays is ${most.played.length}, at ${describeLine(most)}`);
});

test('AC3 #4214.b9df09dd after 3,200 shows of four six-item documents, the footprint of deep-show canvas is within 16 MiB of its footprint after 50', { timeout: 50 * 60_000 }, async (t) => {
  const run = await shown();
  const early = run.readings[FIRST_MARK], late = run.readings[SHOWS];
  t.diagnostic(`after ${FIRST_MARK}: ${JSON.stringify(early)}`);
  t.diagnostic(`after ${SHOWS}: ${JSON.stringify(late)}`);
  for (const [at, r] of [[FIRST_MARK, early], [SHOWS, late]]) {
    if (!r || r.footprint.error || typeof r.footprint.peak !== 'number') throw Error(`INCONCLUSIVE: no peak footprint of deep-show canvas after ${at} shows: ${r?.footprint.error ?? (r ? 'footprint printed no phys_footprint_peak line' : 'never read')}`);
  }
  const growth = late.footprint.peak - early.footprint.peak;
  t.diagnostic(`peak growth ${growth} B (${mib(growth)} MiB) against ${LIMIT_BYTES} B; footprint now ${early.footprint.bytes} B then ${late.footprint.bytes} B; load ${early.machine.load[0]} then ${late.machine.load[0]}; pressure level ${early.machine.pressure_level} then ${late.machine.pressure_level}`);
  assert.ok(growth <= LIMIT_BYTES, `AC3 ${AC3}: the footprint of deep-show canvas reached ${mib(late.footprint.peak)} MiB by ${SHOWS} shows, ${mib(growth)} MiB over the ${mib(early.footprint.peak)} MiB it reached by ${FIRST_MARK}, past the 16 MiB allowed (its footprint at the reading: ${mib(late.footprint.bytes)} MiB against ${mib(early.footprint.bytes)} MiB; load ${late.machine.load.join(' ')}, pressure level ${late.machine.pressure_level}, ${late.machine.free_percent}% free)`);
  const critical = [early, late].find((r) => r.machine.pressure_level === null || r.machine.pressure_level >= 4);
  if (critical) throw Error(`INCONCLUSIVE: the growth of ${mib(growth)} MiB is within 16 MiB, but it was read with the machine's memory pressure ${critical.machine.pressure_level === null ? 'unread' : 'critical'} (level ${critical.machine.pressure_level}), so it is not a pass`);
});
