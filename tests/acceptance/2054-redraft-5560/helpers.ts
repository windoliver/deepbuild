import { expect } from 'vitest';
import { obj } from '../433/helpers.ts';
import { inconclusive, lane, requireMetal } from '../1634/helpers.ts';

export function judgeThisMachine(): { status: string; reason: string } {
  const v = obj(lane('return b.judgeMachine();'), 'judgeMachine on this machine');
  expect(['PASS', 'INCONCLUSIVE'], `judgeMachine answers PASS or INCONCLUSIVE, got ${JSON.stringify(v)}`).toContain(v['status']);
  return { status: String(v['status']), reason: String(v['reason'] ?? '') };
}

export function onReferenceMacByMachineCheck(): void {
  requireMetal();
  const v = judgeThisMachine();
  if (v.status !== 'PASS') inconclusive(`the squares' readings count on a reference Mac (issue #2054: Runs on); judgeMachine: ${v.reason || v.status}`);
}
