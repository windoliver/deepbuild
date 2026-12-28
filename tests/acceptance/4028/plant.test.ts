import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, resumesAcrossRestart, SURFACE } from './helpers.ts';

afterAll(cleanup, 60_000);

describe('#4028.695e56dc planted: a stream backed by a 100-item in-memory buffer fails criterion 1 across 200 events and a hub restart', () => {
  it(`#4028.695e56dc the hub planted ${SURFACE.plantMemoryBuffer} fails the resume check of #4028.fe27218e`, async () => {
    let failure: Error | undefined;
    try { await resumesAcrossRestart(SURFACE.plantMemoryBuffer); } catch (error) { failure = error as Error; }
    expect(failure, 'the planted 100-item buffer passed the resume check').toBeDefined();
    expect(failure!.message, `the planted buffer must fail the resume check itself, not be blocked before it: ${failure!.message}`).not.toMatch(/^BLOCKED/);
  }, 600_000);
});
