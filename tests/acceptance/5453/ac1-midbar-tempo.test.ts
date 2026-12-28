import { beforeAll, describe, expect, it } from 'vitest';
import { CHANGE, FIRST_AFTER, NOTES, SCORE_MAP, at, midiFile, sampleOf, sampleWithChangeAt } from './fixtures.ts';
import { CONTROL_TOOL, PLANT, PLANT_TOOL, installPlanted, toolsOf } from './helpers.ts';
import { TIMEOUT, done, importRun, isObj, jsonOutput, must, openWorld, refusalOf, show, showAndPlan, tempDir, word, type Given, type Line, type World } from '../516/helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld('midi'); }, TIMEOUT);

const FILE: Given[] = [{ name: 'file', file: 'midbar.mid', bytes: midiFile() }];
const PARAMS = { from: 'midi', map: SCORE_MAP };
const world = (): World => must(w, 'a hub with the import kind\'s midi tool');
const namesFirstAfter = (text: string): boolean => word(text, FIRST_AFTER.place) || word(text, FIRST_AFTER.tick);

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
      format: 1, id: 'midbar', profile: 'film', title: 'An imported song', description: 'A film holding the score a MIDI file with a tempo change inside bar 5 imported to.',
      size: [64, 64], camera: 'cam', transport: { span: '30s', frame_rate: [24, 1], sample_rate: 48_000 },
      tempo_map: fragment['tempo_map'], items: { cam, [id]: score },
    },
  };
}

describe('A MIDI file whose tempo changes from 120 to 90 BPM on beat 3 of bar 5', () => {
  it('AC1 #5453.8a223d34 midbar.mid imports to a score whose every note onset, planned through its tempo map, is the file\'s note time to the 48 kHz sample', async () => {
    const o = await importRun(world(), PARAMS, FILE);
    expect(done(o), `midbar.mid, its tempo changing at ${CHANGE.place} (tick ${CHANGE.tick}), imports: ${o.text.slice(0, 900)}`).toBe(true);
    const { film, item } = must(filmOf(must(jsonOutput(world(), o, 'fragment'), 'the fragment output')), 'the fragment\'s score and tempo map');
    const { shown, plan } = showAndPlan(tempDir(), film, item);
    expect(shown['outcome'], `deep show presents the film holding the imported score: ${show(shown, 1500)}`).toBe('presented');
    const onsets = Array.isArray(plan['note_on']) ? (plan['note_on'] as Line[]).map((n) => Number(n?.['sample'])) : [];
    expect(onsets.length, `score_plan answers a note_on for each of the file's ${NOTES.length} notes: ${show(plan, 1200)}`).toBe(NOTES.length);
    const want = NOTES.map((n) => sampleOf(n.tick)).sort((a, b) => a - b);
    const got = [...onsets].sort((a, b) => a - b);
    const off = want.findIndex((s, i) => got[i] !== s);
    expect(off, off < 0 ? '' : `the ${off + 1}th onset in time order is at sample ${got[off]}, where the file's note is at ${want[off]}`).toBe(-1);
    expect(got, `the first note after the change, at ${FIRST_AFTER.place}, sounds at sample ${sampleOf(FIRST_AFTER.tick)}, not ${sampleWithChangeAt(FIRST_AFTER.tick, at(5, 1))} or ${sampleWithChangeAt(FIRST_AFTER.tick, at(6, 1))}`).toContain(sampleOf(FIRST_AFTER.tick));
  }, TIMEOUT);

  it('AC1 #5453.8a223d34 planted moves_change_to_bar_line: midi-as-is@1.0.0 through the planted entry imports midbar.mid; the importer that moves the change to the bar line fails, naming the first note after it', async () => {
    const control = await installPlanted(world(), null);
    expect(control.code, `the right midi importer through the planted entry installs: ${control.said.slice(-800)}`).toBe(0);
    expect(await toolsOf(world()), 'and deep_job lists it').toContain(CONTROL_TOOL);
    const right = await importRun(world(), PARAMS, FILE, CONTROL_TOOL);
    expect(done(right), `${CONTROL_TOOL} imports midbar.mid: ${right.text.slice(0, 900)}`).toBe(true);
    const planted = await installPlanted(world(), PLANT);
    const listed = (await toolsOf(world())).includes(PLANT_TOOL);
    expect(listed, `deep_job lists ${PLANT_TOOL} exactly when its install passes (exit ${String(planted.code)}): ${planted.said.slice(-800)}`).toBe(planted.code === 0);
    let text = planted.said;
    if (listed) {
      const r = refusalOf(await importRun(world(), PARAMS, FILE, PLANT_TOOL));
      expect(r.refused, `${PLANT_TOOL} installs, so its import of midbar.mid fails: ${r.reason.slice(0, 900)}`).toBe(true);
      expect(r.outputs, 'and keeps no output').toBe(0);
      text = r.reason;
    }
    expect(namesFirstAfter(text), `the failure names the first note after the change, ${FIRST_AFTER.place} or tick ${FIRST_AFTER.tick}: ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
