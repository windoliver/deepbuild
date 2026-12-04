import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { stripRust } from './rust-source.mjs';
import { lintRoot } from './lint-root.mjs';

const UNBOUNDED_POLL = /\bwait_indefinitely\s*\(|\bPollType::Wait\s*\{[^}]*\btimeout\s*:\s*None\b/g;

const { root, needs } = lintRoot('bounded wait', 'bounded-wait-lint');

const rustFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? rustFiles(path) : name.endsWith('.rs') ? [path] : [];
});

needs('crates');
const crates = join(root, 'crates');
const sources = readdirSync(crates)
  .map((crate) => join(crates, crate, 'src'))
  .filter((src) => existsSync(src) && statSync(src).isDirectory());
const read = sources.flatMap(rustFiles);

const findings = [];
for (const file of read.sort()) {
  const path = relative(root, file).replaceAll('\\', '/');
  const code = stripRust(readFileSync(file, 'utf8'));
  for (const match of code.matchAll(UNBOUNDED_POLL)) {
    const before = code.slice(0, match.index).split('\n');
    const at = `${before.length}:${before.at(-1).length + 1}`;
    findings.push(`FAIL bounded wait: ${path}:${at}: a device poll with no timeout never gives up on a wedged device, so the check that reaches it hangs holding its leases\n  Fix: poll through deep_gpu::wait::poll(device, "<the wait's name>") or poll_until(device, sent, "<the wait's name>"), which return the expired wait after POLL_LIMIT`);
  }
}
for (const line of findings) console.log(line);
if (!findings.length) console.log(`PASS bounded wait: every device poll under crates/*/src goes through deep_gpu::wait::poll, in ${read.length} files read`);
process.exitCode = findings.length ? 1 : 0;
