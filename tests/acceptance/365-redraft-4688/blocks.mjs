import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks } from '../../../packages/asks/dist/index.js';
import { openEvidenceStore } from '../../../packages/evidence/dist/index.js';
import { openExtensionHost, openTrust, packageDigest } from '../../../packages/extension-host/dist/index.js';
import { openRecord } from '../../../packages/record/dist/index.js';
import { openSupervisor } from '../../../packages/supervisor/dist/index.js';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const task = process.argv[2];
const ROWS = 100_000;
const FILL = 1_000;
const READS = 100;
const FIRINGS = 3;
const TIMED = 5;

const keyOf = (n) => `k${n}`;
const bytesOf = (value) => Buffer.byteLength(JSON.stringify(value));
let declaredQuota = 0;
for (let n = 0; n < ROWS; n++) declaredQuota += bytesOf({ n });

const strict = `const strict = (properties: any) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });\n`;
const CODE = {
  'source-call': `export default async function (deep: any): Promise<void> {
  await deep.registerSource('ext.probe.price', { variant: 'polled', host: 'api.probe.example', path: '/q', quota: { per_minute: 1000000, per_day: 10000000 }, timeout: 5000, freshFor: 1,
    parse: (answer: any) => ({ value: Number(JSON.parse(answer.body).price), unit: 'USD' }) });
}
`,
  'store-query': `${strict}export default async function (deep: any): Promise<void> {
  await deep.store('ext.probe.item', { generation: 1, schema: strict({ n: { type: 'integer' } }), quota: { bytes: ${declaredQuota} } });
  deep.registerAction('ext.probe.fill', { declares: 'change', changes: ['ext.probe.item'], input: strict({ from: { type: 'integer' }, count: { type: 'integer' } }), output: strict({ taken: { type: 'integer' } }) },
    async (input: any) => { for (let n = input.from; n < input.from + input.count; n++) await deep.store.put('ext.probe.item', 'k' + n, { n }); return { output: { taken: input.count }, report: { verified: true, checked: 'puts answered' } }; });
  deep.registerAction('ext.probe.over', { declares: 'change', changes: ['ext.probe.item'], input: strict({ n: { type: 'integer' } }), output: strict({ refused: { type: 'string' } }) },
    async (input: any) => { let refused = ''; try { await deep.store.put('ext.probe.item', 'k' + input.n, { n: input.n }); } catch (e: any) { refused = String(e && e.message || e) || 'refused'; } return { output: { refused }, report: { verified: true, checked: 'put answered' } }; });
  deep.registerAction('ext.probe.held', { declares: 'read', reads: ['ext.probe.item'], input: strict({}), output: strict({ count: { type: 'integer' }, bytes: { type: 'integer' } }) },
    async () => { const all = await deep.store.list('ext.probe.item'); let bytes = 0; for (const item of all) bytes += new TextEncoder().encode(JSON.stringify(item.value)).length; return { count: all.length, bytes }; });
  deep.registerAction('ext.probe.lookup', { declares: 'read', reads: ['ext.probe.item'], input: strict({ seed: { type: 'integer' }, least: { type: 'integer' }, forMs: { type: 'integer' }, rows: { type: 'integer' } }), output: strict({ ms: { type: 'array', items: { type: 'number' } }, missed: { type: 'integer' } }) },
    async (input: any) => {
      const ms: number[] = [];
      let missed = 0;
      let at = input.seed;
      const t0 = performance.now();
      while (ms.length < input.least || performance.now() - t0 < input.forMs) {
        at = (at * 48271 + 11) % 2147483647;
        const key = 'k' + (at % input.rows);
        const s = performance.now();
        const got = await deep.store.get('ext.probe.item', key);
        ms.push(performance.now() - s);
        if (!got) missed++;
      }
      return { ms, missed };
    });
}
`,
  'schedule-fire': `${strict}const starts: number[] = [];
export default async function (deep: any): Promise<void> {
  await deep.schedule('ext.probe.tick', { every: 1000, deadline: 5000, declares: { readings: [], notices: [], stores: [], sends: [], noop: true } }, async () => { starts.push(Date.now()); return { noop: 'timed' }; });
  deep.registerAction('ext.probe.starts', { declares: 'read', input: strict({}), output: strict({ starts: { type: 'array', items: { type: 'number' } } }) },
    async () => ({ starts: starts.slice() }));
}
`,
}[task];
if (!CODE) throw Error('usage: node blocks.mjs <source-call | store-query | schedule-fire>');

