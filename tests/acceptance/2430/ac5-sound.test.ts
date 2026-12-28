import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import {
  AC, STILL_SIZE, TIMEOUT, canvasFrame, clipMade, deliversClips, encodeClip, evidenceFiles, failsNaming, frameNames, handlersOf, job, motionArgs, newEvidence,
  none, notDone, openWorld, pngOf, sha256, shaOf, show, statusOf, still, stored,
} from './helpers.ts';

const FRAMES = 12;
const WHAT = 'the clip with sound';
const PROMPT = 'the wanderer stands and hums';

const soundIn = (bytes: Buffer): string | null => {
  const head = bytes.subarray(0, 12).toString('latin1');
  if (head.startsWith('RIFF') && head.slice(8) === 'WAVE') return 'a WAVE file';
  if (/^(fLaC|OggS|ID3|FORM|caff)/.test(head)) return `a ${head.slice(0, 4)} file`;
  return head.slice(4, 8) === 'ftyp' && handlersOf(bytes).includes('soun') ? 'a movie with a sound track' : null;
};

async function soundProblems(plant?: string): Promise<string[]> {
  const clip = encodeClip(Array.from({ length: FRAMES }, () => canvasFrame({})), true);
  if (!handlersOf(clip).includes('soun')) throw Error(`BLOCKED: the recorded clip holds no sound track to drop; its tracks are ${show(handlersOf(clip))}`);
  const w = await openWorld(plant ? { plant } : {});
  deliversClips(w, { [PROMPT]: clip });
  const args = motionArgs(w, PROMPT, pngOf(still()), STILL_SIZE, { action: 'stands and hums', loop: false, duration: FRAMES / 24 });
  const before = evidenceFiles(w);
  const r = await job(w, args);
  if (statusOf(r) !== 'done') return [notDone(r, WHAT)];
  const problems: string[] = [];
  const names = Object.keys(r.value.outputs ?? {}).sort();
  const want = [...frameNames(r), 'clip', 'record', 'request'].sort();
  if (show(names) !== show(want) || frameNames(r).length !== FRAMES) problems.push(`${WHAT}: the outputs are ${show(names)}, not the ${FRAMES} frames, clip, record and request`);
  for (const p of newEvidence(w, before)) {
    const sound = soundIn(readFileSync(p));
    if (sound) problems.push(`${WHAT}: the evidence store holds ${sound} under ${p.split('/').slice(-2).join('')}`);
  }
  const asset = shaOf(r, 'clip');
  const kept = stored(w, asset);
  if (!kept || sha256(kept) !== asset) problems.push(`${WHAT}: the evidence store holds no clip under ${asset || 'no hash'}`);
  else {
    const tracks = handlersOf(kept);
    if (tracks.includes('soun')) problems.push(`${WHAT}: the stored clip ${asset} holds a sound track: its tracks are ${show(tracks)}`);
    if (!tracks.includes('vide')) problems.push(`${WHAT}: the stored clip ${asset} holds no video track: its tracks are ${show(tracks)}`);
  }
  for (const name of [...frameNames(r), 'record']) {
    const named = clipMade(w, r, name).asset;
    if (named !== asset) problems.push(`${WHAT}: ${name}'s made_by.clip.asset is ${show(named)}, not the stored clip ${asset}`);
  }
  const hits = w.provider.hits.length;
  const again = await job(w, args);
  const calls = w.provider.hits.slice(hits).map((h) => `${h.method} ${h.path}`);
  if (calls.length) problems.push(`${WHAT}: the rerun with the same key made a call: ${calls.join(', ')}`);
  if (statusOf(again) !== 'done' || shaOf(again, 'clip') !== asset) problems.push(`${WHAT}: the rerun with the same key isn't done with the same clip ${asset}: ${again.text.slice(0, 800)}`);
  return problems;
}

describe(`${AC[5]} a clip's sound is dropped, the clip is kept by hash, and a rerun makes no call`, () => {
  it(`${AC[5]} a recorded clip with a sound track stores its video alone, no sound anywhere in the evidence store and no output beyond the frames, clip, record and request; every made_by names the clip's hash, and a rerun with the same key calls nothing`, async () => {
    none(await soundProblems(), 'the clip with sound');
  }, TIMEOUT);

  it(`${AC[5]} planted clip-keeps-sound stores the provider's file whole, sound included, and the criterion catches it`, async () => {
    failsNaming(await soundProblems('clip-keeps-sound'), /holds (a sound track|a movie with a sound track)/, 'the clip with sound under clip-keeps-sound');
  }, TIMEOUT);
});
