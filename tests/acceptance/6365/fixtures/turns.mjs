import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const WAIT = 'until [ -e "$1" ] || ! kill -0 "$2" 2>/dev/null; do sleep 0.2; done';

const letGo = (file) => new Promise((resolve, reject) => {
  if (existsSync(file)) return resolve();
  spawn('/bin/sh', ['-c', WAIT, 'sh', file, String(process.pid)], { stdio: 'ignore' }).on('error', reject).on('exit', () => resolve());
});

export async function playTurn({ behavior, issue, launch, dir, bash, step, stop, taste }) {
  step('mid-turn');
  if (behavior === 'sixty') step('turn over', { code: await bash('sleep 60') });
  else await letGo(join(dir, `go-${issue}-${launch}`));
  if (behavior === 'asks') return taste();
  return stop('I found nothing to change.');
}
