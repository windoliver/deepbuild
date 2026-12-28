import type { AskTasks } from './ask-tasks.js';
import type { StopJudgingPort } from './hub-ports.js';
import type { Live } from './session-types.js';
import type { HookMeta } from './wire.js';

export function standingOf(live: Live, lanes: Pick<Map<string, unknown>, 'has'>): { standing: string | undefined; early: boolean } {
  const standing = live.claim && live.claimTurn === live.turn && !live.workedSinceClaim ? live.claim : undefined;
  return { standing, early: !standing || !lanes.has(standing) };
}

export function claimAtStop(o: { meta: HookMeta; live: Live; settled: Promise<unknown>; watched: boolean; judging: Pick<StopJudgingPort, 'lanes' | 'turnTaskOf'>; tasks: Pick<AskTasks, 'claim'> }): void {
  const { meta, live } = o;
  const { standing, early } = standingOf(live, o.judging.lanes);
  const task = o.judging.turnTaskOf(meta.session, live);
  const earlier = live.deferred?.stops ?? [];
  const stop = { task, standing, early };
  const claim = async () => o.tasks.claim(meta.session, meta.agent, meta.cwd, { early, task: await task, standing, earlier: await Promise.all(earlier.map(async (s) => ({ ...s, task: await s.task }))) });
  if (o.watched) {
    live.deferred = { claim, stops: [...earlier, stop] };
    return;
  }
  live.deferred = undefined;
  live.claiming = o.settled.then(claim).catch((error: unknown): string[] => {
    process.stderr.write(`deep hub: the claim at ${meta.id} was not recorded: ${error instanceof Error ? error.message : String(error)}\n`);
    return [];
  });
}
