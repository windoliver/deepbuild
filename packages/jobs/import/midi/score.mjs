import { readSmf, refusal } from './smf.mjs';

const DEFAULT_TEMPO = 500_000;
const DROPPED = { 0xa0: 'key_pressure', 0xb0: 'control_change', 0xd0: 'channel_pressure', 0xe0: 'pitch_bend' };

function merged(smf) {
  const all = [];
  smf.tracks.forEach((t, track) => t.events.forEach((e, i) => all.push({ ...e, track, i })));
  return all.sort((a, b) => a.tick - b.tick || a.track - b.track || a.i - b.i);
}

function notesOf(smf, events) {
  const program = new Array(16).fill(0);
  const sounding = new Map();
  const notes = [];
  const issues = [];
  const dropped = {};
  for (const e of events) {
    if (e.kind === 0xc0) program[e.channel] = e.a;
    else if (e.kind === 0x90 && e.b > 0) {
      const k = `${e.track} ${e.channel} ${e.a}`;
      if (!sounding.has(k)) sounding.set(k, []);
      sounding.get(k).push({ track: e.track, channel: e.channel, key: e.a, vel: e.b, on: e.tick, program: program[e.channel] });
    } else if (e.kind === 0x80 || e.kind === 0x90) {
      const held = sounding.get(`${e.track} ${e.channel} ${e.a}`);
      const n = held?.shift();
      if (n) notes.push({ ...n, off: e.tick });
    } else if (DROPPED[e.kind]) dropped[DROPPED[e.kind]] = (dropped[DROPPED[e.kind]] ?? 0) + 1;
  }
  for (const held of sounding.values()) {
    for (const n of held) {
      const off = smf.tracks[n.track].end;
      issues.push({ code: 'note_unended', track: n.track, tick: n.on, what: `the note ${n.key} on channel ${n.channel + 1} of track ${n.track} at tick ${n.on} has no note-off, so it ends at its track's end, tick ${off}` });
      notes.push({ ...n, off });
    }
  }
  const kept = notes.filter((n) => {
    if (n.off > n.on) return true;
    issues.push({ code: 'note_empty', track: n.track, tick: n.on, what: `the note ${n.key} on channel ${n.channel + 1} of track ${n.track} at tick ${n.on} ends where it starts, so it isn't imported` });
    return false;
  });
  kept.sort((a, b) => a.on - b.on || a.track - b.track || a.channel - b.channel || a.key - b.key || a.off - b.off);
  return { notes: kept, issues, dropped };
}

function changesOf(events) {
  const at = new Map();
  for (const e of events) {
    if (e.meta === 0x51 && e.data.length >= 3) (at.get(e.tick) ?? at.set(e.tick, {}).get(e.tick)).us = (e.data[0] << 16) | (e.data[1] << 8) | e.data[2];
    if (e.meta === 0x58 && e.data.length >= 2) (at.get(e.tick) ?? at.set(e.tick, {}).get(e.tick)).meter = [e.data[0], 2 ** e.data[1]];
  }
  return [...at.entries()].sort((a, b) => a[0] - b[0]);
}

export const bpmOf = (us, d) => (60_000_000 / us) * (d / 4);

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

function partMeter(ticks, [, d], q) {
  const whole = Math.round(ticks * d);
  const g = gcd(whole, 4 * q * d);
  const [n0, d0] = [whole / g, (4 * q * d) / g];
  const den = (d * d0) / gcd(d, d0);
  return [(n0 * den) / d0, den];
}

