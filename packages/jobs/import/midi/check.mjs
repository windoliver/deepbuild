import { readSmf } from './smf.mjs';

const FLICKS = 705_600_000;
const PER_SAMPLE = 14_700n;

const roundDiv = (n, d) => {
  const q = n / d;
  return 2n * (n - q * d) >= d ? q + 1n : q;
};

function fileNotes(smf) {
  const all = [];
  smf.tracks.forEach((t, track) => t.events.forEach((e, i) => all.push({ ...e, track, i })));
  all.sort((a, b) => a.tick - b.tick || a.track - b.track || a.i - b.i);
  const tempos = all.filter((e) => e.meta === 0x51 && e.data.length >= 3).map((e) => ({ tick: e.tick, us: (e.data[0] << 16) | (e.data[1] << 8) | e.data[2] }));
  const open = new Map();
  const notes = [];
  for (const e of all) {
    const k = `${e.track} ${e.channel} ${e.a}`;
    if (e.kind === 0x90 && e.b > 0) (open.get(k) ?? open.set(k, []).get(k)).push(e);
    else if (e.kind === 0x80 || e.kind === 0x90) {
      const on = open.get(k)?.shift();
      if (on && e.tick > on.tick) notes.push({ track: on.track, channel: on.channel, key: on.a, tick: on.tick });
    }
  }
  for (const held of open.values()) for (const on of held) if (smf.tracks[on.track].end > on.tick) notes.push({ track: on.track, channel: on.channel, key: on.a, tick: on.tick });
  notes.sort((a, b) => a.tick - b.tick || a.track - b.track || a.channel - b.channel || a.key - b.key);
  const sampleAt = (tick) => {
    let us = 500_000n;
    let from = 0n;
    let sum = 0n;
    for (const t of tempos) {
      if (t.tick >= tick) break;
      sum += us * (BigInt(t.tick) - from);
      from = BigInt(t.tick);
      us = BigInt(t.us);
    }
    sum += us * (BigInt(tick) - from);
    return roundDiv(sum * 48n, 1000n * BigInt(smf.division));
  };
  return notes.map((n) => ({ ...n, sample: sampleAt(n.tick) }));
}

function onsetOf(segments, at) {
  if (typeof at === 'number') return at;
  const text = String(at ?? '');
  if (/^-?[0-9.]+s$/.test(text)) return Number(text.slice(0, -1)) * FLICKS;
  const m = /^([0-9]+):([0-9.]+)b?$/.exec(text);
  if (!m) return NaN;
  const [bar, beat] = [Number(m[1]), Number(m[2])];
  let start = Number(String(segments[0]?.at ?? '0s').replace(/s$/, '')) * FLICKS;
  let first = 1;
  for (const [i, s] of segments.entries()) {
    const perBar = s.meter[0];
    const next = segments[i + 1];
    const bars = s.span / perBar;
    if (!next || bar < first + bars) return start + ((60 * ((bar - first) * perBar + beat - 1)) / s.bpm) * FLICKS;
    start += ((60 * s.span) / s.bpm) * FLICKS;
    first += bars;
  }
  return NaN;
}

export function onsetsHold(fileBytes, fragmentBytes) {
  let doc;
  try { doc = JSON.parse(Buffer.from(fragmentBytes).toString('utf8')); } catch (e) { return `the fragment isn't JSON: ${e.message}`; }
  const score = Object.values(doc?.items ?? {}).find((i) => i?.kind === 'score.music@1');
  const segments = doc?.tempo_map?.segments;
  if (!score || !Array.isArray(segments) || !segments.length) return 'the fragment holds no score.music@1 item with a tempo map';
  const notes = fileNotes(readSmf(fileBytes));
  const events = Object.entries(score.params?.events ?? {});
  if (events.length !== notes.length) return `the score holds ${events.length} notes, and the file ${notes.length}`;
  for (const [k, [id, e]] of events.entries()) {
    const n = notes[k];
    const where = `the note ${id} at ${e.at} (track ${n.track}, tick ${n.tick}, key ${n.key})`;
    const t = onsetOf(segments, e.at);
    if (!Number.isFinite(t)) return `${where} has an onset the score's tempo map doesn't resolve`;
    if (e.pitch !== n.key) return `${where} is pitch ${e.pitch} in the score`;
    const sample = roundDiv(BigInt(Math.round(t)), PER_SAMPLE);
    if (sample !== n.sample) return `${where} starts at sample ${sample} through the score's tempo map, and the file puts it at sample ${n.sample} at 48 kHz`;
  }
  return undefined;
}
