import { describe, expect, it } from 'vitest';
import { expectedVerdict, loadRule, planted, titlePrefix, type Verdict } from './helpers.ts';
import type { JsonObject } from '../212/helpers.ts';

const ID = titlePrefix(1);

type Edit = (r: any) => void;
const cases: [string, JsonObject, Verdict][] = [
  ['worker_buffers at 0.4x one_instance with 0.1 ms of sync', planted({ ratio: 0.4, sync: 0.1 }), 'worker_buffers'],
  ['worker_buffers at exactly 0.5x, at most half', planted({ ratio: 0.5, sync: 0.1 }), 'worker_buffers'],
  ['worker_buffers just over 0.5x', planted({ ratio: 0.5001, sync: 0.1 }), 'one_instance'],
  ['worker_buffers at 0.6x', planted({ ratio: 0.6, sync: 0.1 }), 'one_instance'],
  ['sync exactly 0.2 ms at p95, not under it', planted({ ratio: 0.4, sync: 0.2 }), 'one_instance'],
  ['sync just under 0.2 ms at p95', planted({ ratio: 0.4, sync: 0.1999 }), 'worker_buffers'],
  ['sync 0.3 ms at p95, under the old 0.3 ms bar no longer', planted({ ratio: 0.4, sync: 0.29 }), 'one_instance'],
  ['sync 0.1 ms at p50 but 0.25 ms at p95', planted({ ratio: 0.4, sync: 0.25, sync50: 0.1 }), 'one_instance'],
  ['no sync at all', planted({ ratio: 0.4, sync: 0, sync50: 0 }), 'worker_buffers'],
  ['p50 at 0.4x but p95 at 0.6x', planted({ ratio: 0.4, ratio95: 0.6, sync: 0.1 }), 'one_instance'],
  ['p50 at 0.6x but p95 at 0.4x', planted({ ratio: 0.6, ratio95: 0.4, sync: 0.1 }), 'one_instance'],
  ['p50 at 0.4x and p95 at exactly 0.5x', planted({ ratio: 0.4, ratio95: 0.5, sync: 0.1 }), 'worker_buffers'],
  ['worker_buffers slower than one_instance', planted({ ratio: 1.3, sync: 0.1 }), 'one_instance'],
  ['0.6x whose stored verdict field says worker_buffers', planted({ ratio: 0.6, sync: 0.1, verdict: 'worker_buffers' }), 'one_instance'],
  ['0.4x whose stored verdict field says one_instance', planted({ ratio: 0.4, sync: 0.1, verdict: 'one_instance' }), 'worker_buffers'],
  ['0.4x with 0.25 ms sync whose stored verdict field says worker_buffers', planted({ ratio: 0.4, sync: 0.25, verdict: 'worker_buffers' }), 'one_instance'],
];
const twin = (name: string, edit: Edit): void => {
  const r = planted({ ratio: 0.4, sync: 0.1 });
  edit(r);
  cases.push([name, r, 'one_instance']);
};
twin('a Mac that isn\'t a reference Mac', (r) => { r.host.model = 'Mac14,2'; });
twin('the old reference Mac18,1, which the rule doesn\'t name', (r) => { r.host.model = 'Mac18,1'; });
twin('no host', (r) => { delete r.host; });
twin('no model', (r) => { delete r.host.model; });
twin('on battery', (r) => { r.host.power = 'battery'; });
twin('power not recorded', (r) => { delete r.host.power; });
twin('Low Power Mode on', (r) => { r.host.low_power_mode = true; });
twin('Low Power Mode not recorded', (r) => { delete r.host.low_power_mode; });
twin('thermal state fair', (r) => { r.host.thermal = 'fair'; });
twin('thermal state not recorded', (r) => { delete r.host.thermal; });
twin('cores not recorded', (r) => { delete r.host.cores; });
twin('load at the start above the cores', (r) => { r.load_1m.start = 18.5; });
twin('load at the end above the cores', (r) => { r.load_1m.end = 19; });
twin('load at the start not recorded', (r) => { delete r.load_1m.start; });
twin('load at the end not recorded', (r) => { delete r.load_1m.end; });
twin('no load', (r) => { delete r.load_1m; });
twin('load NaN', (r) => { r.load_1m.end = Number.NaN; });
twin('4,000 agents', (r) => { r.fixture.agents = 4000; });
twin('4 blocks', (r) => { r.fixture.blocks = 4; });
twin('no fixture', (r) => { delete r.fixture; });
twin('only 299 steps of worker_buffers', (r) => { r.forms.worker_buffers.steps = 299; });
twin('only 100 steps of one_instance', (r) => { r.forms.one_instance.steps = 100; });
twin('worker_buffers steps not recorded', (r) => { delete r.forms.worker_buffers.steps; });
twin('no one_instance form', (r) => { delete r.forms.one_instance; });
twin('no worker_buffers form', (r) => { delete r.forms.worker_buffers; });
twin('no forms', (r) => { delete r.forms; });
twin('a copy_on_write form in place of worker_buffers', (r) => { r.forms.copy_on_write = r.forms.worker_buffers; delete r.forms.worker_buffers; });
twin('worker_buffers on 8 threads', (r) => { r.forms.worker_buffers.threads = 8; });
twin('one_instance on 2 threads', (r) => { r.forms.one_instance.threads = 2; });
twin('no sync recorded', (r) => { delete r.forms.worker_buffers.sync_ms; });
twin('negative sync', (r) => { r.forms.worker_buffers.sync_ms.p50 = -0.1; r.forms.worker_buffers.sync_ms.p95 = -0.1; });
twin('worker_buffers wall time zero', (r) => { r.forms.worker_buffers.wall_ms.p50 = 0; r.forms.worker_buffers.wall_ms.p95 = 0; });
twin('one_instance wall time Infinity', (r) => { r.forms.one_instance.wall_ms.p50 = Infinity; r.forms.one_instance.wall_ms.p95 = Infinity; });
for (const form of ['one_instance', 'worker_buffers']) {
  for (const p of ['p50', 'p95']) {
    twin(`${form}.wall_ms.${p} missing`, (r) => { delete r.forms[form].wall_ms[p]; });
    twin(`${form}.wall_ms.${p} null`, (r) => { r.forms[form].wall_ms[p] = null; });
    twin(`${form}.wall_ms.${p} a string`, (r) => { r.forms[form].wall_ms[p] = String(r.forms[form].wall_ms[p]); });
  }
}
for (const p of ['p50', 'p95']) {
  twin(`worker_buffers.sync_ms.${p} missing`, (r) => { delete r.forms.worker_buffers.sync_ms[p]; });
  twin(`worker_buffers.sync_ms.${p} NaN`, (r) => { r.forms.worker_buffers.sync_ms[p] = Number.NaN; });
  twin(`worker_buffers.sync_ms.${p} a string`, (r) => { r.forms.worker_buffers.sync_ms[p] = String(r.forms.worker_buffers.sync_ms[p]); });
}
cases.push(['not an object', [] as unknown as JsonObject, 'one_instance']);

