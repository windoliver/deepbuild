import { join } from 'node:path';
import { openAsks } from '../../../packages/asks/src/index.js';
import { runCommandCheck } from '../../../packages/checks-command/src/index.js';
import { openRecord } from '../../../packages/record/src/index.js';
import { openSupervisor } from '../../../packages/supervisor/src/index.js';

const [checkout, runner, work] = process.argv.slice(2) as [string, string, string];
const record = await openRecord({ path: join(work, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
try {
  const r = await runCommandCheck({
    host: sup, run: 'run:01K48750000000000000000001', checkout, deadline: 120_000,
    spec: { kind: 'command', runner, inputs: [], depth: 'unit', oracle: 'code', contract: null },
  });
  process.stdout.write(`HUB-RUN ${JSON.stringify({ hub: process.execPath, outcome: r.outcome, testsRun: r.testsRun, mask: r.mask ?? null, evidence: r.evidence, failures: r.failures.map((f) => `${f.test}: ${f.message}`), stdout: r.output.stdout.slice(-3000), stderr: r.output.stderr.slice(-3000) })}\n`);
} finally {
  await sup.close();
  await record.close();
}
