import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLICKS, Script, TIMEOUT, arr, at, atSeconds, criterion, followingOf, none, presented, runShow, scenario, show, str, useShow, useTemp, type JsonObject } from './helpers.ts';
import { circling } from './fixtures.ts';

const CRITERION = "The input track's hash and every evaluated data hash are equal through a session with follow used and unused, and an export of that session has the same frame hashes";
const AC = criterion(5, CRITERION);

const bin = useShow();
const temp = useTemp();
const RATE: [number, number] = [6, 1];
const ENTRIES = [{ at: atSeconds(1.5), value: 0.5 }, { at: atSeconds(3.5), value: 1.5 }];
const TIMES = [0, 1, 2, 3, 4, 5.5].map(atSeconds);

interface Recorded { following: ReturnType<typeof followingOf>; track: JsonObject[]; hash: string; data: string[]; frames: string[] }
function session(used: boolean): Recorded {
  const f = circling(used ? 7 : 8, { lift: true, span: '6s' });
  const s = new Script();
  const shown = s.present(f.id, f.document);
  if (used) s.follow('mid', atSeconds(0.5));
  s.control('lift', ENTRIES[0]!.value, ENTRIES[0]!.at);
  if (used) s.follow('wide', atSeconds(2.5));
  s.control('lift', ENTRIES[1]!.value, ENTRIES[1]!.at);
  const held = s.scope(atSeconds(4));
  const track = s.track(f.id, atSeconds(6));
  const hashes = TIMES.map((t) => s.dataHash(f.id, t));
  const exported = s.exportFrames(f.id, join(temp(), 'frames'), RATE);
  const what = `AC5 the session with follow ${used ? 'used' : 'unused'}`;
  const r = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), what);
  presented(r[shown], `${what}: the truck with a lift slider`);
  expect(at(r[exported], 'outcome'), `${what}: the session is exported: ${show(r[exported], 800)}`).toBe('exported');
  return {
    following: followingOf(r[held], `${what}: at 4 s`),
    track: arr(at(r[track], 'track'), `${what}: track`) as JsonObject[],
    hash: str(at(r[track], 'hash'), `${what}: the track's hash`),
    data: hashes.map((i, k) => str(at(r[i], 'data_hash'), `${what}: the data hash at ${TIMES[k]! / FLICKS} s`)),
    frames: arr(at(r[exported], 'receipt', 'frame_hashes'), `${what}: the export's frame hashes`).map((h, k) => str(h, `${what}: frame ${k}'s hash`)),
  };
}

describe(`${AC} a session with follow used and unused`, () => {
  it(`${AC} the input track's hash, every evaluated data hash and the export's frame hashes are the same with follow used and unused`, () => {
    const used = session(true);
    const unused = session(false);
    expect(used.following, 'with follow used, state.following holds the truck at wide at 4 s').toEqual({ entity: 'truck', distance: 'wide' });
    expect(unused.following, 'with follow unused, state.following is null').toBeNull();
    expect(unused.track.length, 'the session is real: the track holds the two slider entries').toBe(2);
    expect(new Set(unused.data).size, 'the session is real: its evaluated data differs across its times').toBeGreaterThan(1);
    expect(unused.frames.length, 'the export holds a frame per sixth of a second for 6 s').toBe(36);
    const failures: string[] = [];
    if (used.hash !== unused.hash) failures.push(`the input track's hash is ${used.hash} with follow used, ${unused.hash} unused; used holds ${show(used.track, 600)}`);
    TIMES.forEach((t, k) => { if (used.data[k] !== unused.data[k]) failures.push(`the evaluated data hash at ${t / FLICKS} s is ${used.data[k]} with follow used, ${unused.data[k]} unused`); });
    if (used.frames.length !== unused.frames.length) failures.push(`the export holds ${used.frames.length} frames with follow used, ${unused.frames.length} unused`);
    unused.frames.forEach((h, k) => { if (used.frames[k] !== h) failures.push(`exported frame ${k} hashes ${used.frames[k]} with follow used, ${h} unused`); });
    none(failures, 'AC5 the hashes with follow used against unused');
  }, TIMEOUT);
});
