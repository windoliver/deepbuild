import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, CONTROL, REPO, TIMEOUT, arr, bakeCall, bakeOf, blocked, brief, contactOf, entryOf, lesson, num, obj, onPiece, sampleAt, secs, stepOf, str, track, useFolders, useShow,
  type JsonObject,
} from './helpers.ts';

const ID = AC[9];
const bin = useShow();
const folder = useFolders();
const FOLEY = join(REPO, 'packs', 'foley-1.0.0');

interface Voice { occurrence: number; start: number; job: string }
function voicesOf(reply: JsonObject | undefined, what: string): Voice[] {
  const r = obj(reply, what);
  if (r['state'] === 'BLOCKED') blocked(`${what}: media_mix is BLOCKED: ${brief(r, 800)}`);
  expect(r['code'], `${what}: media_mix answers a mix: ${brief(r, 1200)}`).toBeUndefined();
  const m = obj(r['mix'], `${what}: mix`);
  return arr(m['voices'] ?? r['voices'], `${what}: voices`).map((v, i) => {
    const o = obj(v, `${what}: voices[${i}]`);
    return { occurrence: num(o['occurrence'], 'its occurrence'), start: num(o['start'], 'its start'), job: typeof o['job'] === 'string' ? o['job'] : str(o['spawn'], 'its spawn') };
  });
}

describe(`${ID} the landing thud starts on the contact occurrence's own sample`, () => {
  it(`${ID} the mix's thud starts on the sample of the book's contact with the page, played through and sought to, and again on a replay of the track`, () => {
    const piece = lesson();
    const list = track();
    const step = stepOf(piece);
    const push = entryOf(list, CONTROL.push);
    const whole = { from: 0, to: push.t + secs(4) };
    const near = { from: push.t + secs(0.3), to: push.t + secs(2) };
    const r = onPiece(bin(), folder(), piece, [
      bakeCall(list),
      { call: 'install_pack', id: 'deepbuild/foley', dir: FOLEY },
      { call: 'media_mix', doc: piece, segments: [whole], track: list },
      { call: 'media_mix', doc: piece, segments: [near], track: list },
    ], 'the fall and its sound');
    const bake = bakeOf(r[0], 'the fall');
    const contact = contactOf(bake, 'the fall');
    const index = bake.rows.indexOf(contact);
    const at = contact.step * step;
    for (const [k, what] of [[2, 'played through'], [3, 'sought to near the landing']] as const) {
      const thud = voicesOf(r[k], what).find((v) => v.occurrence === index);
      expect(thud, `${what}: a voice starts on the contact occurrence ${index}`).toBeDefined();
      expect(sampleAt(thud!.start), `${what}: the thud starts on sample ${sampleAt(at)}, the contact's own`).toBe(sampleAt(at));
    }
    const again = onPiece(bin(), folder(), piece, [
      bakeCall(list),
      { call: 'install_pack', id: 'deepbuild/foley', dir: FOLEY },
      { call: 'media_mix', doc: piece, segments: [whole], track: list },
    ], 'the track replayed');
    const replay = voicesOf(again[2], 'the replay').find((v) => v.occurrence === index);
    expect(replay && sampleAt(replay.start), 'the replay starts the thud on the same sample').toBe(sampleAt(at));
  }, TIMEOUT);
});
