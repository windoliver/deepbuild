import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, STEP, Script, TIMEOUT, atSeconds, checkpointsOf, clipCamera, criterion, logicOf, named, none, numbersAt, on, prebuild, presented, runShow, scenario, show, trackOf,
  useTemp,
} from '../1186/helpers.ts';
import { CONTROL, HANDS, PLUGIN, handsPiece, manifestFor } from '../1186/fixtures.ts';

const CRITERION = "A test bridge registered for hands@1 that plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in; a document whose device control reads hands@1 opens on a build without a camera backend and is refused with module_missing, naming the class, and a release build that includes `camera.clip` fails the build, naming the backend";
const AC = criterion(5, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(5);
const STEPS = 22 * 60;
const LAST = STEPS - 1;
const FOCUS_AT = atSeconds(0.5);
const PRESS_AT = atSeconds(1);
const TRACK_AT = atSeconds(22);
const FOCUS_POS = [20, 20];

const sendAt = (stamp: number): number => stamp - Math.round(STEP / 2);

describe(`${AC} a bridge for hands@1 that plays the camera's recorded track`, () => {
  it(`${AC} a test bridge registered for hands@1 that plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, handsPiece(evidence));
    s.click(FOCUS_POS, FOCUS_AT);
    s.press(CONTROL, PRESS_AT);
    const track = s.track(D, TRACK_AT);
    const logic = s.logic(D, STEPS);
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP) }), 'the fixture, focused, through camera.clip');
    presented(r[shown]!, 'the fixture piece');
    const recorded = on(trackOf(r[track]!, 'the camera\'s track'), CONTROL);
    expect(recorded.length, 'the camera\'s track holds hands@1 entries').toBeGreaterThan(0);
    const live = logicOf(r[logic]!, 'the camera\'s run');
    const liveHashes = checkpointsOf(r[logic]!, 'the camera\'s run');
    expect(live.length, `the camera's run steps the fixture's logic ${STEPS} times`).toBe(STEPS);
    expect(numbersAt(live, LAST, 'rules.entries')[0], `the camera's run counts every hands@1 entry its track stamps at step ${LAST} or before`).toBe(recorded.filter((e) => e.step <= LAST).length);
    expect(liveHashes['rules']?.length ?? 0, `the camera's run holds full-state checkpoints of the logic item rules: ${show(liveHashes, 600)}`).toBeGreaterThan(0);

    const b = new Script();
    const install = b.call({ call: 'install', plugin: PLUGIN, manifest: manifestFor() }, 2);
    const bridged = b.present(D, handsPiece(evidence, { from: PLUGIN }), 3);
    b.click(FOCUS_POS, FOCUS_AT);
    const sends = recorded.map((e) => b.bridge(PLUGIN, { class: HANDS, bytes: e.bytes ?? '' }, sendAt(e.t)));
    const bridgeTrack = b.track(D, TRACK_AT);
    const bridgeLogic = b.logic(D, STEPS);
    const rb = runShow(scenario(evidence, { [D]: 'p1' }, b.calls), 'the fixture, focused, driven by a test bridge playing the same track');
    expect(rb[install]!['installed'], `the test bridge installs with device:${HANDS}: ${show(rb[install])}`).toBe(true);
    presented(rb[bridged]!, 'the fixture piece reading the bridge');
    const failures: string[] = [];
    sends.forEach((i, k) => { if (rb[i]!['code'] !== undefined || rb[i]!['dropped'] === true) failures.push(`the bridge's send of ${named(recorded[k]!)} is not taken: ${show(rb[i], 400)}`); });
    const fromBridge = on(trackOf(rb[bridgeTrack]!, 'the bridge\'s track'), CONTROL);
    if (fromBridge.length !== recorded.length) failures.push(`the bridge's track holds ${fromBridge.length} hands@1 entries, the camera's ${recorded.length}`);
    for (const e of fromBridge) if (e.writer !== 'plugin' || e.plugin !== PLUGIN || e.serial !== null) failures.push(`${named(e)} is not stamped as the plug-in ${PLUGIN} with no serial`);
    fromBridge.forEach((e, k) => { const want = recorded[k]; if (want && e.t !== want.t) failures.push(`${named(e)} is stamped at ${e.t}, the camera's entry at ${want.t}`); });
    const steps = logicOf(rb[bridgeLogic]!, 'the bridge\'s run');
    if (steps.length !== live.length) failures.push(`the bridge's run steps ${steps.length} times, the camera's ${live.length}`);
    const differ = steps.find((x, k) => JSON.stringify(x.arrays) !== JSON.stringify(live[k]?.arrays));
    if (differ) failures.push(`at step ${differ.step} the bridge's run writes ${show(differ.arrays, 400)}, the camera's ${show(live.find((x) => x.step === differ.step)?.arrays, 400)}`);
    const bridgeHashes = checkpointsOf(rb[bridgeLogic]!, 'the bridge\'s run');
    if (JSON.stringify(bridgeHashes) !== JSON.stringify(liveHashes)) failures.push(`the bridge's full-state hashes ${show(bridgeHashes, 600)} differ from the camera's ${show(liveHashes, 600)}`);
    none(failures, 'the bridge playing the camera\'s track');
  }, TIMEOUT);
});
