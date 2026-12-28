import { spawn } from 'node:child_process';

if (process.argv.slice(2).join(' ') === 'hub run') {
  const stream = spawn('/usr/bin/log', ['stream', '--style', 'ndjson'], { stdio: ['ignore', 'pipe', 'ignore'] });
  stream.stdout.resume();
  process.on('exit', () => stream.kill());
}
