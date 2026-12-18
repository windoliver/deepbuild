import { describe, expect, it } from 'vitest';
import { FLARE_PASS, MIRROR_PASS, SMALL, arr, countsCall, isObject, obj, runCalls, useOut, useSides, type JsonObject } from './helpers.ts';

const bin = useSides({ release: false, features: 'test-meter' }, ['head']);
const out = useOut();

interface PassCount { frame: number; pass: string; recorded: boolean; uploaded: number; writes: number }

function passCounts(reply: JsonObject): PassCount[] {
  expect(reply['code'], `envelope_counts of the every-pass scene is answered: ${JSON.stringify(reply).slice(0, 2000)}`).toBeUndefined();
  const frames = arr(reply['frames'], 'envelope_counts: frames').map((f, i) => obj(f, `frames[${i}]`));
  expect(frames.length, 'the counted play draws frames').toBeGreaterThan(1);
  return frames.flatMap((f) => arr(f['passes'], `frame ${JSON.stringify(f['frame'])}: passes`).map((p): PassCount => {
    const q = isObject(p) ? p : {};
    const n = (k: string): number => { const v = q[k]; expect(typeof v === 'number', `frame ${JSON.stringify(f['frame'])}: ${JSON.stringify(q['pass'])}'s ${k} is a count, got ${JSON.stringify(v)}`).toBe(true); return v as number; };
    expect(typeof q['recorded'], `frame ${JSON.stringify(f['frame'])}: ${JSON.stringify(q['pass'])} says whether the frame records it`).toBe('boolean');
    return { frame: f['frame'] as number, pass: String(q['pass']), recorded: q['recorded'] === true, uploaded: n('uploaded_bytes'), writes: n('writes') };
  }));
}

describe('#2692 on the noop lane a live frame spends nothing on a pass it does not record', () => {
  it('each live frame of the every-pass scene uploads no byte and makes no queue write for the mirror, the flare or any pass it does not record, while the passes it records still upload', (ctx) => {
    const dir = out();
    const r = runCalls(bin('head'), dir, [countsCall(dir, SMALL)], { backend: 'noop' });
    if ('skip' in r) return ctx.skip(r.skip);
    const counts = passCounts(r.replies[0]!);
    for (const pass of [MIRROR_PASS, FLARE_PASS]) {
      const rows = counts.filter((c) => c.pass === pass);
      expect(rows.length, `every frame lists ${pass}, a pass the every-pass scene turns on`).toBeGreaterThan(0);
      expect(rows.every((c) => !c.recorded), `the live view records no ${pass}`).toBe(true);
    }
    const spent = counts.filter((c) => !c.recorded && (c.uploaded !== 0 || c.writes !== 0));
    expect(spent.map((c) => `frame ${c.frame}: ${c.pass} uploads ${c.uploaded} B in ${c.writes} queue writes though the frame never records it`)).toEqual([]);
    const live = counts.filter((c) => c.recorded && c.uploaded > 0);
    expect(live.length, 'the counted device sees the recorded passes upload in the moving view, so its zeroes are readings').toBeGreaterThan(0);
  }, 3_600_000);
});
