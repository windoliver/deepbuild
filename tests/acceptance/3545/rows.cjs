'use strict';
const { closeSync, openSync, readFileSync, writeSync } = require('node:fs');
const { join } = require('node:path');
const { threadId } = require('node:worker_threads');

const REPO = join(__dirname, '..', '..', '..');
const log = process.env.READS_LOG_3545;
const now = Number(process.env.READS_NOW_3545);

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
  const lines = new Map();
  const source = (file, line) => {
    try {
      if (!lines.has(file)) lines.set(file, readFileSync(file, 'utf8').split('\n'));
      return lines.get(file)[line - 1] ?? '';
    } catch {
      return '';
    }
  };
  const callerOf = () => {
    const held = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const stack = new Error().stack ?? '';
    Error.stackTraceLimit = held;
    const frames = [];
    for (const raw of stack.split('\n').slice(1)) {
      const found = /(?:file:\/\/)?(\/[^():]+\.(?:[cm]?js|ts)):(\d+):\d+/.exec(raw);
      if (!found || found[1] === __filename) continue;
      const file = found[1].startsWith(REPO) ? found[1].slice(REPO.length).replace(/^\//, '') : found[1];
      const m = /^packages\/([^/]+)\/(?:dist|src)\/(.+)\.(?:[cm]?js|ts)$/.exec(file);
      if (!m || m[1] === 'record') continue;
      frames.push({ file: `packages/${m[1]}/src/${m[2]}.ts`, built: found[1], line: Number(found[2]), text: source(found[1], Number(found[2])) });
    }
    const named = frames.find((frame) => /\b(?:SELECT|FROM|WITH)\b/.test(frame.text));
    const at = named ?? frames[0];
    if (!at) return 'packages/record';
    return `${at.file}:${sourceLine(at)}`;
  };
  const sourceLine = (at) => {
    if (!at.built.includes('/dist/')) return at.line;
    const snippet = /\b(?:SELECT|WITH)\b[^'"`$]{0,40}/.exec(at.text)?.[0];
    if (!snippet) return at.line;
    const own = join(REPO, at.file);
    if (!lines.has(own)) source(own, 1);
    const held = lines.get(own) ?? [];
    const found = held.findIndex((text) => text.includes(snippet));
    return found >= 0 ? found + 1 : at.line;
  };
  let next = 0;
  const keys = new WeakMap();
  const keyOf = (statement) => {
    let key = keys.get(statement);
    if (key === undefined) {
      key = `${process.pid}.${threadId}.${next++}`;
      keys.set(statement, key);
      const sql = String(statement.source ?? '').replace(/\s+/g, ' ').trim();
      writeSync(fd, `${JSON.stringify({ define: key, at: callerOf(), sql })}\n`);
    }
    return key;
  };
  const count = (statement, rows) => {
    writeSync(fd, `${JSON.stringify({ rows, of: keyOf(statement) })}\n`);
  };
  const Database = require(require.resolve('better-sqlite3', { paths: [join(REPO, 'packages', 'record')] }));
  const prepare = Database.prototype.prepare;
  let patched = false;
  Database.prototype.prepare = function prepared(...args) {
    const statement = prepare.apply(this, args);
    if (!patched) {
      patched = true;
      const proto = Object.getPrototypeOf(statement);
      const all = proto.all;
      const get = proto.get;
      const iterate = proto.iterate;
      proto.all = function counted(...params) {
        const rows = all.apply(this, params);
        if (this.reader) count(this, rows.length);
        return rows;
      };
      proto.get = function counted(...params) {
        const row = get.apply(this, params);
        if (this.reader) count(this, row === undefined ? 0 : 1);
        return row;
      };
      proto.iterate = function* counted(...params) {
        let rows = 0;
        try {
          for (const row of iterate.apply(this, params)) {
            rows++;
            yield row;
          }
        } finally {
          count(this, rows);
        }
      };
    }
    if (statement.reader) keyOf(statement);
    return statement;
  };
}
