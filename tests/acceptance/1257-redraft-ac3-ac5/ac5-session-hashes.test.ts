import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FLICKS, Script, TIMEOUT, arr, atSeconds, cameraOf, criterion, dist, fmt, isObject, none, presented, pt, requireMetal, runShow, scenario,
  selectionOf, show, useShow, useTemp, type JsonObject, type JsonValue,
} from './helpers.ts';
import { CONTROLS, FILM_BLANK_COVERAGE, MOVER, SESSION_PIECE, SIZE, VIEW, VIEW_DISTANCE, followPiece, groundShares, moverCentreAt, moverClick } from './fixtures.ts';

const CRITERION = "The input track's hash and every evaluated data hash are equal through a session with follow used and unused, and an export of that session has the same frame hashes";
const AC = criterion(5, CRITERION);

const bin = useShow();
const temp = useTemp();

const CLICK_AT = atSeconds(0.2);
const CLICK = moverClick(CLICK_AT / FLICKS);
const FOLLOW_AT = atSeconds(0.6);
const CLOSE_AT = atSeconds(2);
const WATCHED = [atSeconds(1.8), atSeconds(2.9)];
const FOLLOW_LAG = 3;
const STAMP_STEP = FLICKS / SESSION_PIECE.rate[0];

interface Run { replies: JsonObject[]; shown: number; selected: number; watched: number[]; follows: number[]; track: number; hashes: number[]; exported: number }
function session(used: boolean): Run {
  const piece = followPiece(2, { moving: true, session: true });
  const s = new Script();
  const shown = s.present(piece.id, piece.document);
  s.click(CLICK, CLICK_AT);
  const selected = s.scope(atSeconds(0.45));
  const follows: number[] = [];
  if (used) follows.push(s.control(CONTROLS.mid, 1, FOLLOW_AT));
  else s.move([SIZE[0] - 4, 4], FOLLOW_AT);
  s.control(CONTROLS.lift, SESSION_PIECE.entries[0]!.value, SESSION_PIECE.entries[0]!.t);
  const watched = [s.scope(WATCHED[0]!)];
  if (used) follows.push(s.control(CONTROLS.close, 1, CLOSE_AT));
  else s.move([SIZE[0] - 8, 8], CLOSE_AT);
  watched.push(s.scope(WATCHED[1]!));
  s.control(CONTROLS.lift, SESSION_PIECE.entries[1]!.value, SESSION_PIECE.entries[1]!.t);
  const track = s.track(piece.id, atSeconds(3.5));
  const hashes = SESSION_PIECE.times.map((t) => s.dataHash(piece.id, t));
  const exported = s.exportFrames(piece.id, join(temp(), 'frames'), SESSION_PIECE.rate);
  const replies = runShow(bin(), scenario(temp(), piece.id, SIZE, s.calls), `the circling block's session with follow ${used ? 'used' : 'unused'}`);
  return { replies, shown, selected, watched, follows, track, hashes, exported };
}

interface Recorded { entries: JsonObject[]; trackHash: JsonValue | undefined; data: (JsonValue | undefined)[]; outcome: JsonValue | undefined; frames: JsonValue[] }
const member = (v: JsonValue | undefined, ...keys: string[]): JsonValue | undefined => keys.reduce<JsonValue | undefined>((cur, k) => (isObject(cur) ? cur[k] : undefined), v);
function recorded(x: Run): Recorded {
  const list = member(x.replies[x.track], 'track');
  const frames = member(x.replies[x.exported], 'receipt', 'frame_hashes');
  return {
    entries: Array.isArray(list) ? list.filter(isObject) : [], trackHash: member(x.replies[x.track], 'hash'),
    data: x.hashes.map((i) => member(x.replies[i], 'data_hash')), outcome: member(x.replies[x.exported], 'outcome'), frames: Array.isArray(frames) ? frames : [],
  };
}
const seconds = (t: number): string => `${fmt(t / FLICKS)} s`;
function differences(used: Recorded, unused: Recorded): string[] {
  const out: string[] = [];
  if (used.trackHash !== unused.trackHash) {
    const known = new Set(unused.entries.map((e) => JSON.stringify(e)));
    out.push(`the input track's hash differs: ${String(used.trackHash)} with follow used, ${String(unused.trackHash)} unused; entries only with follow used: ${show(used.entries.filter((e) => !known.has(JSON.stringify(e))), 1200)}`);
  }
  SESSION_PIECE.times.forEach((t, k) => {
    if (used.data[k] !== unused.data[k]) out.push(`the evaluated data hash at ${seconds(t)} differs: ${String(used.data[k])} with follow used, ${String(unused.data[k])} unused`);
  });
  const k = used.frames.findIndex((h, i) => h !== unused.frames[i]);
  if (k >= 0 || used.frames.length !== unused.frames.length) out.push(`the export's frame hashes differ${k >= 0 ? ` at frame ${k}: ${String(used.frames[k])} with follow used, ${String(unused.frames[k])} unused` : `: ${used.frames.length} frames to ${unused.frames.length}`}`);
  return out;
}

