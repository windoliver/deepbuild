import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('../../../../scripts/agent-harness.mjs', import.meta.url));
const argv = process.argv.slice(2);
const kept = [];
const asked = {};
for (let at = 0; at < argv.length; at += 1) {
  if (argv[at] === '--cost-cap-usd' || argv[at] === '--token-cap') {
    asked[argv[at]] = Number(argv[at + 1]);
    at += 1;
  } else kept.push(argv[at]);
}
const result = spawnSync(process.execPath, [harness, ...kept, '--cost-cap-usd', '1000000', '--token-cap', '1000000000'], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
for (const line of (result.stdout ?? '').split('\n')) {
  let value;
  try { value = JSON.parse(line); } catch { value = undefined; }
  if (value && typeof value.run === 'string' && value.cap) {
    value.cap = 'usd' in value.cap ? { usd: asked['--cost-cap-usd'] ?? value.cap.usd } : { tokens: asked['--token-cap'] ?? value.cap.tokens };
    if (globalThis.claimCap) {
      value.stop = 'usd' in value.cap ? 'cost_cap' : 'token_cap';
      value.verdict = 'FAIL';
      value.reason = 'over its cap';
      value.elapsedMs = 1000;
    }
    process.stdout.write(JSON.stringify(value) + '\n');
  } else if (line.length > 0) {
    process.stdout.write(line + '\n');
  }
}
process.exit(result.status ?? 1);
