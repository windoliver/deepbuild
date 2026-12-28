import { spawn } from 'node:child_process';
import { describe, it } from 'vitest';
import { scenario, showCall } from '../213/helpers.ts';
import {
  CRITERIA, DOC, TIMEOUT, binOf, failsNaming, frameCost, inconclusiveFailures, machineJudged, none, onReferenceMac, overdrawScene, readAfterShows,
  useBuilds, useTemp,
} from './helpers.ts';

const ID = CRITERIA[5];
useBuilds(['show']);
const temp = useTemp();

describe(`${ID} the read is INCONCLUSIVE off the reference Mac or with the GPU shared`, () => {
  it(`${ID} off the reference Mac the read is INCONCLUSIVE, naming the machine, with no number; a planted read that measures anyway fails`, ({ skip }) => {
    if (onReferenceMac()) skip(`this machine is a reference Mac: ${JSON.stringify(machineJudged())}`);
    const ev = temp();
    const [honest] = readAfterShows(binOf('show'), ev, DOC(40), [overdrawScene(true)], [frameCost(DOC(40))], 'the eight planes');
    none(inconclusiveFailures(honest, /reference Mac/i), 'off the reference Mac, the read');
    const [planted] = readAfterShows(binOf('show'), ev, DOC(41), [overdrawScene(true)], [frameCost(DOC(41))], 'the eight planes', 'frame_cost_any_machine');
    failsNaming(inconclusiveFailures(planted, /reference Mac/i), [/not INCONCLUSIVE|carries a number/], 'the read that measures off the reference Mac');
  }, TIMEOUT);

  it(`${ID} with another process drawing on the GPU, the read is INCONCLUSIVE, naming the GPU's other users or the machine, with no number`, () => {
    const ev = temp();
    const bin = binOf('show');
    const load = spawn(bin, ['run'], { stdio: ['pipe', 'ignore', 'ignore'] });
    load.stdin.end(`${JSON.stringify(scenario(temp(), [DOC(42)], [showCall(DOC(42), overdrawScene(true)), ...Array.from({ length: 20 }, () => frameCost(DOC(42)))]))}\n`);
    try {
      const [reply] = readAfterShows(bin, ev, DOC(43), [overdrawScene(true)], [frameCost(DOC(43))], 'the eight planes beside another GPU user');
      none(inconclusiveFailures(reply, onReferenceMac() ? /gpu_others|other users|other process/i : /reference Mac/i), 'the read beside another GPU user');
    } finally {
      if (load.exitCode === null && load.pid !== undefined) process.kill(load.pid, 'SIGKILL');
    }
  }, TIMEOUT);
});
