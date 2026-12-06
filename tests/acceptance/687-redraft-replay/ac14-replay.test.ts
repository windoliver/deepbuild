import { describe, expect, it } from 'vitest';
import {
  AC, DOC, TIMEOUT, arr, bakeCall, bakeOf, brief, dataHashOf, entries, evalAt, isObject, lesson, obj, onPiece, secs, str, track, useFolders, useShow, type JsonObject, type JsonValue,
} from '../687/helpers.ts';

const ID = AC[14];
const bin = useShow();
const folder = useFolders();

function classOf(piece: JsonObject, control: string): string {
  const c = obj(obj(piece['controls'], 'the lesson: controls')[control], `the lesson: controls.${control}`);
  if (typeof c['class'] === 'string') return c['class'];
  return c['variant'] !== undefined ? 'view' : 'document';
}

function appendedFailures(piece: JsonObject, sent: readonly { control: string; value: JsonValue }[], replies: readonly JsonObject[]): string[] {
  return sent.flatMap((s, i) => {
    const appended = Array.isArray(replies[i]!['appended']) ? (replies[i]!['appended'] as JsonValue[]) : null;
    if (!appended) return [`input ${i} (${s.control} = ${brief(s.value)}) answers no appended list: ${brief(replies[i], 600)}`];
    if (classOf(piece, s.control) !== 'document') {
      return appended.length === 0 ? [] : [`input ${i} (${s.control} = ${brief(s.value)}), a view-class control, appends ${brief(appended, 600)}`];
    }
    const e = appended.length === 1 && isObject(appended[0]) ? appended[0] : null;
    return e && e['control'] === s.control && JSON.stringify(e['value']) === JSON.stringify(s.value)
      ? []
      : [`input ${i} (${s.control} = ${brief(s.value)}), a document-class control, appends ${brief(appended, 600)}, not one entry of its control and value`];
  });
}

describe(`${ID} replaying the recorded track gives the live run's data hashes and step hashes`, () => {
  it(`${ID} at every entry the replay's evaluated data hash equals the live session's, played and sought, and its step hashes equal the live bake's`, () => {
    const piece = lesson();
    const list = track();
    const times = entries(list).map((e) => e.t);
    const sent = entries(list).map((e) => ({ control: e.control, value: e.value }));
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
    expect(appendedFailures(piece, sent, r.slice(0, n)), 'each document-class live input appends its entry, and each view-class one appends none').toEqual([]);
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
