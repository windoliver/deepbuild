import { decide, factsRun, fiveAfterWarmUp, fingerprint, hostWorld, lagRun } from './helpers.mjs';
import test from 'node:test';

const FACTS_LIMIT_MS = 5000;
const LAG_LIMIT_MS = 500;
const REFRESHES_PER_RUN = 4;

test("#1942.b3fd8575 a host's facts refresh over SSH in under 5 s: five runs after a warm-up, judged by judgeLimit on the reference Mac", {
  // deadline: turns a hung SSH call into a failure; 21 refreshes take well under a minute
  timeout: 300_000,
}, async (t) => {
  const machine = fingerprint();
  const world = await hostWorld();
  try {
    const runs = await fiveAfterWarmUp(() => factsRun(world, REFRESHES_PER_RUN));
    decide(t, 'the slowest facts refresh of each run', FACTS_LIMIT_MS, runs, machine);
  } finally {
    world.close();
  }
});

test('#1942.b3fd8575 a remote run streams its output with under 500 ms lag: five runs after a warm-up, judged by judgeLimit on the reference Mac', {
  // deadline: turns a hung remote run into a failure; six runs of about 4 s take well under a minute
  timeout: 300_000,
}, async (t) => {
  const machine = fingerprint();
  const world = await hostWorld();
  try {
    const runs = await fiveAfterWarmUp(() => lagRun(world));
    decide(t, `the largest lag of each remote run's lines (tokens ${runs.map((run) => run.token).join(', ')})`, LAG_LIMIT_MS, runs, machine);
  } finally {
    world.close();
  }
});
