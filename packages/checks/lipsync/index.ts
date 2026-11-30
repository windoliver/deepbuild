import type { CheckResult } from '@deepbuild/conformance';
import { KIND, lipsync, type Input, type Reply } from './judge.ts';

export function lipsyncSource(input: Input): 'own' | 'definition' {
  return input.by === 'agent' ? 'own' : 'definition';
}

interface Spec { lipsync?: Input }
interface Deep {
  registerCheck(type: string, runner: (spec: Spec) => Promise<CheckResult>): void;
  canvas: { read(doc: string, query: { paths: string[] }): Promise<Reply> };
}

export default function register(deep: Deep): void {
  deep.registerCheck(KIND, async (spec) => {
    if (!spec.lipsync) return { outcome: 'ran_nothing', testsRun: 0, failures: [{ test: KIND, file: '', line: 0, stack: null, assertion: false, message: `the check gives no ${KIND} input in its spec's lipsync` }], evidence: [], read: [], mask: null };
    const run = lipsync(spec.lipsync);
    let step = run.next();
    while (!step.done) step = run.next(await deep.canvas.read(String(spec.lipsync.doc), { paths: step.value }));
    return step.value;
  });
}