export function sectionsOf(smf, events, end, plant) {
  const q = smf.division;
  const pieces = [];
  let state = { tick: 0, us: DEFAULT_TEMPO, meter: [4, 4], origin: 0 };
  const per = ([n, d]) => (4 * q * n) / d;
  const push = (tick, us, meter, span) => {
    const last = pieces.at(-1);
    if (last && last.us === us && last.meter[0] === meter[0] && last.meter[1] === meter[1]) last.span += span;
    else pieces.push({ tick, us, meter, span });
  };
  const lay = (from, to, { us, meter, origin }) => {
    const bar = per(meter);
    for (let at = from; at < to;) {
      const into = (at - origin) % bar;
      const whole = into === 0 ? Math.floor((to - at) / bar) : 0;
      if (whole > 0) {
        push(at, us, meter, whole * meter[0]);
        at += whole * bar;
        continue;
      }
      const head = Math.min(at - into + bar, to);
      const part = partMeter(head - at, meter, q);
      push(at, us, part, part[0]);
      at = head;
    }
  };
  for (let [tick, change] of changesOf(events)) {
    const us = plant === 'ignores_tempo_change' ? state.us : (change.us ?? state.us);
    const meter = change.meter ?? state.meter;
    const meterChanged = meter[0] !== state.meter[0] || meter[1] !== state.meter[1];
    if (us === state.us && !meterChanged) continue;
    if (plant === 'moves_change_to_bar_line') tick = Math.max(state.tick, tick - ((tick - state.origin) % per(state.meter)));
    lay(state.tick, tick, state);
    state = { tick, us, meter, origin: meterChanged ? tick : state.origin };
  }
  const bar = per(state.meter);
  const last = Math.max(end, state.tick + 1);
  lay(state.tick, state.origin + Math.ceil((last - state.origin) / bar) * bar, state);
  let [first, beats] = [1, 0];
  return pieces.map((p) => {
    const s = { ...p, bar: first, beats };
    first += p.span / p.meter[0];
    beats += p.span;
    return s;
  });
}

export function positionOf(sections, division, tick) {
  const s = sections.findLast((x) => x.tick <= tick);
  const den = 4 * division;
  const num = (tick - s.tick) * s.meter[1];
  const bar = Math.floor(num / (den * s.meter[0]));
  return { bar: s.bar + bar, beat: 1 + (num - bar * den * s.meter[0]) / den, x: s.beats + num / den };
}

export function sampleOf(sections, division, tick) {
  const runs = sections.filter((s, i) => i === 0 || s.us !== sections[i - 1].us);
  const scaled = runs.reduce((sum, s, i) => {
    const to = Math.min(tick, runs[i + 1]?.tick ?? tick);
    return to > s.tick ? sum + BigInt(to - s.tick) * BigInt(s.us) : sum;
  }, 0n) * 48n;
  const per = BigInt(division) * 1000n;
  return Number((2n * scaled + per) / (2n * per));
}

export const programName = (p) => String(p);

export function scoreOf(params, file, plant) {
  const smf = readSmf(file);
  const events = merged(smf);
  const { notes, issues, dropped } = notesOf(smf, events);
  if (!notes.length) throw refusal('midi_empty', 'the file holds no note');
  const map = params.map ?? {};
  const unmapped = notes.find((n) => !Object.hasOwn(map, programName(n.program)));
  if (unmapped) {
    const p = programName(unmapped.program);
    throw refusal('program_unmapped', `the file plays program ${p} (channel ${unmapped.channel + 1} of track ${unmapped.track}, first at tick ${unmapped.on}), and map names no score instrument for program ${p}`, { program: Number(p) });
  }
  const end = Math.max(...notes.map((n) => n.off), ...smf.tracks.map((t) => t.end));
  const sections = sectionsOf(smf, events, end, plant);
  const instruments = {};
  const ids = new Map();
  const events_ = {};
  const onsets = [];
  notes.forEach((n, i) => {
    const p = programName(n.program);
    if (!ids.has(p)) {
      ids.set(p, `program-${p}`);
      instruments[`program-${p}`] = map[p];
    }
    const on = positionOf(sections, smf.division, n.on);
    const off = positionOf(sections, smf.division, n.off);
    events_[`n${i + 1}`] = { at: `${on.bar}:${on.beat}`, inst: ids.get(p), pitch: n.key, dur: off.x - on.x, vel: n.vel / 127 };
    onsets.push({ event: `n${i + 1}`, at: `${on.bar}:${on.beat}`, tick: n.on, sample: sampleOf(sections, smf.division, n.on) });
  });
  const segments = sections.map((s, i) => ({ ...(i === 0 && { at: '0s' }), bpm: bpmOf(s.us, s.meter[1]), meter: s.meter, span: s.span }));
  return { smf, notes, sections, segments, instruments, events: events_, onsets, issues, dropped };
}
