'use strict';
const { closeSync, openSync, writeSync } = require('node:fs');
const { join } = require('node:path');

const log = process.env.QUERY_PLANS_LOG_4395;

if (log) {
  const fd = openSync(log, 'a');
  process.on('exit', () => {
    try {
      closeSync(fd);
    } catch {
      return;
    }
  });
  const plain = (value) => (typeof value === 'bigint' ? { $bigint: String(value) } : Buffer.isBuffer(value) ? { $buffer: value.toString('base64') } : value);
  const written = (statement, params) => {
    const line = JSON.stringify({ sql: String(statement.source ?? ''), params: params.map((p) => (p && typeof p === 'object' && !Buffer.isBuffer(p) ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, plain(v)])) : plain(p))) });
    writeSync(fd, `${line}\n`);
  };
  const Database = require(require.resolve('better-sqlite3', { paths: [join(__dirname, '..', '..', '..', 'packages', 'record')] }));
  const prepare = Database.prototype.prepare;
  let patched = false;
  Database.prototype.prepare = function preparedAndLogged(...args) {
    const statement = prepare.apply(this, args);
    if (!patched) {
      patched = true;
      const proto = Object.getPrototypeOf(statement);
      const { all, get, iterate } = proto;
      proto.all = function allLogged(...params) {
        if (this.reader) written(this, params);
        return all.apply(this, params);
      };
      proto.get = function getLogged(...params) {
        if (this.reader) written(this, params);
        return get.apply(this, params);
      };
      proto.iterate = function iterateLogged(...params) {
        if (this.reader) written(this, params);
        return iterate.apply(this, params);
      };
    }
    return statement;
  };
}
