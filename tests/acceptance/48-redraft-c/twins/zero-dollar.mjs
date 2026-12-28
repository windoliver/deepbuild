import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('../../../../scripts/agent-harness.mjs', import.meta.url));
const result = spawnSync(process.execPath, [harness, ...process.argv.slice(2)], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
for (const line of (result.stdout ?? '').split('\n')) {
  let value;
  try { value = JSON.parse(line); } catch { value = undefined; }
  if (value && typeof value.run === 'string') {
    value.cost = { basis: 'reported', usd: 0 };
    value.tokens = { input: 0, cached: 0, output: 0, count: 'exact', covers: 'session' };
    process.stdout.write(JSON.stringify(value) + '\n');
  } else if (line.length > 0) {
    process.stdout.write(line + '\n');
  }
}
process.exit(result.status ?? 1);
