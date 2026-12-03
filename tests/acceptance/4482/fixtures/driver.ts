import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { availableParallelism, loadavg } from 'node:os';
import { basename } from 'node:path';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && specifier.endsWith('.js') && context.parentURL?.startsWith('file:')) {
      const ts = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL);
      if (!existsSync(new URL(specifier, context.parentURL)) && existsSync(ts)) return next(ts.href, context);
    }
    return next(specifier, context);
  },
});

const side = process.argv[2] === 'reference' ? 'reference' : 'real';
type Hash = (bytes: AsyncIterable<Uint8Array>) => Promise<string>;
const hash: Hash = side === 'real'
  ? await import('../../../../packages/evidence/src/continuation.ts').then(({ continueDigest }) => async (bytes) => (await continueDigest(undefined, bytes)).sha256)
  : await import('./reference/digest.ts').then(({ Digest }) => async (bytes) => { const digest = new Digest(); for await (const chunk of bytes) digest.update(chunk); return digest.hex(); });

const BYTES = 64 * 1024 * 1024;
const CHUNK = 64 * 1024;
const PASSES = 9;
const input = Buffer.alloc(BYTES);
for (let i = 0, x = 4482; i < BYTES; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; input[i] = x >>> 24; }
const want = createHash('sha256').update(input).digest('hex');
const chunks = Array.from({ length: BYTES / CHUNK }, (_, i) => input.subarray(i * CHUNK, (i + 1) * CHUNK));
async function* stream(): AsyncGenerator<Uint8Array> { for (const chunk of chunks) yield chunk; }

const seconds = (time: string) => time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
function nativeDescendants(): { pid: number; name: string; cpuSeconds: number }[] {
  const ps = spawnSync('ps', ['-axww', '-o', 'pid=,ppid=,time=,comm='], { encoding: 'utf8' });
  const rows = (ps.stdout ?? '').split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    return m && Number(m[1]) !== ps.pid ? [{ pid: Number(m[1]), ppid: Number(m[2]), cpuSeconds: seconds(m[3]!), name: m[4]!.trim() }] : [];
  });
  const ours = new Set([process.pid]);
  for (let grew = true; grew;) { grew = false; for (const row of rows) if (!ours.has(row.pid) && ours.has(row.ppid)) { ours.add(row.pid); grew = true; } }
  return rows.filter((row) => row.pid !== process.pid && ours.has(row.pid) && row.name !== process.execPath && basename(row.name) !== 'node')
    .map(({ pid, name, cpuSeconds }) => ({ pid, name: basename(name), cpuSeconds }));
}

const load: number[] = [loadavg()[0]!];
let wrong = 0;
for (let i = 0; i < 2; i++) if ((await hash(stream())) !== want) wrong++;
const afterWarmup = nativeDescendants();
const passes: number[] = [];
for (let i = 0; i < PASSES; i++) {
  const start = performance.now();
  const sha256 = await hash(stream());
  passes.push(performance.now() - start);
  if (sha256 !== want) wrong++;
  load.push(loadavg()[0]!);
}
const afterPasses = nativeDescendants();
const p50Ms = [...passes].sort((a, b) => a - b)[Math.floor(PASSES / 2)]!;
const model = process.platform === 'darwin' ? spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim() : '';
process.stdout.write(`${JSON.stringify({
  side, bytes: BYTES, chunk: CHUNK, passes, p50Ms, mbps: BYTES / 1e6 / (p50Ms / 1000), wrong,
  helpers: { afterWarmup, afterPasses }, load, cores: availableParallelism(), model,
})}\n`);
process.exit(0);
