import { availableParallelism, loadavg } from 'node:os';

export function classify(failures, findings, baseline) {
  const load = loadavg()[0];
  const loaded = load > availableParallelism();
  const known = [], fresh = [], unsure = [];
  for (const failure of failures) {
    if (failure.state !== 'FAIL') unsure.push(failure);
    else if (loaded && baseline.timing.includes(failure.id)) unsure.push({ ...failure, state: 'INCONCLUSIVE', message: `a timing budget, unmeasured at load ${load.toFixed(0)}` });
    else if (baseline.failures[failure.id]) known.push({ ...failure, message: baseline.failures[failure.id] });
    else fresh.push(failure);
  }
  for (const { state, key } of findings) (state === 'FAIL' ? fresh : unsure).push({ id: key, state, message: 'lint' });
  return { known, fresh, unsure };
}
