import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripRust } from './rust-source.mjs';

const UNBOUNDED_POLL = /\bwait_indefinitely\s*\(/g;

const at = process.argv.indexOf('--root');
if (at !== -1 && (!process.argv[at + 1] || process.argv[at + 1].startsWith('--'))) {
  console.log('BLOCKED bounded wait: --root takes a folder\n  Fix: node scripts/bounded-wait-lint.mjs [--root <checkout>]');
  process.exit(2);
}
const root = at === -1 ? fileURLToPath(new URL('../', import.meta.url)) : process.argv[at + 1];

const rustFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? rustFiles(path) : name.endsWith('.rs') ? [path] : [];
});

const crates = join(root, 'crates');
const sources = (existsSync(crates) ? readdirSync(crates) : [])
  .map((crate) => join(crates, crate, 'src'))
  .filter((src) => existsSync(src) && statSync(src).isDirectory());

const findings = [];
for (const file of sources.flatMap(rustFiles).sort()) {
  const path = relative(root, file).replaceAll('\\', '/');
  stripRust(readFileSync(file, 'utf8')).split('\n').forEach((code, index) => {
    for (const match of code.matchAll(UNBOUNDED_POLL)) {
      findings.push(`FAIL bounded wait: ${path}:${index + 1}:${match.index + 1}: PollType::wait_indefinitely() never gives up on a wedged device, so the check that reaches it hangs holding its leases\n  Fix: poll through deep_gpu::wait::poll(device, "<the wait's name>"), which returns the expired wait after POLL_LIMIT`);
    }
  });
}
for (const line of findings) console.log(line);
if (!findings.length) console.log('PASS bounded wait: every device poll under crates/*/src goes through deep_gpu::wait::poll');
process.exitCode = findings.length ? 1 : 0;
