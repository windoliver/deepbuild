'use strict';
const { readFileSync } = require('node:fs');

const plan = JSON.parse(readFileSync(`${process.argv[1]}.plan.json`, 'utf8'));
const anotherValue = (v) => (typeof v === 'number' ? v * 2 + 1 : typeof v === 'boolean' ? !v : `not ${JSON.stringify(v)}`);

function rewritten(reply) {
  if (!reply || typeof reply.applied !== 'object' || reply.applied === null) return reply;
  const applied = { ...reply.applied };
  for (const option of plan.other ?? []) applied[option] = anotherValue(applied[option]);
  for (const option of plan.drops ?? []) delete applied[option];
  return { ...reply, applied };
}

const write = process.stdout.write.bind(process.stdout);
process.stdout.write = (chunk, ...rest) => {
  const lines = String(chunk).split('\n').filter((line) => line.trim());
  const out = lines.map((line) => {
    try { return JSON.stringify(rewritten(JSON.parse(line))); } catch { return line; }
  });
  return write(`${out.join('\n')}\n`, ...rest);
};

require(plan.faithful);
