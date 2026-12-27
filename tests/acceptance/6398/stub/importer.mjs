import { createInterface } from 'node:readline';
import { imported, tell } from './tell.mjs';

const replies = {
  describe: () => ({ importer: { name: 'stub-importer', version: '1.0' }, runner: 'stub-importer', options: [] }),
  reset: () => ({ ok: true }),
  import: ({ settings }) => imported(settings),
};

createInterface({ input: process.stdin })
  .on('line', (line) => {
    const request = JSON.parse(line);
    tell({ asked: request.op });
    process.stdout.write(`${JSON.stringify(replies[request.op](request))}\n`);
  })
  .on('close', () => tell({ toldToEnd: true }));
