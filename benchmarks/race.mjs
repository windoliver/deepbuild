import { bestPass } from '../packages/hub/dist/index.js';

const workloads = {
  'race-rank-50'() {
    const passes = Array.from({ length: 50 }, (_, i) => ({ attempt: i + 1, score: (i * 37) % 50, passed_at: i }));
    let best;
    for (let i = 0; i < 1000; i++) best = bestPass(passes, 'lower');
    if (best?.score !== 0 || best.attempt !== 1) throw Error(`expected attempt 1's score of 0 to rank first, got ${JSON.stringify(best)}`);
  },
};

const task = process.argv[2];
if (!workloads[task]) throw Error(`Unknown task ${task}; one of: ${Object.keys(workloads).join(', ')}`);
workloads[task]();
