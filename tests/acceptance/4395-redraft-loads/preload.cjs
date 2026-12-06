'use strict';
const { closeSync, openSync, writeSync } = require('node:fs');
const { join } = require('node:path');
const { threadId } = require('node:worker_threads');

const REPO = join(__dirname, '..', '..', '..');
const log = process.env.LOADS_STATEMENTS_4395;
const now = Number(process.env.LOADS_NOW_4395);

if (Number.isFinite(now) && now > 0) {
  const RealDate = Date;
  const realNow = RealDate.now.bind(RealDate);
  const shift = now - realNow();
  const shifted = () => realNow() + shift;
  class ShiftedDate extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(shifted());
    }
    static now() {
      return shifted();
    }
  }
  globalThis.Date = ShiftedDate;
}

if (log) {
  const fd = openSync(log, 'a');
  process.on('exit', () => {
    try {
      closeSync(fd);
    } catch {
      return;
    }
  });
  const plain = (value) => (typeof value === 'bigint' ? Number(value) : Buffer.isBuffer(value) || value instanceof Uint8Array ? null : value);
  let next = 0;
  const keys = new WeakMap();
  const ran = (statement, params) => {
    if (!statement.reader) return;
    let key = keys.get(statement);
    if (key === undefined) {
      key = `${process.pid}.${threadId}.${next++}`;
      keys.set(statement, key);
      writeSync(fd, `${JSON.stringify({ define: key, sql: String(statement.source ?? ''), params }, (_, value) => plain(value))}\n`);
    }
    writeSync(fd, `${JSON.stringify({ ran: key })}\n`);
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
        proto[name] = function logged(...params) {
          ran(this, params);
          return original.apply(this, params);
        };
      }
    }
    return statement;
  };
}
