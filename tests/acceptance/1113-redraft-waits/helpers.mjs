import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function underQuietLoad(box, argv) {
  if (process.platform !== 'linux') return argv;
  const loadavg = join(box.dir, 'loadavg');
  writeFileSync(loadavg, '0.00 0.00 0.00 1/1 1\n');
  return ['bwrap', '--dev-bind', '/', '/', '--ro-bind', loadavg, '/proc/loadavg', ...argv];
}
