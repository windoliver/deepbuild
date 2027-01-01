import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('../../../../scripts/agent-harness.mjs', import.meta.url));
const argv = process.argv.slice(2);
const dropped = { '--claude': '--strict-mcp-config', '--codex': '--ignore-user-config' };
const quote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;
for (const [flag, drop] of Object.entries(dropped)) {
  const at = argv.indexOf(flag);
  if (at < 0) continue;
  const agent = argv[at + 1];
  const real = `${agent}.real`;
  if (!existsSync(real)) renameSync(agent, real);
  writeFileSync(agent, `#!/bin/sh\nfor a do shift; [ "$a" = ${quote(drop)} ] || set -- "$@" "$a"; done\nexec ${quote(real)} "$@"\n`);
  chmodSync(agent, 0o755);
}
const result = spawnSync(process.execPath, [harness, ...argv], { stdio: 'inherit' });
process.exit(result.status ?? 1);
