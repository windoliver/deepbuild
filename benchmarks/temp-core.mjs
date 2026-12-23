import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { openAsks } from '../packages/asks/dist/index.js';
import { openRecord } from '../packages/record/dist/index.js';
import { openSupervisor } from '../packages/supervisor/dist/index.js';

export async function openCore(dir, now = Date.now, held = {}) {
  const record = await openRecord({ path: join(dir, 'ledger.db'), now, ...held });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
  const close = async () => {
    await supervisor.close();
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { record, asks, supervisor, close };
}
