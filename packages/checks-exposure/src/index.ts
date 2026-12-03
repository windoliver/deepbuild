import type { KindBudget } from '@deepbuild/conformance';
import { kitOf } from './kit.js';
import { runExposure } from './run.js';
import type { ExposureFill } from './types.js';

export type { AuthorityAsk, FlowStep, ProjectCheck } from './project.js';
export { changeChecks, exposureJoins, judgeFlow } from './project.js';
export type { Account, ExposureFill, ExposureResult, ExposureSpec, ExposureStep, ExposureStepName, Route, Row } from './types.js';

const BUDGET: KindBudget = { time_ms: 120_000, cost_usd: 0 };

export function exposureFill(): ExposureFill {
  return { slot: 'check.kind@1', revision: 1, kind: 'exposure', budget: { ...BUDGET }, run: runExposure };
}

export const exposureKit = (): ReturnType<typeof kitOf> => kitOf(exposureFill);

export default function register(deep: { registerCheck(type: string, runner: ExposureFill['run']): void }): void {
  deep.registerCheck('exposure', exposureFill().run);
}
