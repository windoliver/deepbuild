import type { CheckContext, CheckResult } from '@deepbuild/conformance';
import { KIND, build, type BuildInput } from './build.ts';
import { sweep, type RecordReader } from './sweep.ts';

interface Spec { build?: Partial<BuildInput> }
interface Deep {
  registerCheck(type: string, runner: (spec: Spec, ctx: CheckContext) => Promise<CheckResult>): void;
  record: RecordReader;
}

export default function register(deep: Deep): void {
  let sweeping: Promise<void> | undefined, again = false;
  const sweepSoon = (): void => {
    if (sweeping) { again = true; return; }
    sweeping = new Promise<void>((done) => setImmediate(done)).then(() => sweep(deep.record, Date.now())).catch((error: unknown) => {
      process.stderr.write(`deepbuild/game-project: the sweep of ~/.deepbuild/builds stopped: ${error instanceof Error ? error.message : String(error)}\n`);
    }).finally(() => {
      sweeping = undefined;
      if (again) { again = false; sweepSoon(); }
    });
  };
  deep.registerCheck(KIND, async ({ build: input }, ctx) => {
    const { project, preset } = input ?? {};
    if (typeof project !== 'string' || typeof preset !== 'string') return { outcome: 'ran_nothing', testsRun: 0, failures: [{ test: KIND, file: '', line: 0, stack: null, assertion: false, message: 'the check names no project folder and preset in its spec\'s build' }], evidence: [], read: [], mask: null };
    try {
      return await build({ project, preset }, ctx);
    } finally {
      sweepSoon();
    }
  });
}
