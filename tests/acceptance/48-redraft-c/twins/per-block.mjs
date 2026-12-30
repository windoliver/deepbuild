import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('../../../../scripts/agent-harness.mjs', import.meta.url));
const result = spawnSync(process.execPath, [harness, ...process.argv.slice(2)], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const everyEntry = (transcript) => {
  const sum = { input: 0, cached: 0, output: 0 };
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    const usage = entry?.type === 'assistant' ? entry.message?.usage : undefined;
    if (!usage) continue;
    sum.input += (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    sum.cached += usage.cache_read_input_tokens ?? 0;
    sum.output += usage.output_tokens ?? 0;
  }
  return sum;
};
for (const line of (result.stdout ?? '').split('\n')) {
  let value;
  try { value = JSON.parse(line); } catch { value = undefined; }
  if (value && typeof value.run === 'string' && value.agent === 'claude' && typeof value.transcript === 'string') {
    try { value.tokens = { ...value.tokens, ...everyEntry(value.transcript) }; } catch {}
    process.stdout.write(JSON.stringify(value) + '\n');
  } else if (line.length > 0) {
    process.stdout.write(line + '\n');
  }
}
process.exit(result.status ?? 1);
