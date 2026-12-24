import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forGpu } from '../1921/helpers.ts';
import { REPO, asFile, frameOf, inconclusive, isObject, none, readAll, refusal, requireMetal, sha256, str, useBin, useDir, view3d, writeDoc } from '../284/helpers.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import {
  AC, TIMEOUT, ask, asTrack, isObjectList, keptText, prebuild, prebuildShows, presented, putEvidence, runShow, scenario, showCall, showWith, statesOf, useTemp, type JsonObject, type Kept,
} from './helpers.ts';
import { FPS, SIZE, films, pilotProgram, pilotedScene } from './recording.ts';
import { AILERON, GLIDER_THRUST, PILOT, SKY, TRIM, bake } from './worlds.ts';

const ID = AC[7];
const DOC = '01JB5989D00000000000000001';
const TASTE = join(REPO, 'tests', 'acceptance', '5989', 'TASTE.json');

prebuild();
prebuildShows([[]]);

describe(`${ID} the recording of the takeoff, the banked turn and the character's flight, and the one taste call on it`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();
  const temp = useTemp();

  function firedByLogic(): Kept[] {
    const program = pilotProgram();
    const evidence = temp();
    putEvidence(evidence, program.bytes);
    const [shown, baked] = runShow(showWith([]), scenario(evidence, [DOC], [showCall(DOC, pilotedScene(program)), { call: 'physics_bake', doc: DOC, world: SKY }]), 'the piloted scene');
    presented(shown, 'the glider with its pilot');
    const kept = isObjectList(baked!['inputs']) as unknown as Kept[];
    expect(kept.every((k) => k.from === `logic:${PILOT}`), `every entry comes from the logic item: ${keptText(kept)}`).toBe(true);
    expect(kept.map((k) => [k.kind, k.target, k.data['value'] ?? k.data['force']]), `what the logic item fires: ${keptText(kept)}`).toEqual([
      ['thrust', 'glider', [0, 0, GLIDER_THRUST]], ['set', 'left', -AILERON], ['set', 'right', AILERON], ['set', 'tail', TRIM], ['set', 'left', 0], ['set', 'right', 0],
    ]);
    return kept;
  }

  it(`${ID} the check run records the takeoff, a banked turn under the body-frame thrust with ailerons a logic item sets, and the character body hovering, flying along a wall and landing, from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const turnTrack = asTrack(firedByLogic());
    requireMetal();
    const out = dir();
    const flights = films().map((f) => ({ ...f, track: f.track ?? turnTrack }));
    const flown = ask(flights.map((f) => bake(f.made(), f.steps, f.track, [f.body])), undefined, 'the flights the cameras follow');
    const clips = flights.map((f, i) => ({ ...f, ...f.clip(statesOf(flown[i]!, f.body, f.steps + 1, f.name)) }));
    const readings = readAll(gpu(), out, clips.map((c): JsonObject => ({
      ...view3d({ doc: writeDoc(out, forGpu(c.doc, `${c.name}-5989`)), files: c.meshes.map((m) => asFile(out, m)), fps: FPS, from: c.from, frames: c.frames, size: SIZE, look: SHOW_LOOK, capture: 'every', targets: ['final'] }),
      tracks: { [c.world]: c.track },
    })));
    none(clips.flatMap((c, i) => refusal(readings[i]!, c.name)), 'the check run draws its recordings');
    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5989-taste');
    mkdirSync(keep, { recursive: true });
    const hashes = Object.fromEntries(clips.map((c, i) => {
      const frames = Array.from({ length: c.frames }, (_, n) => {
        const f = frameOf(readings[i]!, c.from + n, c.name);
        if (typeof f === 'string') return expect.fail(f);
        const hash = str(f.raw['final'], `${c.name}: frame ${c.from + n}'s final target`);
        const bytes = readFileSync(join(out, `${hash}.png`));
        expect(sha256(bytes), `${c.name}: frame ${c.from + n}'s PNG hashes to its name`).toBe(hash);
        return decodePng(bytes);
      });
      const file = `${c.name}.apng`;
      const recording = encodeApng(frames, FPS);
      writeFileSync(join(keep, file), recording);
      return [file, sha256(recording)];
    }));
    const listed = Object.entries(hashes).map(([file, hash]) => `  ${join(keep, file)}  ${hash}`).join('\n');
    console.log(`${ID}: the check run's recordings:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/5989/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([5989, ID]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = isObject(call['recordings']) ? call['recordings'] : {};
    const other = Object.entries(hashes).filter(([file, hash]) => recorded[file] !== hash).map(([file]) => file);
    if (other.length) inconclusive(`the recorded call was made on other recordings than this run's: ${other.join(', ')}; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
  }, 2 * TIMEOUT);
});
