import { createInterface } from 'node:readline';
import { leaveProcessOnOutput } from './leave.mjs';
import { tell } from './tell.mjs';

const replies = {
  describe: { importer: { name: 'stub-importer', version: '1.0' }, runner: 'stub-importer', options: [] },
  reset: { ok: true },
};

tell({ pid: process.pid });
leaveProcessOnOutput();
createInterface({ input: process.stdin }).on('line', (line) => {
  const { op } = JSON.parse(line);
  tell({ asked: op });
  if (replies[op]) process.stdout.write(`${JSON.stringify(replies[op])}\n`);
});
