import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';

const [port, serverSocket, pidFile, program, ...args] = process.argv.slice(2);

const door = createServer((near) => {
  const far = connect(serverSocket);
  const close = () => {
    near.destroy();
    far.destroy();
  };
  near.on('error', close);
  far.on('error', close);
  near.pipe(far);
  far.pipe(near);
});

door.listen(Number(port), '127.0.0.1', () => {
  const child = spawn(program, args, { stdio: 'inherit' });
  writeFileSync(pidFile, String(child.pid));
  child.on('exit', (code) => process.exit(code ?? 1));
});
