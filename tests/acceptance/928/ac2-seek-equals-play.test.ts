import { describe, it } from 'vitest';
import { AC, SAMPLE, TIMEOUT, asset, emitterBlocks, f32le, failsNaming, flicks, mediaMixCall, mixOf, none, once, pcmOf, prebuildShow, runShow, secs, sha256, useTemp, voiceBlocks, type ShowPlanted } from './helpers.ts';
import { CAVE, KART, SEEK_SECONDS, engineTone, sampledTimes, seekDoc } from './fixtures.ts';

prebuildShow();
const temp = useTemp();

const READ_RESTARTS = 'doppler_read_restarts_at_seek';
const SEEKS = 20;
const SEEK_LENGTH = secs(0.25);

function seekFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of the kart and two cave voices with doppler and zones on${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const doc = seekDoc(asset(evidence, engineTone(SEEK_SECONDS)));
  const straight = [{ from: 0, to: secs(SEEK_SECONDS), write: true }];
  const times = sampledTimes(SEEKS, secs(SEEK_SECONDS) - SEEK_LENGTH, 928);
  const seeks = times.map((t) => [{ from: t, to: t + SEEK_LENGTH }]);
  const replies = runShow(evidence, [mediaMixCall(doc, straight), ...seeks.map((s) => mediaMixCall(doc, s))], what, planted);
  const straightMix = mixOf(replies[0]!, straight, `${what}, played`);
  const played = pcmOf(evidence, straightMix.segments[0]!, `${what}, played`);
  const on: string[] = [];
  if (!emitterBlocks(straightMix, KART, `${what}, played`).some((r) => r.pitch !== 1)) on.push(`${what}: emitter ${KART} reads a pitch ratio of 1 in every block, so doppler is not on`);
  if (!voiceBlocks(straightMix, `${what}, played`).some((v) => v.blocks.some((r) => r.sends[CAVE] !== undefined))) on.push(`${what}: no voice sends to bus ${CAVE}, so the zones are not on`);
  return [...on, ...seeks.flatMap((s, k) => {
    const g = mixOf(replies[k + 1]!, s, `${what}, seek ${k}`).segments[0]!;
    const playedHash = sha256(f32le(played, g.first, g.first + g.frames));
    return g.sha256 === playedHash ? [] : [`${what}: seek ${k} to ${flicks(s[0]!.from)} flicks (sample ${g.first}, ${(s[0]!.from / SAMPLE / 48_000).toFixed(4)} s) renders samples hashing ${g.sha256}, not the played ${playedHash}`];
  })];
}

const own = once(() => seekFailures());

describe(`${AC[2]} seeking equals playing with doppler and zones on`, () => {
  it(`${AC[2]} each of 20 sampled seeks, each its own call, renders the same samples by hash as playing straight through`, () => {
    none(own(), 'every seek renders the played samples');
  }, TIMEOUT);

  it(`${AC[2]} a planted voice whose read position restarts at a seek (${READ_RESTARTS}) renders other samples and fails, naming the seek`, () => {
    none(own(), 'the real mix\'s seeks pass');
    failsNaming(seekFailures(READ_RESTARTS), /seek \d+ to [\d,]+ flicks \(sample \d+/, `the scenario's planted ${READ_RESTARTS}`);
  }, TIMEOUT);
});
