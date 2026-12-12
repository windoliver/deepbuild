import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, STEP, Script, TIMEOUT, atSeconds, checkpointsOf, clipCamera, criterion, logicOf, named, none, on, prebuild, presented, runShow, scenario, show, trackOf, useTemp,
} from '../1186/helpers.ts';
import { CONTROL, HANDS, PLUGIN, handsPiece, manifestFor } from '../1186/fixtures.ts';

const CRITERION = "A test bridge registered for hands@1 that plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in; a document whose device control reads hands@1 opens on a build without a camera backend and is refused with module_missing, naming the class, and a release build that includes `camera.clip` fails the build, naming the backend";
const AC = criterion(5, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(5);
const STEPS = 22 * 60;
const FOCUS_AT = atSeconds(0.5);
const IN_THE_VIEW: [number, number] = [24, 24];

describe(`${AC} a bridge for hands@1 playing the camera's track into the piece you focused`, () => {
  it(`${AC} a test bridge registered for hands@1 that plays the same recorded track into the fixture you focused with a click in its view drives it to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, handsPiece(evidence));
    s.press(CONTROL, atSeconds(1));
    const track = s.track(D, atSeconds(22));
    const logic = s.logic(D, STEPS);
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP) }), 'the fixture through camera.clip');
    presented(r[shown]!, 'the fixture piece');
    const recorded = on(trackOf(r[track]!, 'the camera\'s track'), CONTROL);
    expect(recorded.length, 'the camera\'s track holds hands@1 entries').toBeGreaterThan(0);
    const live = logicOf(r[logic]!, 'the camera\'s run');
    const liveHashes = checkpointsOf(r[logic]!, 'the camera\'s run');

    const b = new Script();
    const install = b.call({ call: 'install', plugin: PLUGIN, manifest: manifestFor() }, 2);
    const bridged = b.present(D, handsPiece(evidence, { from: PLUGIN }), 3);
    b.click(IN_THE_VIEW, FOCUS_AT);
    const sends = recorded.map((e) => b.bridge(PLUGIN, { class: HANDS, bytes: e.bytes ?? '' }, e.t - Math.round(STEP / 2)));
    const bridgeTrack = b.track(D, atSeconds(22));
    const bridgeLogic = b.logic(D, STEPS);
    const rb = runShow(scenario(evidence, { [D]: 'p1' }, b.calls), 'the fixture you focused, driven by a test bridge playing the same track');
    expect(rb[install]!['installed'], `the test bridge installs with device:${HANDS}: ${show(rb[install])}`).toBe(true);
    presented(rb[bridged]!, 'the fixture piece reading the bridge');
    const failures: string[] = [];
    sends.forEach((i, k) => { if (rb[i]!['code'] !== undefined || rb[i]!['dropped'] === true) failures.push(`the bridge's send of ${named(recorded[k]!)} to the fixture your click at ${FOCUS_AT / atSeconds(1)} s focused is not taken: ${show(rb[i], 400)}`); });
    const fromBridge = on(trackOf(rb[bridgeTrack]!, 'the bridge\'s track'), CONTROL);
    if (fromBridge.length !== recorded.length) failures.push(`the bridge's track holds ${fromBridge.length} hands@1 entries, the camera's ${recorded.length}`);
    for (const e of fromBridge) if (e.writer !== 'plugin' || e.plugin !== PLUGIN || e.serial !== null) failures.push(`${named(e)} is not stamped as the plug-in ${PLUGIN} with no serial`);
    fromBridge.forEach((e, k) => { const want = recorded[k]; if (want && e.t !== want.t) failures.push(`${named(e)} is stamped at ${e.t}, the camera's entry at ${want.t}`); });
    const steps = logicOf(rb[bridgeLogic]!, 'the bridge\'s run');
    if (steps.length !== live.length) failures.push(`the bridge's run gives ${steps.length} logic steps, the camera's ${live.length}`);
    const differ = steps.find((x, k) => JSON.stringify(x.arrays) !== JSON.stringify(live[k]?.arrays));
    if (differ) failures.push(`at step ${differ.step} the bridge's run writes ${show(differ.arrays, 400)}, the camera's ${show(live.find((x) => x.step === differ.step)?.arrays, 400)}`);
    const bridgeHashes = checkpointsOf(rb[bridgeLogic]!, 'the bridge\'s run');
    if ((liveHashes['rules']?.length ?? 0) === 0) failures.push(`the camera's run holds no full-state checkpoint of the logic item rules: ${show(liveHashes, 600)}`);
    if (JSON.stringify(bridgeHashes) !== JSON.stringify(liveHashes)) failures.push(`the bridge's full-state hashes ${show(bridgeHashes, 600)} differ from the camera's ${show(liveHashes, 600)}`);
    none(failures, 'the bridge playing the camera\'s track into the focused fixture');
  }, TIMEOUT);
});
