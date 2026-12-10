import { spawnSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';

const split = process.argv.indexOf('--');
const wait = Number(process.argv[process.argv.indexOf('--wait') + 1]);
const command = process.argv.slice(split + 1);
const until = Date.now() + wait * 60_000;
while (loadavg()[0] >= cpus().length) {
  if (Date.now() >= until) {
    console.log(`INCONCLUSIVE no grant: no timed grant came within ${wait} min`);
    process.exit(3);
  }
  spawnSync('/bin/sleep', ['0.2']);
}
process.exit(spawnSync(command[0], command.slice(1), { stdio: 'inherit' }).status ?? 1);
