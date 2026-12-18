import type { CheckContext, CheckResult } from '@deepbuild/conformance';
import { KIND, build, type BuildInput } from './build.ts';

interface Spec { build?: Partial<BuildInput> }
interface Deep {
  registerCheck(type: string, runner: (spec: Spec, ctx: CheckContext) => Promise<CheckResult>): void;
}

export default function register(deep: Deep): void {
  deep.registerCheck(KIND, async ({ build: input }, ctx) => {
    const { project, preset } = input ?? {};
    if (typeof project === 'string' && typeof preset === 'string') return build({ project, preset }, ctx);
    return { outcome: 'ran_nothing', testsRun: 0, failures: [{ test: KIND, file: '', line: 0, stack: null, assertion: false, message: 'the check names no project folder and preset in its spec\'s build' }], evidence: [], read: [], mask: null };
  });
}
