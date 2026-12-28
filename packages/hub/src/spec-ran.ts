import type { RecordStore } from '@deepbuild/record';
import { approvedSpec } from './approved-spec.js';
import { baseOf } from './dependencies.js';
import { approvedChecks } from './spec-checks.js';

export async function specRan(cwd: string, claim: string, record: Pick<RecordStore, 'raw' | 'resolve'>): Promise<boolean> {
  const base = (await baseOf(cwd)) ?? '0'.repeat(40);
  const checks = approvedChecks(await approvedSpec(cwd, base, record)).map((c) => c.check);
  const ran = new Set(((await record.raw(`SELECT check_id FROM runs WHERE claim_id = ? AND ended IS NOT NULL`, [claim.slice('claim:'.length)])) as { check_id: string | null }[]).map((r) => r.check_id));
  return checks.length > 0 && checks.every((c) => ran.has(c));
}
