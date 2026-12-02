import { describe, expect, it } from 'vitest';
import {
  AC, DOC, TIMEOUT, arr, bakeCall, bakeOf, dataHashOf, entries, evalAt, lesson, obj, onPiece, secs, str, track, useFolders, useShow, type JsonObject,
} from './helpers.ts';

const ID = AC[14];
const bin = useShow();
const folder = useFolders();

describe(`${ID} replaying the recorded track gives the live run's data hashes and step hashes`, () => {
  it(`${ID} at every entry the replay's evaluated data hash equals the live session's, played and sought, and its step hashes equal the live bake's`, () => {
    const piece = lesson();
    const list = track();
    const times = entries(list).map((e) => e.t);
    const live: JsonObject[] = entries(list).map((e) => ({ call: 'input', panel: 'p1', at: e.t, event: { type: 'control', control: e.control, value: e.value } }));
    const end = times[times.length - 1]! + secs(1);
    const r = onPiece(bin(), folder(), piece, [
      ...live,
      ...times.map((t, i) => ({ ...evalAt(t, { dataHash: true }), ...(i === 0 ? { at: end } : {}) })),
      bakeCall(),
      bakeCall(list),
      ...times.map((t) => evalAt(t, { dataHash: true, track: list })),
      { call: 'determinism', doc: DOC, display_hz: 30, at_times: times, track: list },
    ], 'the live session and its replay');
    const n = live.length;
    const appended = r.slice(0, n).flatMap((x) => (Array.isArray(x['appended']) ? x['appended'] : []));
    expect(appended.length, 'each live input appends its entry').toBe(n);
    const [liveBake, replayBake] = [bakeOf(r[n + times.length], 'the live session\'s bake'), bakeOf(r[n + times.length + 1], 'the replay\'s bake')];
    expect(replayBake.hashes, 'the replay\'s physics step hashes equal the live run\'s').toEqual(liveBake.hashes);
    const k = n + times.length + 2;
    const inLive = times.map((t, i) => dataHashOf(r[n + i], `the live session at ${t}`));
    const sought = times.map((t, i) => dataHashOf(r[k + i], `the replay at ${t}`));
    const frames = arr(obj(r[k + times.length], 'determinism')['frames'], 'determinism.frames').map((f, i) => obj(f, `frames[${i}]`));
    const failures = frames.flatMap((f, i) => {
      const [play, seek] = [str(obj(f['play'], 'play')['data_hash'] ?? null, 'play.data_hash'), str(obj(f['seek'], 'seek')['data_hash'] ?? null, 'seek.data_hash')];
      return [...(play !== seek ? [`at ${times[i]}: played ${play}, sought ${seek}`] : []), ...(seek !== sought[i] ? [`at ${times[i]}: determinism ${seek}, eval ${sought[i]}`] : []), ...(sought[i] !== inLive[i] ? [`at ${times[i]}: the replay ${sought[i]}, the live session ${inLive[i]}`] : [])];
    });
    expect(failures, 'each entry: the live session, the replay sought and played').toEqual([]);
  }, TIMEOUT);
});
