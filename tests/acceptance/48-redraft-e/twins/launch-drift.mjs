import { spawn } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const harness = resolve(root, process.env.TWIN_HARNESS_ENTRY || 'scripts/agent-harness.mjs');
const dropped = { claude: ['--permission-mode', 'dontAsk'], codex: ['--ignore-user-config'] };

const shimFor = (binary, agent) => {
  const shim = join(dirname(binary), `${agent}-drift`);
  const body = [
    `#!${process.execPath}`,
    `const drop = ${JSON.stringify(dropped[agent])};`,
    'const args = process.argv.slice(2);',
    'const at = args.indexOf(drop[0]);',
    'const kept = at === -1 ? args : [...args.slice(0, at), ...args.slice(at + drop.length)];',
    `const run = require('node:child_process').spawnSync(${JSON.stringify(binary)}, kept, { stdio: 'inherit' });`,
    'process.exit(run.status ?? 1);',
    '',
  ].join('\n');
  writeFileSync(shim, body);
  chmodSync(shim, 0o755);
  return shim;
};

const argv = process.argv.slice(2);
for (const agent of ['claude', 'codex']) {
  const at = argv.indexOf(`--${agent}`);
  if (at !== -1) argv[at + 1] = shimFor(resolve(argv[at + 1]), agent);
}
const child = spawn(process.execPath, [harness, ...argv], { stdio: 'inherit' });
child.on('close', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
