import type { CheckResult } from '@deepbuild/conformance';
import { KIND, circuitDrawn, type Input, type Query, type Reply } from './judge.ts';

interface Spec { circuit?: Input }
interface Deep {
  registerCheck(type: string, runner: (spec: Spec) => Promise<CheckResult>): void;
  canvas: { read(doc: string, query: Query): Promise<Reply> };
}

export default function register(deep: Deep): void {
  deep.registerCheck(KIND, async (spec) => {
    if (!spec.circuit) return { outcome: 'ran_nothing', testsRun: 0, failures: [{ test: KIND, file: '', line: 0, stack: null, assertion: false, message: `the check gives no ${KIND} input in its spec's circuit` }], evidence: [], read: [], mask: null };
    const run = circuitDrawn(spec.circuit);
    let step = run.next();
    while (!step.done) step = run.next(await deep.canvas.read(String(spec.circuit.doc), step.value));
    return step.value;
  });
}
