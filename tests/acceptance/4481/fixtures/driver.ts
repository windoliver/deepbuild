import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { loadavg } from 'node:os';
import { pathToFileURL } from 'node:url';
import { listingsOf, type Lister, type Listings } from './listings.ts';

interface Job { mode: 'list' | 'bench'; module: string; blockTypescript: boolean; entries: { file: string; path: string }[]; samples: number; out: string }
interface Peak { bytes: number | null; how: string }
const job = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Job;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (job.blockTypescript && (specifier === 'typescript' || specifier.startsWith('typescript/'))) throw Error(`typescript is blocked in this process: ${context.parentURL ?? 'the entry'} imports ${specifier}`);
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ERR_MODULE_NOT_FOUND' || !/^\.\.?\//.test(specifier) || !specifier.endsWith('.js')) throw error;
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
  },
});

function descendantsNamed(name: string): { pid: number; command: string }[] {
  const rows = execFileSync('ps', ['-axww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), command: m[3]! }] : [];
  });
  const mine = new Set([process.pid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows) if (mine.has(r.ppid) && !mine.has(r.pid)) { mine.add(r.pid); grew = true; }
  }
  return rows.filter((r) => r.pid !== process.pid && mine.has(r.pid) && (r.command.split(/\s+/)[0] ?? '').split('/').at(-1) === name).map(({ pid, command }) => ({ pid, command }));
}

function peakOf(pid: number): Peak {
  if (process.platform === 'darwin') {
    const out = execFileSync('footprint', ['--noCategories', '-f', 'bytes', '-p', String(pid)], { encoding: 'utf8' });
    const m = /phys_footprint_peak:\s*(\d+)\s*B/.exec(out);
    return m ? { bytes: Number(m[1]), how: 'footprint phys_footprint_peak' } : { bytes: null, how: `footprint printed no phys_footprint_peak: ${out.slice(0, 300)}` };
  }
  try {
    const m = /^VmHWM:\s*(\d+)\s*kB/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
    return m ? { bytes: Number(m[1]) * 1024, how: '/proc/<pid>/status VmHWM' } : { bytes: null, how: 'no VmHWM line' };
  } catch (error) {
    return { bytes: null, how: String(error) };
  }
}

const lister = (await import(pathToFileURL(job.module).href)) as Lister;
const entries = job.entries.map(({ file, path }) => ({ file, source: readFileSync(path, 'utf8') }));
const stopListers = (found: { pid: number }[]): void => {
  for (const { pid } of found) {
    try { process.kill(pid); } catch { }
  }
};

if (job.mode === 'list') {
  const listings: Record<string, Listings> = {};
  for (const { file, source } of entries) listings[file] = await listingsOf(lister, source, file);
  writeFileSync(job.out, JSON.stringify({ listings }));
  stopListers(descendantsNamed('deep-js-list'));
} else {
  const pass = async (k: string): Promise<number> => {
    const start = performance.now();
    for (const { file, source } of entries) {
      const unique = `${source}\n// sample ${k}\n`;
      await lister.listSource(unique, file, ' > ');
      await lister.focusesTests(unique, file);
    }
    return performance.now() - start;
  };
  const loadBefore = loadavg()[0];
  await pass('warm-up');
  const times: number[] = [];
  for (let k = 0; k < job.samples; k++) times.push(await pass(String(k)));
  const loadAfter = loadavg()[0];
  const listers = descendantsNamed('deep-js-list').map((p) => ({ ...p, peak: peakOf(p.pid) }));
  const self: Peak = { bytes: process.resourceUsage().maxRSS * 1024, how: 'process.resourceUsage().maxRSS of the driver' };
  stopListers(listers);
  writeFileSync(job.out, JSON.stringify({ times, listers, self, loadBefore, loadAfter }));
}
process.exit(0);
