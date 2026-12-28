import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('../../../../scripts/agent-harness.mjs', import.meta.url));
const argv = process.argv.slice(2);
const dropped = { '--claude': '--strict-mcp-config', '--codex': '--ignore-user-config' };
const shims = mkdtempSync(join(tmpdir(), 'h48c-shim-'));
const quote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;
for (const [flag, drop] of Object.entries(dropped)) {
  const at = argv.indexOf(flag);
  if (at < 0) continue;
  const shim = join(shims, flag.slice(2));
  writeFileSync(shim, `#!/bin/sh\nfor a do shift; [ "$a" = ${quote(drop)} ] || set -- "$@" "$a"; done\nexec ${quote(argv[at + 1])} "$@"\n`);
  chmodSync(shim, 0o755);
  argv[at + 1] = shim;
}
const result = spawnSync(process.execPath, [harness, ...argv], { stdio: 'inherit' });
process.exit(result.status ?? 1);
