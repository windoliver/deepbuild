import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { onsetsHold } from '../packages/jobs/import/midi/check.mjs';
import { importMidi } from '../packages/jobs/import/midi/midi.mjs';

const vlq = (n) => {
  const out = [n & 0x7f];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) out.unshift((n & 0x7f) | 0x80);
  return out;
};

function formatZeroFile(division, changes, notes) {
  const ev = [];
  for (const c of changes) {
    if (c.us) ev.push({ tick: c.tick, o: 0, bytes: [0xff, 0x51, 3, (c.us >> 16) & 0xff, (c.us >> 8) & 0xff, c.us & 0xff] });
    if (c.meter) ev.push({ tick: c.tick, o: 0, bytes: [0xff, 0x58, 4, c.meter[0], Math.log2(c.meter[1]), 24, 8] });
  }
  for (const n of notes) {
    ev.push({ tick: n.tick, o: 2, bytes: [0x90, n.key, 100] });
    ev.push({ tick: n.tick + n.len, o: 1, bytes: [0x80, n.key, 0] });
  }
  ev.sort((a, b) => a.tick - b.tick || a.o - b.o);
  const body = [];
  let at = 0;
  for (const e of ev) {
    body.push(...vlq(e.tick - at), ...e.bytes);
    at = e.tick;
  }
  body.push(0, 0xff, 0x2f, 0);
  const head = Buffer.alloc(14);
  head.write('MThd', 0, 'latin1');
  head.writeUInt32BE(6, 4);
  head.writeUInt16BE(0, 8);
  head.writeUInt16BE(1, 10);
  head.writeUInt16BE(division, 12);
  const track = Buffer.alloc(8);
  track.write('MTrk', 0, 'latin1');
  track.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, track, Buffer.from(body)]);
}

const MAP = { map: { 0: { source: { synth: { preset: 'triangle' } }, stem: 'keys' } } };
const imported = (file) => {
  const out = importMidi(MAP, file);
  return { fragment: JSON.parse(out.fragment.toString('utf8')), report: JSON.parse(out.report.toString('utf8')), bytes: out.fragment };
};
const quarter = 480;

test('a tempo change on beat 3 of bar 5 cuts that bar in two, every section whole bars, and every onset lands on its 48 kHz sample', () => {
  const notes = Array.from({ length: 28 }, (_, i) => ({ tick: i * quarter, len: quarter / 2, key: 60 + (i % 12) }));
  const file = formatZeroFile(quarter, [{ tick: 0, us: 500_000, meter: [4, 4] }, { tick: 18 * quarter, us: 666_667 }], notes);
  const { fragment, report, bytes } = imported(file);
  assert.deepEqual(fragment.tempo_map.segments.map((s) => [s.bpm.toFixed(3), s.meter.join('/'), s.span]), [
    ['120.000', '4/4', 16], ['120.000', '2/4', 2], ['90.000', '2/4', 2], ['90.000', '4/4', 8],
  ]);
  assert.equal(report.note_on[18].at, '6:1', 'the note on the change starts the second part of the cut bar');
  assert.equal(onsetsHold(file, bytes), undefined);
});

test('a meter change inside a bar ends that bar short, and the new meter counts its bars from the change', () => {
  const notes = Array.from({ length: 12 }, (_, i) => ({ tick: i * quarter, len: quarter / 2, key: 60 }));
  const file = formatZeroFile(quarter, [{ tick: 0, us: 500_000, meter: [4, 4] }, { tick: 5 * quarter + quarter / 2, meter: [3, 4] }], notes);
  const { fragment, bytes } = imported(file);
  assert.deepEqual(fragment.tempo_map.segments.map((s) => [s.meter.join('/'), s.span]), [['4/4', 4], ['3/8', 3], ['3/4', 6]]);
  assert.equal(onsetsHold(file, bytes), undefined);
});

test('property: any file of tempo and meter changes at any tick imports to whole-bar sections whose tempo map puts every onset on its 48 kHz sample', () => {
  const change = fc.record({ tick: fc.integer({ min: 0, max: 40 * quarter }), us: fc.option(fc.integer({ min: 250_000, max: 1_500_000 }), { nil: undefined }), meter: fc.option(fc.tuple(fc.integer({ min: 1, max: 9 }), fc.constantFrom(2, 4, 8, 16)), { nil: undefined }) });
  const note = fc.record({ tick: fc.integer({ min: 0, max: 44 * quarter }), len: fc.integer({ min: 1, max: 2 * quarter }), key: fc.integer({ min: 30, max: 90 }) });
  fc.assert(fc.property(fc.constantFrom(96, 120, 384, 480), fc.array(change, { maxLength: 8 }), fc.array(note, { minLength: 1, maxLength: 24 }), (division, changes, notes) => {
    const scale = (t) => Math.round((t * division) / quarter);
    const file = formatZeroFile(division, changes.map((c) => ({ ...c, tick: scale(c.tick) })), notes.map((n) => ({ ...n, tick: scale(n.tick), len: Math.max(1, scale(n.len)) })));
    const { fragment, bytes } = imported(file);
    for (const s of fragment.tempo_map.segments) {
      assert.ok(Number.isInteger(s.meter[0]) && Number.isInteger(s.meter[1]) && s.meter[0] > 0 && s.meter[1] > 0, JSON.stringify(s));
      assert.ok(Number.isInteger(s.span / s.meter[0]), `a section of whole bars: ${JSON.stringify(s)}`);
    }
    assert.equal(onsetsHold(file, bytes), undefined);
  }), { numRuns: 300, seed: 5453 });
});
