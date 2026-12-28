import { appendFileSync } from 'node:fs';

const RECORD = '/packages/record/dist/index.js';
const AT_ONE = 'const SCHEMA_VERSION = 1;';
const AT_TWO = 'const SCHEMA_VERSION = 2;';

export async function load(url, context, nextLoad) {
  const loaded = await nextLoad(url, context);
  if (!url.endsWith(RECORD)) return loaded;
  const source = Buffer.from(loaded.source).toString('utf8');
  if (!source.includes(AT_ONE)) throw new Error(`schema-two: ${url} holds no "${AT_ONE}" to move`);
  if (process.env.T4586_SCHEMA_MOVED) appendFileSync(process.env.T4586_SCHEMA_MOVED, `${JSON.stringify({ pid: process.pid, t: Date.now() })}\n`);
  return { ...loaded, source: source.replace(AT_ONE, AT_TWO) };
}