describe(`${ID} benchmarks/step-blocks.mjs's verdict(record) on planted records`, () => {
  it(`${ID} worker_buffers only at most 0.5x one_instance at p50 and p95 with sync under 0.2 ms at p95 on a reference Mac at rest; anything else, missing or malformed is one_instance, and the stored verdict is never read`, async () => {
    expect(cases.filter(([, r, want]) => expectedVerdict(structuredClone(r)) !== want).map(([name]) => name), 'INVALID unless the test\'s own copy of the design\'s rule gives each planted record its expected verdict').toEqual([]);
    const verdict = await loadRule();
    const wrong = cases.map(([name, r, want]) => [name, verdict(structuredClone(r)), want] as const).filter(([, got, want]) => got !== want);
    expect(wrong.map(([name, got, want]) => `${name}: gives ${JSON.stringify(got)}, not ${want}`), `the cases ${'benchmarks/step-blocks.mjs'} gets wrong of ${cases.length}`).toEqual([]);
  });

  it(`${ID} verdict(record) leaves the record it reads as it was`, async () => {
    const verdict = await loadRule();
    const record = planted({ ratio: 0.4, sync: 0.1, verdict: 'one_instance' });
    const before = JSON.stringify(record);
    verdict(record);
    expect(JSON.stringify(record), 'the record after verdict(record)').toBe(before);
  });
});