const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // deadline: a short wait so a polled source's 1 ms freshness has passed, or between polls of the schedule's starts

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh365r-')));
const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: Date.now });
const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now, evidence });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
const trust = await openTrust({ record, now: Date.now });
const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end('{"price":187.25}'));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
let calls = 0;
let netMs = 0;
const http = async (request, signal) => {
  const url = new URL(request.url);
  if (url.hostname !== 'api.probe.example') throw Error(`no route to ${url.hostname}`);
  const t0 = performance.now();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${url.pathname}`, { method: request.method, headers: request.headers, redirect: 'manual', signal });
    return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
  } finally {
    calls++;
    netMs += performance.now() - t0;
  }
};
const folder = join(dir, 'pkg');
mkdirSync(folder);
writeFileSync(join(folder, 'index.ts'), CODE);
const manifest = {
  id: 'probe/probe', version: '1.0.0', digest: '', access: { words: ['hosts'] }, stores: ['ext.probe.item'],
  actions: ['ext.probe.fill', 'ext.probe.over', 'ext.probe.held', 'ext.probe.lookup', 'ext.probe.starts'],
  sources: [{ name: 'ext.probe.price', variant: 'polled' }],
  requires: { preview: ['deep.registerSource', 'deep.store', 'deep.store.put', 'deep.store.get', 'deep.store.list', 'deep.registerAction', 'deep.schedule'] },
};
writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
manifest.digest = packageDigest(folder);
writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
const home = join(dir, 'home');
mkdirSync(home);
const host = await openExtensionHost({ record, supervisor, trust, home, release: [{ id: manifest.id, version: manifest.version, digest: manifest.digest }], now: Date.now, http, evidence });
const target = { handle: 'ext:probe/probe', version: '1.0.0' };
const you = { writer: 'app', actor: 'you', scope: 'you' };
const call = async (action, input) => {
  const out = await host.callAction({ action, target, input, caller: you });
  if (out.status !== 'done') throw Error(`${action}: ${JSON.stringify(out).slice(0, 2000)}`);
  return out.output;
};

const timed = async (once) => {
  await once();
  const runs = [];
  const idle = [];
  const detail = [];
  for (let k = 0; k < TIMED; k++) {
    const mark = idleMark();
    const { reading, shown } = await once();
    idle.push(idleSince(mark));
    runs.push(reading);
    detail.push(shown);
  }
  return { runs, idle, detail };
};

const report = { task };
try {
  await host.ready();
  const installed = await host.install({ from: folder, builtBy: null, grant: { hosts: [{ host: 'api.probe.example', quota: { calls: 1_000_000, per_ms: 3_600_000 } }] } });
  const checked = await host.check(installed);
  if (!checked.passed) throw Error(`the probe package failed conformance: ${JSON.stringify(checked).slice(0, 2000)}`);
  const loaded = await host.load(installed);
  if (loaded.status !== 'loaded') throw Error(`the probe package did not load: ${JSON.stringify(loaded).slice(0, 2000)}`);

  if (task === 'source-call') {
    Object.assign(report, await timed(async () => {
      let added = 0;
      for (let i = 0; i < READS; i++) {
        await pause(3);
        const [callsBefore, netBefore] = [calls, netMs];
        const t0 = performance.now();
        const read = await host.readSource('ext.probe.price');
        const spent = performance.now() - t0;
        if (read.status !== 'reading') throw Error(`a read: ${JSON.stringify(read).slice(0, 2000)}`);
        if (calls - callsBefore !== 1) throw Error(`a read made ${calls - callsBefore} calls to the network, not one: its time isn't one source call's`);
        added += spent - (netMs - netBefore);
      }
      const mean = added / READS;
      return { reading: mean, shown: `${READS} calls, ${mean.toFixed(3)} ms each beyond the network` };
    }));
  } else if (task === 'store-query') {
    for (let from = 0; from < ROWS; from += FILL) await call('ext.probe.fill', { from, count: FILL });
    const over = await call('ext.probe.over', { n: ROWS });
    const held = await call('ext.probe.held', {});
    report.quota = { declared: declaredQuota, items: held.count, bytes: held.bytes, refused: over.refused };
    let seed = 7;
    Object.assign(report, await timed(async () => {
      const out = await call('ext.probe.lookup', { seed: seed++, least: 2_000, forMs: 300, rows: ROWS });
      if (out.missed) throw Error(`${out.missed} of ${out.ms.length} lookups of keys the store holds found nothing`);
      const at95 = p95(out.ms);
      return { reading: at95, shown: `${out.ms.length} lookups, p95 ${at95.toFixed(3)} ms` };
    }));
  } else {
    const startsNow = async () => (await call('ext.probe.starts', {})).starts;
    Object.assign(report, await timed(async () => {
      const before = (await startsNow()).length;
      const until = Date.now() + 30_000; // deadline: three runs of a 1 s cadence come well inside 30 s; past it the schedule isn't firing
      let starts = await startsNow();
      while (starts.length < before + FIRINGS) {
        if (Date.now() > until) throw Error(`the schedule started ${starts.length - before} runs in 30 s on a 1 s cadence`);
        await pause(50);
        starts = await startsNow();
      }
      const dues = (await host.runs('ext.probe.tick')).map((r) => r.due).filter((due) => Number.isFinite(due));
      const late = starts.slice(before, before + FIRINGS).map((at) => {
        const slots = dues.filter((due) => due <= at);
        if (!slots.length) throw Error(`a job started at ${at} with no run of its schedule due at or before it: ${JSON.stringify(dues.slice(-8))}`);
        return at - Math.max(...slots);
      });
      const worst = Math.max(...late);
      return { reading: worst, shown: `${FIRINGS} runs started ${late.join(', ')} ms after their slots` };
    }));
  }
  console.log(JSON.stringify(report));
} finally {
  await host.close();
  server.close();
  await supervisor.close();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
}
