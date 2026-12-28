import { inconclusive, lane, obj } from '../1634/helpers.ts';

export interface MachineJudgement { status: string; reason: string }

export function judgeThisMachine(): MachineJudgement {
  const v = obj(lane('return b.judgeMachine();'), 'judgeMachine on this machine');
  return { status: String(v['status']), reason: String(v['reason'] ?? v['status']) };
}

export function requireReferenceMac(): void {
  const { status, reason } = judgeThisMachine();
  if (status !== 'PASS') inconclusive(`the drawn criteria run on the reference Mac: ${reason}`);
}
