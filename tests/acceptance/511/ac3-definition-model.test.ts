import { describe, expect, it } from 'vitest';
import { runKit } from '../../../packages/conformance/src/index.ts';
import { putEvidence } from '../509/helpers.ts';
import { LINES, M1, M2, SOUND, inSyncTable, opensFiveFramesLateTable, pausesJudged, playsOf, presenterClip, presenterFilm, putTrack, spoken, trackRecord } from './fixtures.ts';
import { AC, DOC, FACE_TRACK_ID, LIPSYNC_ID, TIMEOUT, faceTrackManifest, fixtureSpec, lipsyncKit, lipsyncManifest, openWorld, plantedFill, presentFilm, queryPaths, referenceFill, runFill, runLipsync, show, told } from './helpers.ts';

const ID = AC[3];
const NARRATION = LINES.map((l) => l.id);

describe(`${ID} the face.track model is the definition's, never the one the document's clip names`, () => {
  it(`${ID} a check whose definition names m@1.0.0, on a clip that lists m@2.0.0's record, tracks with m@1.0.0: with no record of it the check is BLOCKED naming that job, and with one it reads it and keeps it in its evidence`, async () => {
    const manifest = lipsyncManifest();
    const jobManifest = faceTrackManifest();
    expect([manifest['id'], jobManifest['id'], (jobManifest['jobs'] ?? []).includes('face.track'), (jobManifest['checks'] ?? []).includes('face.track_record')], 'packages/checks/lipsync holds the check extension deepbuild/lipsync, and packages/jobs/face-track the job extension deepbuild/face-track, whose manifest lists the job kind face.track and its output check face.track_record').toEqual([LIPSYNC_ID, FACE_TRACK_ID, true, true]);

    const w = await openWorld();
    const clip = putEvidence(w.evidence, presenterClip());
    const byM2 = putTrack(w.evidence, trackRecord(clip, M2, opensFiveFramesLateTable()));
    const byM1 = putTrack(w.evidence, trackRecord(clip, M1, inSyncTable()));
    const onlyM2 = await presentFilm(w, DOC.a, presenterFilm(w.evidence, clip, [byM2]), spoken()[0]!);
    const both = await presentFilm(w, DOC.b, presenterFilm(w.evidence, clip, [byM2, byM1]), spoken()[0]!);

    const unrun = await runLipsync(w, { doc: onlyM2, subject: SOUND, words: NARRATION, track: M1 });
    expect(unrun.outcome, `with only m@2.0.0's record on the clip the check is BLOCKED, the run outcome missing: ${told(unrun)}`).toBe('missing');
    expect(unrun.failures.some((f) => f.message.startsWith('BLOCKED: lipsync.track_unrun')), `its failure starts BLOCKED: lipsync.track_unrun: ${told(unrun)}`).toBe(true);
    expect(unrun.lipsync?.['unrun'], 'and it names the job to run first: face.track on the clip with the definition\'s model and weights').toMatchObject({ job: 'face.track', asset: clip, model: M1.model, weights: M1.weights });

    const plays = `strips/${SOUND}/plays`;
    const read = await queryPaths(w, both, [plays]);
    expect(read[plays]!.value, 'deep_query answers what the strip plays, the clip listing m@2.0.0\'s record before m@1.0.0\'s').toEqual(playsOf(clip, [byM2, byM1]));
    const r = await runLipsync(w, { doc: both, subject: SOUND, words: NARRATION, track: M1 });
    expect(r.outcome, `it passes on m@1.0.0's table, which m@2.0.0's would fail: ${told(r)}`).toBe('passed');
    expect(r.testsRun, 'it judged the 40 words and the pauses between its lines').toBe(spoken().length + pausesJudged());
    expect(r.lipsync, `its result names m@1.0.0, its weights and its record: ${told(r)}`).toMatchObject({ subject: SOUND, asset: clip, track: byM1, model: M1.model, weights: M1.weights });
    expect(r.evidence, 'and its evidence holds that record\'s SHA-256 and the placement\'s content key').toEqual(expect.arrayContaining([byM1, String(read[plays]!.key)]));
  }, TIMEOUT);

  it(`${ID} the conformance kit refuses a planted check that takes the model the document's clip lists: it tracks with m@2.0.0 and fails, naming the model`, async () => {
    const kit = await lipsyncKit();
    expect(kit, 'packages/checks/lipsync/kit.ts exports lipsyncKit(), check.kind@1\'s kit').toBeDefined();
    const planted = plantedFill(kit!, 'takes_listed_model');
    expect(planted, `the kit plants takes_listed_model: ${show((kit!['planted'] as { name: string }[]).map((p) => p.name))}`).toBeDefined();
    const twoModels = fixtureSpec(kit!, 'two-models');
    expect(twoModels?.['lipsync']?.['track']?.['model'], `the kit's fixture two-models@1 names m@1.0.0 in its input: ${show((kit!['fixtures'] as { id: string }[]).map((f) => f.id))}`).toBe(M1.model);

    const reference = await runFill(referenceFill(kit!), twoModels!);
    expect([reference.outcome, reference.lipsync?.['model']], `the extension's own check passes it on m@1.0.0's record: ${told(reference)}`).toEqual(['passed', M1.model]);
    expect(reference.evidence, 'with that record in its evidence').toContain(reference.lipsync?.['track']);
    const wrong = await runFill(planted!['fill'], twoModels!);
    expect(wrong.lipsync?.['model'], `the planted check tracks with the model the clip lists first: ${told(wrong)}`).toBe(M2.model);

    const refused = await runKit(kit as never, planted!['fill'] as never, { parts: ['fixed'] });
    const refusal = refused.cases.find((c) => c.outcome !== 'PASS');
    expect([refused.verdict, refusal?.outcome], `the kit's fixed part fails the planted check: ${show(refused.cases.map((c) => [c.id, c.outcome, c.message]))}`).toEqual(['FAIL', 'FAIL']);
    expect(refusal!.message, 'with the planted check\'s own message').toContain(planted!['message']);
    expect(refusal!.message, 'naming the model it took').toContain(M2.model);
    const held = await runKit(kit as never, referenceFill(kit!) as never, { parts: ['fixed'] });
    expect(held.verdict, `and passes the extension's own check: ${show(held.cases.filter((c) => c.outcome !== 'PASS'))}`).toBe('PASS');
  }, TIMEOUT);
});
