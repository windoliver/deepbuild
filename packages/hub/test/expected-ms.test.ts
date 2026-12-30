import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { openRecord, testStorage, type Connection, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectedMs } from '../src/expected-ms.js';

describe('expectedMs', () => {
  const T = 1_760_013_451_123;
  const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
  const fixture = (name: string) => fixtures(name)[0] as { v: number; kind: string; data: Record<string, JsonValue> };
  let r: RecordStore;
  beforeEach(async () => { r = await openRecord({ path: 'record.db', now: () => T, storage: testStorage() }); });
  afterEach(() => r.close());

  it("leaves out the start of the run's stack: a journey whose stack took 90 s and whose run ended 4 s after it was ready is expected to take 4 s", async () => {
    const run = 'run:01K74G3A5C7E9G1J3M5P7R9T1V';
    const event = (name: string, id: string, ts: number, data: Record<string, JsonValue>) => {
      const e = fixture(name);
      return r.append(core, { v: e.v, id, kind: e.kind, ts, subject: run, data: { ...e.data, ...data } });
    };
    await event('run.started@2', '01K74FKZVK8Q2X5R7M3N9P4T60', T, { run, check: 'journey' });
    await event('stack.served@1', '01K74FKZVK8Q2X5R7M3N9P4T61', T + 90_000, { run, ready_ms: 90_000 });
    await event('run.finished@1', '01K74FKZVK8Q2X5R7M3N9P4T62', T + 94_000, { run, check: 'journey', outcome: 'passed' });
    expect(await expectedMs((q, p) => r.raw(q, p), 'journey')).toBe(4_000);
  });
});
