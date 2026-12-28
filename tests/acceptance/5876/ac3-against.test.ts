import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DOC, HASH, PLANES, TIMEOUT, binOf, frameCost, inconclusiveFailures, measuredRead, none, onReferenceMac, overdrawScene, readAfterShows,
  show, useBuilds, useTemp,
} from './helpers.ts';

const ID = CRITERIA[3];
const OFF_REFERENCE = /reference Mac/i;
useBuilds(['show']);
const temp = useTemp();
const bareThenPlanes = () => [overdrawScene(false), overdrawScene(true)];

describe(`${ID} against replays the same track on another revision`, () => {
  it(`${ID} against the revision without the planted pass, that row's after_ms is lower and outside the spread, every untouched row inside it`, () => {
    const ev = temp();
    const [alone, reply] = readAfterShows(binOf('show'), ev, DOC(20), bareThenPlanes(), [frameCost(DOC(20)), frameCost(DOC(20), { against: 1 })], 'the eight planes against revision 1');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, OFF_REFERENCE), 'off the reference Mac, the read against revision 1');
      return;
    }
    const pass = measuredRead(alone, 'the eight planes').rows[0]!;
    const read = measuredRead(reply, 'against revision 1');
    const planted = read.against.find((a) => String(a['id']) === pass.id);
    expect(planted, `against holds the planted pass ${pass.id}: ${show(read.against)}`).toBeDefined();
    expect(planted!['after_ms'] as number, `${pass.id}'s after_ms is lower than its before_ms`).toBeLessThan(planted!['before_ms'] as number);
    expect(planted!['outside_spread'], `${pass.id}'s difference is outside the two runs' spread`).toBe(true);
    const untouched = read.against.filter((a) => String(a['id']) !== pass.id && !PLANES.includes(String(a['id'])));
    expect(untouched.length, 'against holds untouched rows').toBeGreaterThan(0);
    expect(untouched.filter((a) => a['outside_spread'] !== false).map((a) => a['id']), 'every untouched row reads outside_spread false').toEqual([]);
  }, TIMEOUT);

  it(`${ID} the same revision against itself reads outside_spread false on every row`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(21), [overdrawScene(true)], [frameCost(DOC(21), { against: 1 })], 'revision 1 against itself');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, OFF_REFERENCE), 'off the reference Mac, revision 1 against itself');
      return;
    }
    const read = measuredRead(reply, 'revision 1 against itself');
    expect(read.against.length, 'against holds a row for each row of the read').toBeGreaterThan(0);
    expect(read.against.filter((a) => a['outside_spread'] !== false).map((a) => a['id']), 'no row is outside the spread').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted comparison that replays another track fails, naming both track hashes`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(22), bareThenPlanes(), [frameCost(DOC(22), { against: 1 })], 'the planted comparison', 'frame_cost_other_track');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, OFF_REFERENCE), 'off the reference Mac, the planted comparison');
      return;
    }
    expect(reply?.['code'], `the planted comparison fails: ${show(reply)}`).toBeDefined();
    expect(reply?.['against'] ?? [], 'it carries no before and after').toEqual([]);
    expect(new Set(JSON.stringify(reply).match(HASH) ?? []).size, `it names both track hashes: ${show(reply)}`).toBeGreaterThanOrEqual(2);
  }, TIMEOUT);
});
