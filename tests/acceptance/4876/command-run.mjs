import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [copy, checkout] = process.argv.slice(2);
const load = (name) => import(pathToFileURL(join(copy, 'packages', name, 'dist', 'index.js')).href);
const { openRecord } = await load('record');
const { openAsks } = await load('asks');
const { openSupervisor } = await load('supervisor');
const { runCommandCheck } = await load('checks-command');

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'a4876-world-')));
const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
const spec = { kind: 'command', runner: 'node --test test/cart.test.js', inputs: [], depth: 'unit', oracle: 'code', contract: null };
const run = await runCommandCheck({ host: sup, run: 'run:01KBZ487600000000000000001', spec, checkout, deadline: 120_000 });
await sup.close();
await record.close();
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ outcome: run.outcome, mask: run.mask, evidence: run.evidence, failures: run.failures.map((f) => ({ message: f.message })) }));
