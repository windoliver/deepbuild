// `deep show` (#806): a canvas document drawn through the hub, as deep_show draws it, from a file. Run inside an agent's
// process tree it acts as that agent's session, so it lands in that agent's writer layer; anywhere else it is yours.
// `--check` makes its reply carry the check's verdict, `--include …,pixels` is `--snap`, and `--claim` names the claim
// the check is for. It prints the reply as one JSON line with --json, and exits by the deep commands' table.
import { readFileSync, watch } from 'node:fs';
import { basename, dirname } from 'node:path';
import { call, notAnswered } from './client.js';
import { hubControl } from './paths.js';
import { startOf } from './wire.js';

const USAGE = 'Usage: deep show --doc <doc ID> --document <file> [--removes id,id] [--t <time>] [--size WxH] [--include issues,audit,timing,pixels] [--check] [--snap] [--claim <claim>] [--watch] [--json]';
const VALUED = new Set(['--doc', '--document', '--removes', '--t', '--size', '--include', '--claim']);
const SETTLE_MS = 50;
const FIELD_PATHS_SHOWN = 3;

type Shown = { outcome?: string; result?: string; reason?: string; code?: string; issues?: { severity?: string; path?: string; what?: string; fix?: string }[] };

/** Exit 0 for presented or PASS, 1 for refused or FAIL, 3 for anything not decided, 2 for a usage error. */
export async function showCommand(args: readonly string[]): Promise<number> {
  const opts = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (VALUED.has(a) && args[i + 1] !== undefined) opts.set(a, args[++i]!);
    else if (a === '--check' || a === '--snap' || a === '--json' || a === '--watch') flags.add(a);
    else return usage();
  }
  const doc = opts.get('--doc');
  const file = opts.get('--document');
  if (!doc || !file) return usage();
  if (flags.has('--watch') && opts.has('--claim')) return usage();
  const include = opts.get('--include')?.split(',').filter(Boolean) ?? ['issues'];
  if (flags.has('--snap') && !include.includes('pixels')) include.push('pixels');
  const size = opts.get('--size')?.split('x').map(Number);
  if (size && (size.length !== 2 || !size.every((n) => Number.isSafeInteger(n) && n > 0))) return usage();
  const params = {
    doc, include,
    ...(opts.has('--removes') ? { removes: opts.get('--removes')!.split(',').filter(Boolean) } : {}),
    ...(opts.has('--t') ? { t: opts.get('--t') } : {}),
    ...(size ? { size } : {}),
    ...(flags.has('--check') ? { check: true } : {}),
    ...(opts.has('--claim') ? { claim: opts.get('--claim') } : {}),
  };
  const json = flags.has('--json');
  const watching = flags.has('--watch');
  const peer = { pid: process.pid, start: (await startOf(process.pid)) ?? '' };
  const show = async (gone?: AbortSignal): Promise<number> => {
    let document: unknown;
    try {
      document = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      process.stderr.write(`deep show: can't read ${file} as JSON: ${(error as Error).message}\n`);
      return 2;
    }
    const started = performance.now();
    let reply;
    try {
      const { path: socket, token } = hubControl();
      reply = await call(socket, token, 'canvas.show', { ...params, document: JSON.stringify(document) }, peer, gone);
    } catch (error) {
      return gone?.aborted ? 0 : notAnswered(error);
    }
    if ('error' in reply) {
      process.stderr.write(`deep show: ${reply.error.remediation}\n`);
      if (json) process.stdout.write(`${JSON.stringify({ error: reply.error })}\n`);
      return 3;
    }
    const r = reply.result as Shown;
    const decided = r.result ?? (r.outcome === 'presented' ? 'PASS' : r.outcome === 'refused' ? 'FAIL' : 'BLOCKED');
    process.stdout.write(json ? `${JSON.stringify(r)}\n` : watching ? `${statusLine(r, decided, performance.now() - started)}\n` : `${r.result ?? r.outcome}${r.reason ? ` (${r.reason})` : ''}${r.code ? ` (${r.code})` : ''}\n${errorsOf(r)}`);
    return decided === 'PASS' ? 0 : decided === 'FAIL' ? 1 : 3;
  };
  return watching ? watchDocument(file, show) : show();
}

const errorsOf = (r: Shown): string => (r.issues ?? []).filter((i) => i.severity === 'error')
  .map((i) => `  ${[i.path, i.what].filter(Boolean).join(': ')}${i.fix ? `. ${i.fix}` : ''}\n`).join('');

function statusLine(r: Shown, decided: string, ms: number): string {
  const paths = (r.issues ?? []).filter((i) => i.severity === 'error' && i.path).map((i) => i.path!).slice(0, FIELD_PATHS_SHOWN);
  return `${decided}${r.code ? ` (${r.code})` : ''}${paths.length ? ` ${paths.join(', ')}` : ''} in ${Math.round(ms)} ms`;
}

async function watchDocument(file: string, show: (gone: AbortSignal) => Promise<number>): Promise<number> {
  const name = basename(file);
  const stopped = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<unknown> | undefined;
  let again = false;
  const run = (): void => {
    if (stopped.signal.aborted) return;
    if (running) { again = true; return; }
    running = show(stopped.signal).finally(() => {
      running = undefined;
      if (again) { again = false; run(); }
    });
  };
  let watcher;
  try {
    watcher = watch(dirname(file), (_event, changed) => {
      if (changed !== null && String(changed) !== name) return;
      clearTimeout(timer);
      timer = setTimeout(run, SETTLE_MS);
    });
  } catch (error) {
    process.stderr.write(`deep show: can't watch ${file}: ${(error as Error).message}\n`);
    return 2;
  }
  const done = new Promise<number>((resolve) => {
    const stop = (code: number): void => {
      process.removeListener('SIGINT', signalled);
      process.removeListener('SIGTERM', signalled);
      stopped.abort();
      clearTimeout(timer);
      watcher.close();
      resolve(code);
    };
    const signalled = (): void => stop(0);
    process.once('SIGINT', signalled);
    process.once('SIGTERM', signalled);
    watcher.on('error', (error) => {
      process.stderr.write(`deep show: stopped watching ${file}: ${error.message}\n`);
      stop(3);
    });
  });
  run();
  const code = await done;
  await running;
  return code;
}

function usage(): number {
  process.stderr.write(`${USAGE}\n`);
  return 2;
}
