import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [bin, dutyArg, lifetimeArg] = process.argv.slice(2);
const duty = Number(dutyArg);
const lifetimeSeconds = Number(lifetimeArg);
if (!bin || !(duty > 0 && duty <= 1) || !(lifetimeSeconds > 0)) {
  console.error('usage: node neighbour.mjs <gpu-neighbour binary> <duty in (0, 1]> <lifetime seconds>');
  process.exit(2);
}

const TICK_GPU_MS = 20;
const out = mkdtempSync(join(tmpdir(), 'deep-4630-neighbour-'));
const drawer = spawn(bin, ['run'], { stdio: ['pipe', 'pipe', 'inherit'] });
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  drawer.kill('SIGTERM');
  rmSync(out, { recursive: true, force: true });
  process.exit(code);
}
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
setTimeout(() => stop(0), lifetimeSeconds * 1000).unref();
drawer.on('exit', (code, signal) => {
  if (!stopping) {
    console.error(`gpu-neighbour exited (${code ?? signal}) before it was stopped`);
    stop(1);
  }
});

let sentAt = 0;
let announced = false;
function sendTick() {
  if (stopping) return;
  sentAt = performance.now();
  drawer.stdin.write(`${JSON.stringify({ out, calls: [{ call: 'tick', gpu_ms: TICK_GPU_MS }] })}\n`);
}

createInterface({ input: drawer.stdout }).on('line', (line) => {
  let answer;
  try { answer = JSON.parse(line); } catch { answer = null; }
  const reply = answer?.replies?.[0];
  if (!answer?.ok || !reply || reply.code !== undefined) {
    console.error(`gpu-neighbour's tick was not drawn: ${line.slice(0, 500)}`);
    stop(1);
    return;
  }
  if (!announced) {
    announced = true;
    process.stdout.write('drawing\n');
  }
  const took = performance.now() - sentAt;
  const idle = duty >= 1 ? 0 : (took * (1 - duty)) / duty;
  if (idle > 0) setTimeout(sendTick, idle);
  else setImmediate(sendTick);
});

sendTick();
