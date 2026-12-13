import { bpmOf, scoreOf } from './score.mjs';

const PLANT = process.env.DEEP_516_PLANT ?? process.env.DEEP_5453_PLANT;
const RATE = 48_000;

const secondsOf = (sections) => sections.reduce((t, s) => t + (((s.span * 4) / s.meter[1]) * s.us) / 1e6, 0);

export function importMidi(params, file) {
  const s = scoreOf(params, file, PLANT);
  const span = Math.ceil(secondsOf(s.sections));
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [32, 32, 0], view_width: 64 } };
  const score = { id: 'score', kind: 'score.music@1', name: 'Score', order: 'a1', layer: 'main', params: { instruments: s.instruments, events: s.events } };
  const fragment = {
    format: 1, id: 'midi', profile: 'film', title: 'Imported MIDI score',
    description: `The notes of a format ${s.smf.format} MIDI file of ${s.smf.tracks.length} tracks, imported as a score with its tempo map.`,
    size: [64, 64], camera: 'cam', transport: { span: `${span}s`, frame_rate: [24, 1], sample_rate: RATE },
    tempo_map: { segments: s.segments },
    layers: { main: { writer: 'import', title: 'MIDI import', order: 'a0' } },
    items: { cam, score },
  };
  const report = {
    format: s.smf.format, division: s.smf.division, tracks: s.smf.tracks.length, notes: s.notes.length, note_on: s.onsets,
    tempo: s.sections.map((x) => ({ tick: x.tick, bar: x.bar, bpm: bpmOf(x.us, x.meter[1]), meter: x.meter })),
    programs: Object.fromEntries(Object.entries(s.instruments).map(([id]) => [id.slice(8), id])),
    dropped: s.dropped, issues: s.issues,
  };
  return { fragment: Buffer.from(JSON.stringify(fragment), 'utf8'), report: Buffer.from(JSON.stringify(report), 'utf8') };
}

const refusedText = (e) => (e.refusal ? `${e.refusal.code}: ${e.message}` : `midi_unreadable: ${e.message}`);

function answer(line) {
  const { params, inputs } = JSON.parse(line);
  try {
    const out = importMidi(params ?? {}, Buffer.from(String(inputs?.file ?? ''), 'base64'));
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: refusedText(e) })}\n`;
  }
}

if (import.meta.main) {
  let held = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    held += chunk;
    for (let i = held.indexOf('\n'); i >= 0; i = held.indexOf('\n')) {
      const line = held.slice(0, i);
      held = held.slice(i + 1);
      if (line.trim()) process.stdout.write(answer(line));
    }
  });
  process.stdin.on('end', () => {
    if (held.trim()) process.stdout.write(answer(held));
  });
}
