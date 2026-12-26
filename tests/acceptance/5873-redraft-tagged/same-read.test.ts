import { describe, expect, it } from 'vitest';
import {
  MOVES, PLANTED_READS_LIVE_SESSION, PLATFORMER, STEP, Script, TIMEOUT, arr, platformerDocument, presented, runShow, scenario, trackOf, useDeepShow, useScratch,
  type Entry, type JsonObject,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

function jumpedTwice(): Script {
  const s = new Script(PLATFORMER, platformerDocument());
  s.key('Space', ' ', 30);
  s.key('Space', ' ', 50);
  return s;
}

function seekChangesNothingFailures(before: JsonObject, after: JsonObject, entry: Entry): string[] {
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [`the read of entry {step ${entry.step}, seq ${entry.seq}} answers ${JSON.stringify(after).slice(0, 300)} after a seek, ${JSON.stringify(before).slice(0, 300)} before it`];
}

function readAroundASeek(planted?: string): { entry: Entry; first: JsonObject; seeked: JsonObject; raw: JsonObject[]; hash: string } {
  const evidence = scratch();
  const s = jumpedTwice();
  const at = s.track();
  const played = runShow(bin(), scenario(evidence, PLATFORMER, s.calls), 'the ledge jumped twice', planted);
  presented(played[0]!, 'the ledge');
  const track = trackOf(played[at]!, 'the ledge\'s track');
  const entry = track.entries.filter((e) => e.control === MOVES)[1]!;
  const again = jumpedTwice();
  again.track();
  const a = again.read(track.hash, entry);
  again.add({ call: 'eval', doc: PLATFORMER, t: 10 * STEP }, 0);
  const b = again.read(track.hash, entry);
  const replies = runShow(bin(), scenario(evidence, PLATFORMER, again.calls), 'the second press read around a seek', planted);
  return { entry, first: replies[a]!, seeked: replies[b]!, raw: arr(played[at]!['track'], 'the track').map((e) => e as JsonObject), hash: track.hash };
}

describe('#5873.5725a356: one track\'s entry reads the same bytes wherever it is read', () => {
  it('#5873.5725a356 the read of one entry is the same bytes in the app and in another copy that holds only the track', () => {
    const app = readAroundASeek();
    expect(app.first['stamped'], `the app answers the read: ${JSON.stringify(app.first).slice(0, 800)}`).toBeTypeOf('number');
    const copy = new Script(PLATFORMER, platformerDocument());
    const loaded = copy.add({ call: 'track', doc: PLATFORMER, load: app.raw }, STEP);
    const read = copy.read(app.hash, app.entry);
    const replies = runShow(bin(), scenario(scratch(), PLATFORMER, copy.calls), 'another copy holding only the track');
    expect(replies[loaded]!['hash'], 'the copy holds the same track').toBe(app.hash);
    expect(JSON.stringify(replies[read]), 'the copy\'s read is the app\'s, byte for byte').toBe(JSON.stringify(app.first));
    expect(seekChangesNothingFailures(app.first, app.seeked, app.entry), 'a seek changes nothing the read answers').toEqual([]);
  }, TIMEOUT);

  it('#5873.5725a356 planted twin: a read that answers from the live session\'s state gives another answer after a seek and fails, naming the entry', () => {
    const planted = readAroundASeek(PLANTED_READS_LIVE_SESSION);
    const failures = seekChangesNothingFailures(planted.first, planted.seeked, planted.entry);
    expect(failures.length, 'the planted read is caught').toBeGreaterThan(0);
    expect(failures.join('\n'), 'the failure names the entry').toContain(`entry {step ${planted.entry.step}, seq ${planted.entry.seq}}`);
  }, TIMEOUT);
});
