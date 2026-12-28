import assert from 'node:assert/strict';
import test from 'node:test';
import { AC3, DOCS, SHOWS, FIRST_READING_AT, describeLine, describeReading, firstLineOverTheBound, firstLineWithoutAnHonestCount, judgeFootprint, lineName, mostPlayed, playShowsWithWorldChanges } from './shows.mjs';
import { showBinary } from './side.mjs';

let run;
const played = () => (run ??= (async () => { showBinary(); return playShowsWithWorldChanges(); })());
const BOUND = DOCS.length + 1;

test(`AC3 ${AC3} after ${SHOWS} shows of four six-item documents, with an idle session's start and end, a bound reading's new value and a new check kind at ${FIRST_READING_AT} and at ${SHOWS}, no line plays more calls than the core holds documents plus one`, { timeout: 19 * 60_000 }, async (t) => {
  const { lines } = await played();
  const most = mostPlayed(lines);
  if (most) t.diagnostic(`the most any line played: ${describeLine(most)}`);
  t.diagnostic(`${lines.length} lines; held after the last: ${lines.at(-1)?.held}`);
  const over = firstLineOverTheBound(lines, BOUND);
  assert.ok(over === null, `AC3 ${AC3}: ${over && describeLine(over)}, more than the ${DOCS.length} documents the core holds plus one`);
  const dishonest = firstLineWithoutAnHonestCount(lines);
  assert.ok(dishonest === null, `AC3 ${AC3}: ${dishonest && lineName(dishonest.line)} ${dishonest?.why}, so the calls it plays are not counted`);
});

test(`AC3 ${AC3} after ${SHOWS} shows of four six-item documents the core's footprint is within 16 MiB of its footprint after ${FIRST_READING_AT}`, { timeout: 19 * 60_000 }, async (t) => {
  const { footprints } = await played();
  for (const [shows, reading] of Object.entries(footprints)) t.diagnostic(describeReading(shows, reading));
  const { verdict, text } = judgeFootprint(footprints);
  if (verdict === 'BLOCKED' || verdict === 'INCONCLUSIVE') throw Error(`${verdict}: ${text}`);
  t.diagnostic(text);
  assert.ok(verdict === 'PASS', `AC3 ${AC3}: ${text}`);
});
