import { expect, test } from 'vitest';
import {
  FIRST_VERSION_PAST_ALL_17, OLD_VERSION, engineVersionsInLock, isAtOrPast, meteringReadings, sandboxModulePin, scheduleSandboxPin,
} from './helpers.ts';

test("#2324.d9f104bf the metering table and sandbox@1's pins name the locked engine version, at or past 49.0.5", () => {
  const locked = engineVersionsInLock();
  expect(locked, 'Cargo.lock holds wasmtime once').toHaveLength(1);
  const version = locked[0] ?? '';
  expect(version, 'the new version is not the old pin').not.toBe(OLD_VERSION);
  expect(isAtOrPast(version, FIRST_VERSION_PAST_ALL_17), `${version} is at or past ${FIRST_VERSION_PAST_ALL_17}`).toBe(true);

  expect(sandboxModulePin(), 'crates/deep-canvas-sandbox/src/module.rs WASMTIME').toBe(`=${version}`);
  expect(scheduleSandboxPin(), 'crates/deep-show/schedule/full.json sandbox@1 pins.wasmtime.version').toBe(`=${version}`);

  const readings = meteringReadings();
  expect(readings.length, 'crates/deep-logic/metering.json holds a reading').toBeGreaterThan(0);
  for (const reading of readings)
    expect(reading.engines?.app, `metering reading of ${reading.fingerprint?.model} names its engine`).toBe(`wasmtime ${version}`);
});
