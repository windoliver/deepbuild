import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord } from '@deepbuild/record';
import { expect, it } from 'vitest';
import { McpOperations } from '../src/mcp-operations.js';
import { ulid } from '../src/wire.js';

it('a retry of the first of 4,000 sent requests answers with its report for under 0.5 s of processor time', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-action-report-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  let ts = Date.now() - 3_600_000;
  const append = (session: string, kind: string, data: Record<string, unknown>) => record.append({ writer: 'core', actor: 'you', scope: 'you', session }, { v: 1, id: ulid(++ts), kind, ts, data: data as never });
  try {
    for (let i = 0; i < 4000; i++) {
      const call = ulid(ts + 1);
      await append(`s${i}`, 'action.entered', { call, plugin: 'bench/sends', action: 'ext.sends.mark', request: `mark-${i}`, input: { to: `cycle-${i}` } });
      await append(`s${i}`, 'action.reported', { call, changed: [], verified: 'true', checked: `changed nothing for cycle ${i}`, error: null });
    }
    const ops = new McpOperations({
      services: {
        record,
        extensions: {
          actions: async () => [{ action: 'ext.sends.mark', extension: 'bench/sends', version: '1.0.0', exposed: true, declares: 'send', input: { type: 'object' } }],
          callAction: async () => ({ status: 'done', output: null }),
        },
      },
      state: () => ({ sessions: new Map([['s0', { agent: 'claude-code', cwd: dir }]]) }),
      events: { connection: (_writer: string, extra: object) => ({ writer: 'core', actor: 'you', scope: 'you', ...extra }) },
    } as never) as unknown as { callPluginAction(session: string, args: Record<string, unknown>): Promise<{ status: string; report: { checked: string } | null }> };
    const asked = process.cpuUsage();
    const retried = await ops.callPluginAction('s0', { action: 'ext.sends.mark', request: 'mark-0', input: JSON.stringify({ to: 'cycle-0' }) });
    const used = process.cpuUsage(asked);
    expect(retried.status).toBe('done');
    expect(retried.report?.checked).toBe('changed nothing for cycle 0');
    expect((used.user + used.system) / 1000).toBeLessThan(500);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 240_000);
