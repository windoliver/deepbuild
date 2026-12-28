import { describe, expect, it } from 'vitest';
import {
  BUILD_TIMEOUT, CLIP, CLIP_FEATURE, DOC, STEP, Script, TIMEOUT, atSeconds, buildArgs, cargo, checkpointsOf, clipCamera, criterion, declared, errorsOf, logicOf, named, names, none, on,
  prebuild, presented, runShow, scenario, show, trackOf, useTemp,
} from './helpers.ts';
import { CONTROL, HANDS, PLUGIN, handsPiece, manifestFor } from './fixtures.ts';

const CRITERION = "A test bridge registered for hands@1 that plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in; a document whose device control reads hands@1 opens on a build without a camera backend and is refused with module_missing, naming the class, and a release build that includes `camera.clip` fails the build, naming the backend";
const AC = criterion(5, CRITERION);

prebuild('clip', 'no-camera');
const temp = useTemp();

const D = DOC(5);
const STEPS = 22 * 60;

describe(`${AC} a bridge for hands@1, a build without a camera backend, and a release build with camera.clip`, () => {
  it(`${AC} a test bridge registered for hands@1 that plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in`, () => {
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
    const sends = recorded.map((e) => b.bridge(PLUGIN, { class: HANDS, bytes: e.bytes ?? '' }, e.t - Math.round(STEP / 2)));
    const bridgeTrack = b.track(D, atSeconds(22));
    const bridgeLogic = b.logic(D, STEPS);
    const rb = runShow(scenario(evidence, { [D]: 'p1' }, b.calls), 'the fixture driven by a test bridge playing the same track');
    expect(rb[install]!['installed'], `the test bridge installs with device:${HANDS}: ${show(rb[install])}`).toBe(true);
    presented(rb[bridged]!, 'the fixture piece reading the bridge');
    const failures: string[] = [];
    sends.forEach((i, k) => { if (rb[i]!['code'] !== undefined || rb[i]!['dropped'] === true) failures.push(`the bridge's send of ${named(recorded[k]!)} is not taken: ${show(rb[i], 400)}`); });
    const fromBridge = on(trackOf(rb[bridgeTrack]!, 'the bridge\'s track'), CONTROL);
    if (fromBridge.length !== recorded.length) failures.push(`the bridge's track holds ${fromBridge.length} hands@1 entries, the camera's ${recorded.length}`);
    for (const e of fromBridge) if (e.writer !== 'plugin' || e.plugin !== PLUGIN || e.serial !== null) failures.push(`${named(e)} is not stamped as the plug-in ${PLUGIN} with no serial`);
    fromBridge.forEach((e, k) => { const want = recorded[k]; if (want && e.t !== want.t) failures.push(`${named(e)} is stamped at ${e.t}, the camera's entry at ${want.t}`); });
    const steps = logicOf(rb[bridgeLogic]!, 'the bridge\'s run');
    const differ = steps.find((x, k) => JSON.stringify(x.arrays) !== JSON.stringify(live[k]?.arrays));
    if (differ) failures.push(`at step ${differ.step} the bridge's run writes ${show(differ.arrays, 400)}, the camera's ${show(live.find((x) => x.step === differ.step)?.arrays, 400)}`);
    if (JSON.stringify(checkpointsOf(rb[bridgeLogic]!, 'the bridge\'s run')) !== JSON.stringify(liveHashes)) failures.push(`the bridge's full-state hashes ${show(checkpointsOf(rb[bridgeLogic]!, 'the bridge\'s run'), 600)} differ from the camera's ${show(liveHashes, 600)}`);
    none(failures, 'the bridge playing the camera\'s track');
  }, TIMEOUT);

  it(`${AC} a document whose device control reads hands@1 opens on a build without a camera backend and is refused with module_missing, naming the class`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, handsPiece(evidence));
    const without = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'the fixture on the build without a camera backend', { build: 'no-camera' });
    const reply = without[shown]!;
    expect(reply['outcome'], `the fixture on the build without a camera backend is refused: ${show(reply, 1500)}`).toBe('refused');
    expect(errorsOf(reply).some((x) => x['code'] === 'module_missing' && names(x, HANDS)), `an error module_missing names ${HANDS}: ${show(errorsOf(reply), 1500)}`).toBe(true);
    const withCamera = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'the fixture on the build with camera.clip');
    presented(withCamera[shown]!, 'the same fixture on the build with camera.clip');
  }, TIMEOUT);

  it(`${AC} a release build that includes camera.clip fails the build, naming the backend`, () => {
    expect(declared(CLIP_FEATURE), `crates/deep-show/Cargo.toml declares the feature ${CLIP_FEATURE}, which puts camera.clip in a build (README: Builds)`).toBe(true);
    const run = cargo(buildArgs('clip', true));
    expect(run.status, `cargo ${buildArgs('clip', true).join(' ')} fails`).not.toBe(0);
    expect(/camera\.clip/.test(run.stderr), `the release build's failure names the backend camera.clip: ${run.stderr.slice(-2000)}`).toBe(true);
  }, BUILD_TIMEOUT);
});

