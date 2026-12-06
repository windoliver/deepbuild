import { openSync, writeSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const log = process.env.STATEMENTS_LOG;
const recordPackage = fileURLToPath(new URL('../../../packages/record/package.json', import.meta.url));
const Database = createRequire(recordPackage)('better-sqlite3');
const statement = Object.getPrototypeOf(new Database(':memory:').prepare('SELECT 1'));
const traced = Symbol.for('statements-traced-4395');

if (log && !statement[traced]) {
  const fd = openSync(log, 'a');
  statement[traced] = true;
  for (const method of ['all', 'get', 'iterate', 'run']) {
    const original = statement[method];
    statement[method] = function tracedStatement(...params) {
      writeSync(fd, `${JSON.stringify({ sql: this.source })}\n`);
      return original.apply(this, params);
    };
  }
}
