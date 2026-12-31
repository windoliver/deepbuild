import { spawn } from 'node:child_process';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const harness = resolve(root, process.env.TWIN_HARNESS_ENTRY || 'scripts/agent-harness.mjs');
export const factsOf = (agent) => JSON.parse(readFileSync(join(root, 'adapters', agent === 'codex' ? 'codex.facts.json' : 'claude-code.facts.json'), 'utf8'));

const shimFor = (binary, agent, { drop = [], append = [], env = {} }) => {
  const shim = join(dirname(binary), `${agent}-twin`);
  const body = [
    `#!${process.execPath}`,
    `const drop = ${JSON.stringify(drop)};`,
    `const append = ${JSON.stringify(append)};`,
    `const extra = ${JSON.stringify(env)};`,
    'const args = process.argv.slice(2);',
    'const job = args.includes(\'-p\') || args[0] === \'exec\';',
    'const kept = job ? [...args.filter((arg) => !drop.includes(arg)), ...append] : args;',
    `const run = require('node:child_process').spawnSync(${JSON.stringify(binary)}, kept, { stdio: 'inherit', env: job ? { ...process.env, ...extra } : process.env });`,
    'process.exit(run.status ?? 1);',
    '',
  ].join('\n');
  writeFileSync(shim, body);
  chmodSync(shim, 0o755);
  return shim;
};

export function wrapHarness(change) {
  const argv = process.argv.slice(2);
  for (const agent of ['claude', 'codex']) {
    const at = argv.indexOf(`--${agent}`);
    if (at !== -1) argv[at + 1] = shimFor(resolve(argv[at + 1]), agent, change(agent));
  }
  const child = spawn(process.execPath, [harness, ...argv], { stdio: 'inherit' });
  child.on('close', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
