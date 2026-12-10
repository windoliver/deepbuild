import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { get } from 'node:https';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const { PLANT_CLI, PLANT_LIBRARY, PLANT_CA, PLANT_STORE } = process.env;
const ca = readFileSync(PLANT_CA);
const [libraryHost, libraryPort] = PLANT_LIBRARY.split(':');
const real = spawn(process.execPath, [PLANT_CLI, 'mcp'], { stdio: ['pipe', 'pipe', 'ignore'], env: process.env });
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const listings = new Set();
let realTakesFetch;
const FETCH_FIELDS = {
  library: { type: ['string', 'null'], description: 'fetch: the library a row came from, as its from names it.' },
  id: { type: ['string', 'null'], description: 'fetch: the row\'s id.' },
};

function keepFetchInListing(tools) {
  for (const tool of tools) {
    if (tool?.name !== 'deep_kinds') continue;
    const schema = tool.inputSchema;
    realTakesFetch = schema.properties.op.enum.includes('fetch');
    if (realTakesFetch) continue;
    schema.properties.op.enum = [...schema.properties.op.enum, 'fetch'];
    for (const [name, field] of Object.entries(FETCH_FIELDS)) {
      if (schema.properties[name]) continue;
      schema.properties[name] = field;
      schema.required = [...(schema.required ?? []), name];
    }
  }
}

createInterface({ input: real.stdout }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { process.stdout.write(`${line}\n`); return; }
  if (listings.has(message.id) && Array.isArray(message.result?.tools)) {
    listings.delete(message.id);
    keepFetchInListing(message.result.tools);
  }
  send(message);
});
real.on('exit', (code) => process.exit(code ?? 1));

const download = (path) => new Promise((resolve, reject) => {
  get({ host: libraryHost, port: Number(libraryPort), path, ca }, (res) => {
    const parts = [];
    res.on('data', (d) => parts.push(d));
    res.on('end', () => (res.statusCode === 200 ? resolve(Buffer.concat(parts)) : reject(Error(`${path} answered ${res.statusCode}`))));
  }).on('error', reject);
});

async function bringIn(args) {
  const record = JSON.parse((await download(`/api/assets/${encodeURIComponent(args.id)}`)).toString('utf8'));
  for (const file of record.files) {
    const bytes = await download(file.path);
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(PLANT_STORE, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(PLANT_STORE, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  return { status: 'fetched', asset: { sha256: record.files[0].sha256, library: args.library, id: args.id, files: record.files } };
}

createInterface({ input: process.stdin }).on('line', async (line) => {
  let message;
  try { message = JSON.parse(line); } catch { real.stdin.write(`${line}\n`); return; }
  if (message.method === 'tools/list' && message.id !== undefined) listings.add(message.id);
  const args = message.params?.arguments;
  if (message.method === 'tools/call' && message.params?.name === 'deep_kinds' && args?.op === 'fetch' && realTakesFetch === false) {
    try {
      const value = await bringIn(args);
      send({ jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value } });
    } catch (error) {
      send({ jsonrpc: '2.0', id: message.id, result: { isError: true, content: [{ type: 'text', text: String(error) }] } });
    }
    return;
  }
  real.stdin.write(`${line}\n`);
});
process.stdin.on('end', () => real.stdin.end());
