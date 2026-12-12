import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [transcript, modulePath, factsPath] = process.argv.slice(2);
const target = resolve(transcript);
const facts = JSON.parse(fs.readFileSync(factsPath, 'utf8')).taskList;

const counted = { bytes: 0, peak: 0 };
const sample = () => {
  const rss = process.memoryUsage.rss();
  if (rss > counted.peak) counted.peak = rss;
};
const isTarget = (path) => {
  if (typeof path === 'number' || path === undefined || path === null) return false;
  try { return resolve(path instanceof URL ? fileURLToPath(path) : String(path)) === target; } catch { return false; }
};
const add = (n) => { if (Number.isFinite(n)) counted.bytes += n; sample(); };
const lengthOf = (data) => (typeof data === 'string' ? Buffer.byteLength(data) : data?.length ?? 0);

const watchedFds = new Set();
const watchHandle = (handle) => {
  for (const name of ['read', 'readv']) {
    const original = handle[name].bind(handle);
    handle[name] = async (...args) => { const out = await original(...args); add(out.bytesRead); return out; };
  }
  const readWhole = handle.readFile.bind(handle);
  handle.readFile = async (...args) => { const out = await readWhole(...args); add(lengthOf(out)); return out; };
  return handle;
};

const openPromise = fsp.open;
fsp.open = async (path, ...rest) => { const handle = await openPromise(path, ...rest); return isTarget(path) ? watchHandle(handle) : handle; };
const readFilePromise = fsp.readFile;
fsp.readFile = async (path, ...rest) => {
  const watched = isTarget(path);
  const out = await readFilePromise(path, ...rest);
  if (watched) add(lengthOf(out));
  return out;
};
const readFileSync = fs.readFileSync;
fs.readFileSync = (path, ...rest) => { const out = readFileSync(path, ...rest); if (isTarget(path)) add(lengthOf(out)); return out; };
const readFileCallback = fs.readFile;
fs.readFile = (path, ...rest) => {
  const done = rest.pop();
  readFileCallback(path, ...rest, (error, out) => { if (!error && isTarget(path)) add(lengthOf(out)); done(error, out); });
};
const openSync = fs.openSync;
fs.openSync = (path, ...rest) => { const fd = openSync(path, ...rest); if (isTarget(path)) watchedFds.add(fd); return fd; };
const openCallback = fs.open;
fs.open = (path, ...rest) => {
  const done = rest.pop();
  openCallback(path, ...rest, (error, fd) => { if (!error && isTarget(path)) watchedFds.add(fd); done(error, fd); });
};
const readSync = fs.readSync;
fs.readSync = (fd, ...rest) => { const n = readSync(fd, ...rest); if (watchedFds.has(fd)) add(n); return n; };
const readCallback = fs.read;
fs.read = (fd, ...rest) => {
  const done = rest.pop();
  readCallback(fd, ...rest, (error, n, buffer) => { if (!error && watchedFds.has(fd)) add(n); done(error, n, buffer); });
};
syncBuiltinESMExports();

if (!existsSync(modulePath)) {
  process.stdout.write(JSON.stringify({ blocked: `${modulePath} is missing; build the packages first: npm run build --workspaces` }));
  process.exit(0);
}
const { OpenItems } = await import(pathToFileURL(modulePath).href);
const unused = (what) => () => { throw Error(`${what} is not part of this claim`); };
const opened = [];
const items = new OpenItems({
  raw: async () => [],
  append: async (_connection, input) => { if (input.kind === 'open_item.opened') opened.push(String(input.data.text)); },
  connection: () => ({ writer: 'core', actor: 'core', scope: 'core' }),
  asks: unused('an ask'), pin: unused('a pin'), github: unused('GitHub'),
  now: () => Date.now(),
  taskList: (agent) => (agent === 'claude-code' ? facts : undefined),
});

globalThis.gc();
globalThis.gc();
const before = process.memoryUsage.rss();
const maxBefore = process.resourceUsage().maxRSS * 1024;
counted.peak = before;
counted.bytes = 0;
await items.atClaim({ session: 's-claim', agent: 'claude-code', task: 'task-claim', cwd: tmpdir(), base: 'HEAD', message: 'Done.', transcript: target, pr: undefined, same: true });
sample();
const maxAfter = process.resourceUsage().maxRSS * 1024;
const peak = Math.max(counted.peak, maxAfter > maxBefore ? maxAfter : 0);
process.stdout.write(JSON.stringify({ bytes: counted.bytes, opened, rise: Math.max(0, peak - before), before, peak }));
