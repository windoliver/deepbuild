import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks } from '@deepbuild/asks';
import { runCommandCheck } from '@deepbuild/checks-command';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';

const [checkout, runner] = process.argv.slice(2);
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4875-hub-')));
const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
try {
  const run = await runCommandCheck({
    host: supervisor,
    run: `run:01K4875A${String(Date.now()).padStart(18, '0')}`,
    spec: { kind: 'command', runner, inputs: [], depth: 'unit', oracle: 'code', contract: null },
    checkout,
    deadline: 120_000,
  });
  process.stdout.write(JSON.stringify({ hub: process.execPath, outcome: run.outcome, testsRun: run.testsRun, mask: run.mask, failures: run.failures, stdout: run.output.stdout, stderr: run.output.stderr }));
} finally {
  await supervisor.close();
  await record.close();
  rmSync(dir, { recursive: true, force: true });
}
