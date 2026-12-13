import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, asksOf, buildPiece, failsNaming, message, none, openLive, play, playedFailures, replay, runFile, show, stored, type Json, type Live, type Template,
} from './helpers.ts';

const STEPS = 600;
const MOTH: Template = { template: 'A moth resting on a {wall} wall.', slots: { wall: ['brick', 'plaster'] }, per_minute: 60 };

async function judgeMissing(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    piece = buildPiece({ templates: { moth: MOTH }, images: ['shown'], asks: [{ step: 2, template: 'moth', values: [0], shows: 'shown' }] });
  } catch (e) { return [message(e)]; }
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the recorded play');
  if (out.length) return out;
  const answer = asksOf(r)[0];
  const hash = String(answer?.sha256);
  const run = runFile(l, r.run);
  if (answer?.state !== 'ready' || !stored(l.w, hash) || !(Array.isArray(run?.hashes) && run.hashes.includes(hash))) return [`the play's ask didn't settle ready with its picture in the store and in the run file's hashes: ${show(r.asks)} ${show(run?.hashes)}`];
  const whole = await replay(l, String(r.run));
  if (whole.status !== 'done') return [`with every picture in the store, the replay of ${String(r.run)} didn't end done: ${show(whole, 600)}`];
  rmSync(join(l.w.base.root, 'evidence', hash.slice(0, 2), hash.slice(2)), { force: true });
  if (stored(l.w, hash)) return [`the answer ${hash} is still in the evidence store after it was removed`];
  for (const seek of [undefined, STEPS - 1]) {
    const s = await replay(l, String(r.run), seek);
    const what = seek === undefined ? 'the replay' : `the replay sought to step ${seek}`;
    if (s.status !== 'BLOCKED' || s.hash !== hash) out.push(`${what} with ${hash} missing from the store didn't end BLOCKED naming that hash: ${show(s, 600)}`);
    if (s.frames !== undefined || s.frame !== undefined) out.push(`${what} with ${hash} missing from the store drew frames: ${show(s.frames ?? s.frame, 300)}`);
  }
  return out;
}

describe(`${AC[8]} a replay whose picture is missing from the store ends BLOCKED, naming the hash, and never draws something else in its place`, () => {
  it(`${AC[8]} once the answer's picture is removed from the evidence store, live.replay and a seek of the run each end BLOCKED naming its hash, with no frame drawn`, async () => {
    none(await judgeMissing(), 'a replay with its picture missing');
  }, TIMEOUT);

  it(`${AC[8]} the planted live-replay-draws-missing, which draws the fallback in its place and ends done, fails it`, async () => {
    failsNaming(await judgeMissing('live-replay-draws-missing'), /didn't end BLOCKED naming that hash|drew frames/, 'live-replay-draws-missing');
  }, TIMEOUT);
});
