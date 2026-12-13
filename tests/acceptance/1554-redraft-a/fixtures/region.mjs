import { threadInstructions } from '../../../../benchmarks/thread-instructions.mjs';

const RUNS = 200;
const STEPS = 2_000_000;

const read = threadInstructions;

function region(steps) {
  let x = 0x9e3779b9 | 0;
  for (let i = 0; i < steps; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
  }
  return x;
}

let sink = 0;
function counted(steps) {
  const before = read();
  sink ^= region(steps);
  const after = read();
  return Number.isSafeInteger(before) && Number.isSafeInteger(after) ? after - before : null;
}

const readings = Array.from({ length: RUNS }, () => counted(STEPS));
const doubled = Array.from({ length: RUNS }, () => counted(2 * STEPS));
console.log(JSON.stringify({ readings, doubled, sink }));
