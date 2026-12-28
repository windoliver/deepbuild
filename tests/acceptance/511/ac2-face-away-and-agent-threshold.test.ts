import { describe, expect, it } from 'vitest';
import { putEvidence } from '../509/helpers.ts';
import { AWAY, CLIP, LATE_FRAMES, LINES, M1, PICTURE, inSyncTable, leftUnjudged, pausesJudged, presenterClip, presenterFilm, putTrack, spoken, trackRecord, turnedAwayTable } from './fixtures.ts';
import { AC, DOC, LIPSYNC_ID, TIMEOUT, foundOf, judge, lipsyncEntry, lipsyncManifest, openWorld, presentFilm, runLipsync, show, told } from './helpers.ts';

const ID = AC[2];
const NARRATION = LINES.map((l) => l.id);
const OPEN_WITHIN_THAT_PASSES_3_FRAMES_LATE = LATE_FRAMES + 1;

describe(`${ID} a face turned away leaves its words INCONCLUSIVE, and a threshold the working agent wrote binds only its own claims`, () => {
  it(`${ID} a clip whose face turns away for 2 s leaves the words it hides INCONCLUSIVE with lipsync.no_face, naming the frames, never PASS`, async () => {
    const manifest = lipsyncManifest();
    expect([manifest['id'], (manifest['codes'] ?? []).includes('lipsync.no_face')], 'packages/checks/lipsync holds the extension deepbuild/lipsync, whose manifest lists the code lipsync.no_face').toEqual([LIPSYNC_ID, true]);

    const w = await openWorld();
    const clip = putEvidence(w.evidence, presenterClip());
    const table = turnedAwayTable();
    const hidden = leftUnjudged(table).map((s) => s.word);
    expect([(AWAY.last - AWAY.first + 1) / CLIP.fps, hidden.length], 'BLOCKED unless the fixture\'s table loses the face for 2 s, over the onsets of five words; this is not a pass').toEqual([2, 5]);
    const track = putTrack(w.evidence, trackRecord(clip, M1, table));
    const away = await presentFilm(w, DOC.a, presenterFilm(w.evidence, clip, [track]), spoken()[0]!);

    const r = await runLipsync(w, { doc: away, subject: PICTURE, words: NARRATION, track: M1 });
    expect(r.outcome, `the check reads INCONCLUSIVE, the run outcome uncounted: ${told(r)}`).toBe('uncounted');
    const noFace = foundOf(r, 'lipsync.no_face');
    expect(noFace.map((f) => f['frames']), `lipsync.no_face names the run of frames with no face, first and last: ${show(noFace)}`).toEqual([[AWAY.first, AWAY.last]]);
    expect([...(noFace[0]!['words'] as string[])].sort(), 'and the words it left unjudged').toEqual([...hidden].sort());
    expect(r.failures.find((f) => f.test === `frames ${AWAY.first}-${AWAY.last}`)?.message ?? '', `its failure, named by the frames, starts INCONCLUSIVE: lipsync.no_face: ${told(r)}`).toMatch(/^INCONCLUSIVE: lipsync\.no_face/);
    expect(r.testsRun, 'the other words and the pauses between lines are judged').toBe(spoken().length - hidden.length + pausesJudged());
    const v = judge(r, 'definition');
    expect([v.outcome, v.requirements[0]?.outcome], `the verdict on a requirement it covers is never PASS: ${show(v.reasons, 600)}`).not.toContain('PASS');
  }, TIMEOUT);

  it(`${ID} an open_within the working agent wrote passes the clip 3 frames late and leaves the requirement INCONCLUSIVE with one ask; the same threshold from the definition passes it`, async () => {
    const { lipsyncSource } = await lipsyncEntry();
    expect(typeof lipsyncSource, 'packages/checks/lipsync/index.ts exports lipsyncSource(input)').toBe('function');

    const w = await openWorld();
    const clip = putEvidence(w.evidence, presenterClip());
    const track = putTrack(w.evidence, trackRecord(clip, M1, inSyncTable()));
    const late = await presentFilm(w, DOC.b, presenterFilm(w.evidence, clip, [track], LATE_FRAMES), spoken(LATE_FRAMES)[0]!);
    const definitions = { doc: late, subject: PICTURE, words: NARRATION, track: M1, open_within: OPEN_WITHIN_THAT_PASSES_3_FRAMES_LATE };
    const agents = { ...definitions, by: 'agent' };

    const own = await runLipsync(w, agents);
    expect(own.outcome, `under the agent's open_within of ${OPEN_WITHIN_THAT_PASSES_3_FRAMES_LATE} frames the clip 3 frames late passes: ${told(own)}`).toBe('passed');
    expect(lipsyncSource(agents), 'an input whose threshold the working agent wrote is its own check\'s').toBe('own');
    const v1 = judge(own, lipsyncSource(agents));
    expect(v1.requirements[0]?.outcome, `its requirement: ${show(v1.reasons, 600)}`).toBe('INCONCLUSIVE');
    expect(v1.asks.length, `with one ask: ${show(v1.asks)}`).toBe(1);

    const theirs = await runLipsync(w, definitions);
    expect(theirs.outcome, `the same threshold from the definition passes too: ${told(theirs)}`).toBe('passed');
    expect(lipsyncSource(definitions), 'an input the definition gives is the definition\'s').toBe('definition');
    const v2 = judge(theirs, lipsyncSource(definitions));
    expect(v2.requirements[0]?.outcome, `its requirement: ${show(v2.reasons, 600)}`).toBe('PASS');
  }, TIMEOUT);
});
