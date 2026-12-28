'use strict';
const { closeSync, openSync, writeSync } = require('node:fs');
const { join } = require('node:path');

const REPO = join(__dirname, '..', '..', '..');
const log = process.env.SQL_LOG_4395;

if (log) {
  const fd = openSync(log, 'a');
  process.on('exit', () => {
    try {
      closeSync(fd);
    } catch {
      return;
    }
  });
  const encoded = (params) => JSON.stringify(params, (_, v) => (typeof v === 'bigint' ? { $bigint: v.toString() } : Buffer.isBuffer(v) ? { $hex: v.toString('hex') } : v));
  const noted = (statement, params) => {
    const sql = String(statement.source ?? '').replace(/\s+/g, ' ').trim();
    try {
      writeSync(fd, `${JSON.stringify({ db: statement.database?.name, sql, params: encoded(params) })}\n`);
    } catch {
      return;
    }
  };
  const Database = require(require.resolve('better-sqlite3', { paths: [join(REPO, 'packages', 'record')] }));
  const prepare = Database.prototype.prepare;
  let patched = false;
  Database.prototype.prepare = function prepared(...args) {
    const statement = prepare.apply(this, args);
    if (!patched) {
      patched = true;
      const proto = Object.getPrototypeOf(statement);
      for (const name of ['all', 'get', 'iterate']) {
        const original = proto[name];
        proto[name] = function counted(...params) {
          if (this.reader) noted(this, params);
          return original.apply(this, params);
        };
      }
    }
    return statement;
  };
}
