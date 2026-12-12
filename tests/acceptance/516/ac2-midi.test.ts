import { beforeAll, describe, expect, it } from 'vitest';
import { BAR_9_FIRST, NOTES, SCORE_MAP, UNMAPPED, midiFile, sampleIgnoringChange, sampleOf } from './fixtures.ts';
import { AC, TIMEOUT, done, importRun, isObj, jsonOutput, must, openWorld, plantRefusal, refusalOf, show, showAndPlan, tempDir, word, type Given, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld('midi'); }, TIMEOUT);

const SONG: Given[] = [{ name: 'file', file: 'song.mid', bytes: midiFile() }];

function filmOf(fragment: Line): { film: Line; item: string } | string {
  const items = isObj(fragment['items']) ? (fragment['items'] as Line) : {};
  const scores = Object.entries(items).filter(([, i]) => isObj(i) && i['kind'] === 'score.music@1');
  if (scores.length !== 1) return `the fragment holds ${scores.length} score.music@1 items, not one: ${show(Object.keys(items))}`;
  if (!isObj(fragment['tempo_map'])) return `the fragment holds no tempo_map: ${show(Object.keys(fragment))}`;
  const [id, score] = scores[0]!;
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera cam', order: 'a0cam', params: { projection: 'orthographic', target: [32, 32, 0], view_width: 64 } };
  return {
    item: id,
    film: {
      format: 1, id: 'song', profile: 'film', title: 'An imported song', description: 'A film holding the score a MIDI file imported to, for the #516 acceptance tests.',
      size: [64, 64], camera: 'cam', transport: { span: '40s', frame_rate: [24, 1], sample_rate: 48_000 },
      tempo_map: fragment['tempo_map'], items: { cam, [id]: score },
    },
  };
}

describe(`${AC[2]} A MIDI file whose tempo changes from 120 to 90 BPM at bar 9 imports to a score whose note onsets, through its tempo map, equal the file's note times to the sample at 48 kHz; a planted importer that ignores the change puts bar 9's first note at the wrong time and fails, naming it; and an unmapped program 81 fails, naming it`, () => {
  it('song.mid imports to a score whose every note onset, planned through its tempo map, is the file\'s note time to the 48 kHz sample', async () => {
    const world = must(w, 'a hub with the import kind\'s midi tool');
    const o = await importRun(world, { from: 'midi', map: SCORE_MAP }, SONG);
    expect(done(o), `song.mid imports: ${o.text.slice(0, 900)}`).toBe(true);
    const { film, item } = must(filmOf(must(jsonOutput(world, o, 'fragment'), 'the fragment output')), 'the fragment\'s score and tempo map');
    const { shown, plan } = showAndPlan(tempDir(), film, item);
    expect(shown['outcome'], `deep show presents the film holding the imported score: ${show(shown, 1500)}`).toBe('presented');
    const onsets = Array.isArray(plan['note_on']) ? (plan['note_on'] as Line[]).map((n) => Number(n?.['sample'])) : [];
    expect(onsets.length, `score_plan answers a note_on for each of the file's ${NOTES.length} notes: ${show(plan, 1200)}`).toBe(NOTES.length);
    const want = NOTES.map((n) => sampleOf(n.tick)).sort((a, b) => a - b);
    const got = [...onsets].sort((a, b) => a - b);
    const off = want.findIndex((s, i) => got[i] !== s);
    expect(off, off < 0 ? '' : `the ${off + 1}th onset in time order is at sample ${got[off]}, where the file's note is at ${want[off]}`).toBe(-1);
    expect(got, `bar 9's first note, at ${BAR_9_FIRST.place}, sounds at sample ${sampleOf(BAR_9_FIRST.tick)}, not ${sampleIgnoringChange(BAR_9_FIRST.tick)}`).toContain(sampleOf(BAR_9_FIRST.tick));
  }, TIMEOUT);

  it('planted ignores_tempo_change: midi-as-is qualifies and is listed; the importer that keeps 120 BPM fails the kind\'s qualification naming bar 9\'s first note, and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s midi tool');
    const text = await plantRefusal(world, 'ignores_tempo_change');
    expect(word(text, BAR_9_FIRST.place) || word(text, BAR_9_FIRST.tick), `the refusal names bar 9's first note, ${BAR_9_FIRST.place} or tick ${BAR_9_FIRST.tick}: ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);

  it(`song.mid with a map that leaves out program ${UNMAPPED} fails the job naming ${UNMAPPED}, with no outputs`, async () => {
    const world = must(w, 'a hub with the import kind\'s midi tool');
    const map = Object.fromEntries(Object.entries(SCORE_MAP).filter(([p]) => p !== String(UNMAPPED)));
    const r = refusalOf(await importRun(world, { from: 'midi', map }, SONG));
    expect(r.refused, `the import fails: ${r.reason.slice(0, 600)}`).toBe(true);
    expect(r.outputs, 'and returns no output').toBe(0);
    expect(word(r.reason, UNMAPPED), `the reason names program ${UNMAPPED}: ${show(r.reason, 600)}`).toBe(true);
  }, TIMEOUT);
});
