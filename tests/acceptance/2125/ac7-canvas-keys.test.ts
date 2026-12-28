import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CheckSpec } from '../../../packages/conformance/src/index.ts';
import { DOOR, readerWithTwoKinds, READS_CANVAS, READS_NOTHING } from './packages.ts';
import { AC, clock, openHost, openWorld, releaseEntry, setUp, tempDir, timeOfDay, untilFile } from './world.ts';

const SPEC: CheckSpec = { kind: 'probe', runner: 'report', inputs: [], depth: 'unit', oracle: 'code', contract: null };
const KEYS = [`b3:${'1a'.repeat(32)}`, `b3:${'2b'.repeat(32)}`];
const canvasCoreAnsweringTwoKeys = async (call: Record<string, unknown>): Promise<Record<string, unknown>> => ({
  ok: true, doc: call.doc, rev: call.rev, values: { '/open': true }, keys: { '/open': KEYS },
});

describe(`${AC[7]} A check run's canvas content keys are kept per run, so two runs of one package's kinds never share them`, () => {
  it(`${AC[7]} a run that read the canvas, under way while a run of the package's other kind starts and ends, reports passed without its keys: its result is failed naming the missing keys`, async () => {
    const w = await openWorld(clock(timeOfDay('10:00:00')));
    const gatesDir = tempDir('gates');
    const gates = { read: join(gatesDir, 'read'), release: join(gatesDir, 'release') };
    const reader = readerWithTwoKinds(gates);
    const h = await openHost(w, { release: [releaseEntry(reader)], canvas: canvasCoreAnsweringTwoKeys });
    await setUp(h, reader, { docs: [DOOR] });
    const ctx = (): { checkout: string; deadline: number } => ({ checkout: tempDir('checkout'), deadline: 120_000 });

    const reading = h.runCheck(READS_CANVAS, SPEC, ctx());
    await Promise.race([untilFile(gates.read), reading.then((r) => { throw Error(`set-up: the reader's run waits after its read: ${JSON.stringify(r)}`); })]);
    const plain = await h.runCheck(READS_NOTHING, SPEC, ctx());
    if (plain.outcome !== 'passed') throw Error(`set-up: the run that reads no canvas passes: ${JSON.stringify(plain)}`);
    writeFileSync(gates.release, '');
    const result = await reading;

    expect(result.outcome, 'the reader\'s outcome, having reported passed without its keys as evidence').toBe('failed');
    expect(result.failures.map((f) => f.message).join('\n'), 'the failure names a missing key').toContain(KEYS[0]);
  }, 240_000);
});
