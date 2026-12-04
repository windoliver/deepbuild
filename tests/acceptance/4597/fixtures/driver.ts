import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { availableParallelism, loadavg } from 'node:os';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && specifier.endsWith('.js') && context.parentURL?.startsWith('file:')) {
      const source = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL);
      if (!existsSync(new URL(specifier, context.parentURL)) && existsSync(source)) return next(source.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { fileName: fileURLToPath(url), compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, rewriteRelativeImportExtensions: true } });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});

const side = process.argv[2] === 'reference' ? 'reference' : 'real';
type ScrubText = (text: string, run?: { held?: readonly string[] }) => string;
const scrubText: ScrubText = side === 'real'
  ? (await import('../../../../packages/evidence/src/scrubbing.ts')).scrubText
  : (await import('./reference/scrubbing.ts')).scrubText;

const BYTES = 64 * 1024 * 1024;
const PASSES = 9;
const WORDS = ['alpha', 'river', 'stone', 'window', 'garden', 'lamp', 'orbit', 'copper', 'meadow', 'signal', 'harbor', 'violet'];
let x = 4597;
const next = (below: number) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % below; };
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789%+/=@#$&:;,? ';
const held = Array.from({ length: 40 }, () => ALPHABET[next(ALPHABET.length)]).join('');
const heldBytes = Buffer.from(held);
const base64At = (lead: number) => Buffer.concat([Buffer.alloc(lead, 7), heldBytes]).toString('base64');
const coreAt = (lead: number) => base64At(lead).slice(Math.ceil((8 * lead) / 6), Math.floor((8 * (lead + heldBytes.length)) / 6));
const urlSafe = (b64: string) => b64.replaceAll('+', '-').replaceAll('/', '_');
const written = [held, encodeURIComponent(held), encodeURIComponent(held).replace(/%[0-9A-F]{2}/g, (h) => h.toLowerCase()), ...[0, 1, 2].flatMap((lead) => [base64At(lead), urlSafe(base64At(lead))])];
const forms = [held, encodeURIComponent(held), encodeURIComponent(held).replace(/%[0-9A-F]{2}/g, (h) => h.toLowerCase()), ...[0, 1, 2].flatMap((lead) => [coreAt(lead), urlSafe(coreAt(lead))])];
const lines: string[] = [];
let size = 0;
while (size < BYTES) {
  const words = Array.from({ length: 6 + next(14) }, () => WORDS[next(WORDS.length)]);
  const kind = next(50);
  const line = kind === 0 ? JSON.stringify({ type: 'tool_result', content: `${words.join(' ')} ${written[next(written.length)]}` })
    : kind === 1 ? `export API_TOKEN=${words.join('_')}`
    : kind === 2 ? JSON.stringify({ password: words.join('-'), user: words[0] })
    : words.join(' ');
  lines.push(line); size += line.length + 1;
}
const input = `${lines.join('\n')}\n`.slice(0, BYTES);
const run = { held: [held] };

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
let output = '';
for (let i = 0; i < 2; i++) output = scrubText(input, run);
const afterWarmup = nativeDescendants();
const passes: number[] = [];
for (let i = 0; i < PASSES; i++) {
  const start = performance.now();
  output = scrubText(input, run);
  passes.push(performance.now() - start);
  load.push(loadavg()[0]!);
}
const afterPasses = nativeDescendants();
const leaks = forms.reduce((sum, form) => sum + output.split(form).length - 1, 0);
const p50Ms = [...passes].sort((a, b) => a - b)[Math.floor(PASSES / 2)]!;
const model = process.platform === 'darwin' ? spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim() : '';
process.stdout.write(`${JSON.stringify({
  side, bytes: Buffer.byteLength(input), passes, p50Ms, mbps: Buffer.byteLength(input) / 1e6 / (p50Ms / 1000),
  outputSha256: createHash('sha256').update(output).digest('hex'), leaks,
  helpers: { afterWarmup, afterPasses }, load, cores: availableParallelism(), model,
})}\n`);
process.exit(0);
