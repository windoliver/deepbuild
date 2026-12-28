import { describe, expect, it } from 'vitest';
import { runKit } from '../../../packages/conformance/src/index.ts';
import { putEvidence } from '../509/helpers.ts';
import { LATE_FRAMES, LINES, M1, PICTURE, inSyncTable, pausesJudged, playsOf, presenterClip, presenterFilm, putTrack, spoken, trackRecord, wordsOf } from './fixtures.ts';
import { AC, DOC, KEY, KIND, LIPSYNC_ID, TIMEOUT, foundOf, lipsyncKit, lipsyncManifest, openWorld, plantedFill, presentFilm, queryPaths, referenceFill, runLipsync, show, told } from './helpers.ts';

const ID = AC[1];
const NARRATION = LINES.map((l) => l.id);

describe(`${ID} a presenter clip in sync passes, its audio 3 frames late fails, and the kit refuses a check that reads the picture`, () => {
  it(`${ID} a clip whose face.track table opens the mouth within one frame of each of its 40 words passes lipsync.video; with its audio 3 frames late it fails lipsync.late, naming the first word and 3 frames`, async () => {
    const manifest = lipsyncManifest();
    expect([manifest['id'], (manifest['checks'] ?? []).includes(KIND), (manifest['codes'] ?? []).includes('lipsync.late')], 'packages/checks/lipsync holds the extension deepbuild/lipsync, whose manifest lists the check kind lipsync.video and the code lipsync.late').toEqual([LIPSYNC_ID, true, true]);

    const w = await openWorld();
    const clip = putEvidence(w.evidence, presenterClip());
    const record = trackRecord(clip, M1, inSyncTable());
    const track = putTrack(w.evidence, record);
    const inSync = await presentFilm(w, DOC.a, presenterFilm(w.evidence, clip, [track]), spoken()[0]!);
    const late = await presentFilm(w, DOC.b, presenterFilm(w.evidence, clip, [track], LATE_FRAMES), spoken(LATE_FRAMES)[0]!);

    const plays = `items/${PICTURE}/plays`;
    const kept = `records/${track}`;
    const words = NARRATION.map((line) => `script/lines/${line}/words`);
    const read = await queryPaths(w, inSync, [plays, kept, ...words]);
    expect(read[plays]!.value, 'deep_query answers what the picture plays: the clip by its hash, its start and in in flicks, its rate and the records its asset lists').toEqual(playsOf(clip, [track]));
    expect(words.map((path) => read[path]!.value), 'each line\'s words in document time, by marker name, as the script compiled them').toEqual(NARRATION.map((line) => wordsOf(line)));
    expect(read[kept]!.value, 'and the face.track record by its hash').toEqual(record);
    const keys = Object.values(read).map((r) => String(r.key));
    expect(keys.filter((key) => !KEY.test(key)), `each with a content key: ${show(keys)}`).toEqual([]);

    const passed = await runLipsync(w, { doc: inSync, subject: PICTURE, words: NARRATION, track: M1 });
    expect(passed.outcome, `the clip in sync passes: ${told(passed)}`).toBe('passed');
    expect(passed.testsRun, 'it judged the 40 words and the pauses between its lines').toBe(spoken().length + pausesJudged());
    expect(passed.lipsync, `its result names the subject, the clip, the record it read and that record's model and weights, and finds nothing: ${told(passed)}`)
      .toMatchObject({ subject: PICTURE, asset: clip, track, model: M1.model, weights: M1.weights, found: [] });
    expect(passed.evidence, 'its evidence holds the record\'s SHA-256 and the content keys of the placement, the words and the record it read').toEqual(expect.arrayContaining([track, ...keys]));

    const failed = await runLipsync(w, { doc: late, subject: PICTURE, words: NARRATION, track: M1 });
    expect(failed.outcome, `the same clip with its audio 3 frames late fails: ${told(failed)}`).toBe('failed');
    const first = spoken(LATE_FRAMES)[0]!.word;
    const lateWords = foundOf(failed, 'lipsync.late');
    expect(lateWords.find((f) => f['word'] === first), `lipsync.late names the first word and 3 frames: ${show(lateWords.slice(0, 4))}`).toMatchObject({ code: 'lipsync.late', word: first, frames: LATE_FRAMES });
    expect(lateWords.map((f) => String(f['word'])).sort(), 'and each of the 40 words is found late').toEqual(spoken().map((s) => s.word).sort());
    expect(failed.failures.find((f) => f.test === first)?.message ?? '', `the first word's failure starts with its code: ${told(failed)}`).toMatch(/^lipsync\.late/);
  }, TIMEOUT);

  it(`${ID} the conformance kit refuses a planted check that judges by the picture's mean brightness and never the table, naming lipsync.video`, async () => {
    const kit = await lipsyncKit();
    expect(kit, 'packages/checks/lipsync/kit.ts exports lipsyncKit(), check.kind@1\'s kit').toBeDefined();
    const planted = plantedFill(kit!, 'judges_by_brightness');
    expect(String(planted?.['message']), `the kit plants judges_by_brightness, whose message names the kind: ${show((kit!['planted'] as { name: string }[]).map((p) => p.name))}`).toContain(KIND);

    const refused = await runKit(kit as never, planted!['fill'] as never, { parts: ['fixed'] });
    const refusal = refused.cases.find((c) => c.outcome !== 'PASS');
    expect([refused.verdict, refusal?.outcome], `the kit's fixed part fails the planted check: ${show(refused.cases.map((c) => [c.id, c.outcome, c.message]))}`).toEqual(['FAIL', 'FAIL']);
    expect(refusal!.message, 'with the planted check\'s own message, which names lipsync.video').toContain(planted!['message']);
    const held = await runKit(kit as never, referenceFill(kit!) as never, { parts: ['fixed'] });
    expect(held.verdict, `and passes the extension's own check: ${show(held.cases.filter((c) => c.outcome !== 'PASS'))}`).toBe('PASS');
  }, TIMEOUT);
});
