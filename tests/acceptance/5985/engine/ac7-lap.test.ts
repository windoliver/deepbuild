import { describe, expect, it } from 'vitest';
import {
  AC, BODY, CONTAINER_TIMEOUT, LAP_STEPS, LAP_TRACK, LINUX_X86, TIMEOUT, WASM32, ask, caught, lapWorld, matchFailures, none, obj, onLane, onWasm32,
  prebuild, referenceMac, scratch, seekFailures, show, type JsonObject,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[7];
const firstStepNaming = (field: string): RegExp => new RegExp(`^the seek from the checkpoint at step \\d+: step \\d+: ${BODY} (.*; )?${field} is `);

describe(`${ID} the fixture car's 1,200-step lap with throttle, shifts, brake and handbrake seeks equal to playing, and its golden matches on Linux x86_64 and in wasm32`, () => {
  it(`${ID} a seek from each checkpoint of the lap gives the straight run's step hashes and vehicle state at every step to 1,200`, () => {
    none(seekFailures(), 'the lap seeked from each checkpoint');
  }, TIMEOUT);

  it(`${ID} the lap's golden recorded on macOS matches on Linux x86_64 and in the wasm32 build step for step`, () => {
    referenceMac();
    const w = lapWorld();
    const [recordedHere] = ask([{ call: 'golden', world: w, track: LAP_TRACK, steps: LAP_STEPS, store: scratch('lap-5985'), verify_on: [LINUX_X86, WASM32] }]);
    expect(recordedHere!['ok'], `the lap's golden is recorded: ${show(recordedHere)}`).toBe(true);
    const golden = obj(recordedHere!['golden'], 'the lap\'s golden');
    expect(obj(golden['machine'], 'the golden\'s machine')['os'], 'the golden is recorded on macOS').toBe('macos');
    const verify: JsonObject = { call: 'golden_verify', golden, world: w, track: LAP_TRACK, steps: LAP_STEPS };
    const [wasm] = onWasm32([verify]);
    const [linux] = onLane('linux/amd64', [verify]);
    none([
      ...matchFailures(wasm!, golden, { target: WASM32, arch: 'wasm32', machines: 'different' }, 'the lap replayed in the wasm32 build'),
      ...matchFailures(linux!, golden, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, 'the lap replayed on Linux x86_64'),
    ], 'the lap\'s golden on its second machines');
  }, CONTAINER_TIMEOUT);

  it(`${ID} (twin: checkpoint_drops_spin_rate) a checkpoint that leaves out a wheel's spin rate diverges and fails, naming the step and the field`, () => {
    const failures = seekFailures('checkpoint_drops_spin_rate');
    caught(failures, 'checkpoint_drops_spin_rate');
    expect(failures.some((x) => firstStepNaming('wheels\\.\\w+\\.spin_rate').test(x)), `a failure names the step and a wheel's spin_rate: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);

  it(`${ID} (twin: checkpoint_drops_engine_speed) a checkpoint that leaves out the engine's speed diverges and fails, naming the step and the field`, () => {
    const failures = seekFailures('checkpoint_drops_engine_speed');
    caught(failures, 'checkpoint_drops_engine_speed');
    expect(failures.some((x) => firstStepNaming('engine_speed').test(x)), `a failure names the step and engine_speed: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