describe(`${AC} a session with follow used and unused`, () => {
  it(`${AC} the input track's hash, every evaluated data hash and the export's frame hashes are equal through the session with follow used and unused`, () => {
    requireMetal();
    const ground = groundShares();
    expect(ground.off, `the two ground halves fill the document camera's frame: ${show(ground)}`).toBe(0);
    expect(Math.max(ground.west, ground.east), `no one ground half holds ${FILM_BLANK_COVERAGE * 100}% of the frame, film.blank's coverage: ${show(ground)}`).toBeLessThan(FILM_BLANK_COVERAGE);
    const used = session(true);
    const unused = session(false);
    const sessionFailures: string[] = [];
    for (const [name, x] of [['used', used], ['unused', unused]] as const) {
      presented(x.replies[x.shown]!, `the circling block (follow ${name})`);
      expect(selectionOf(x.replies[x.selected]!, `the click on the block (follow ${name})`), `the click at ${show(CLICK)} px picks the block (follow ${name})`).toEqual([MOVER.id]);
    }
    used.watched.forEach((i, n) => {
      const at = WATCHED[n]!;
      const pose = cameraOf(used.replies[i]!, `the scope at ${seconds(at)} with follow used`);
      const centre = moverCentreAt(at / FLICKS);
      if (dist(pose.target, centre) > FOLLOW_LAG) sessionFailures.push(`with follow used, at ${seconds(at)} the view's target is ${pt(pose.target)}; the block's centre is near ${pt(centre)}, ${fmt(dist(pose.target, VIEW.target))} m from the document's target: follow is not in use`);
    });
    unused.watched.forEach((i, n) => {
      const at = WATCHED[n]!;
      const pose = cameraOf(unused.replies[i]!, `the scope at ${seconds(at)} with follow unused`);
      if (dist(pose.target, VIEW.target) > 1e-6 || Math.abs(pose.distance - VIEW_DISTANCE) > 1e-6) sessionFailures.push(`with follow unused, at ${seconds(at)} the camera is at ${pt(pose.position)} looking at ${pt(pose.target)}; the document's camera is at ${pt(VIEW.position)} looking at ${pt(VIEW.target)}`);
    });
    const [near1, near2] = used.watched.map((i) => cameraOf(used.replies[i]!, 'a scope with follow used').distance);
    if (!(near2! < near1! - 1)) sessionFailures.push(`with follow used the camera's distance is ${fmt(near1!)} m at ${seconds(WATCHED[0]!)} and ${fmt(near2!)} m at ${seconds(WATCHED[1]!)}: the switch to close at ${seconds(CLOSE_AT)} brought it no nearer`);
    none(sessionFailures, 'the session uses follow on one side and not the other');

    const a = recorded(used);
    const b = recorded(unused);
    for (const [name, rec, x] of [['used', a, used], ['unused', b, unused]] as const) {
      expect(rec.entries.map((e) => [e['control'], e['value']]), `the session with follow ${name} records the slider's two entries and nothing else`)
        .toEqual(SESSION_PIECE.entries.map((e) => [CONTROLS.lift, e.value]));
      rec.entries.forEach((e, n) => {
        const t = typeof e['t'] === 'number' ? e['t'] : -1;
        const want = SESSION_PIECE.entries[n]!.t;
        expect(t >= want && t <= want + 2 * STAMP_STEP, `the slider's entry ${n + 1} (follow ${name}) is stamped at ${seconds(t)}, at or within two 1/6 s steps after its input at ${seconds(want)}`).toBe(true);
      });
      expect(typeof rec.trackHash === 'string' && /^[0-9a-f]{64}$/.test(rec.trackHash), `the session with follow ${name} has an input track hash: ${show(rec.trackHash)}`).toBe(true);
      expect(rec.data.every((h) => typeof h === 'string' && h.length >= 32), `the session with follow ${name} has an evaluated data hash at each of ${SESSION_PIECE.times.map(seconds).join(', ')}: ${show(rec.data)}`).toBe(true);
      expect(new Set([rec.data[1], rec.data[2], rec.data[3], rec.data[4]]).size, `the evaluated data differs at 0.5, 1.5, 2.5 and 3.5 s as the block circles and the slider moves (follow ${name})`).toBe(4);
      expect(rec.outcome, `the session with follow ${name} is exported: ${show(x.replies[x.exported], 800)}`).toBe('exported');
      expect(rec.frames.length, `the export with follow ${name} hashes each of its ${SESSION_PIECE.frames} frames`).toBe(SESSION_PIECE.frames);
      expect(new Set(rec.frames).size, `the export's frames differ as the block circles (follow ${name})`).toBeGreaterThan(SESSION_PIECE.frames / 2);
    }
    used.follows.forEach((i, n) => {
      expect(arr(used.replies[i]!['appended'] ?? [], `the follow press at ${seconds([FOLLOW_AT, CLOSE_AT][n]!)}: appended`), `the follow press at ${seconds([FOLLOW_AT, CLOSE_AT][n]!)} appends no entry to the input track`).toEqual([]);
    });

    none(differences(a, b), 'the session with follow used against it unused');
  }, TIMEOUT);
});
