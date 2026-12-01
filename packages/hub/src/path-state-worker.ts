import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parentPort } from 'node:worker_threads';

export interface Root { top: string; leases: { id: string; key: string }[] }
export interface Changed { path: string; lease: string; rel: string; top: string }
export type StateJob = { op: 'before'; id: number; roots: Root[] } | { op: 'compare'; ids: number[]; roots: Root[] } | { op: 'drop'; ids: number[] };
interface Seen extends Changed { stamp: string }
interface Held { id: string; files: RegExp; folders: RegExp }

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const name = (segment: string): string => segment.split('*').map(literal).join('[^/]*');
const filesOf = (key: string): RegExp => new RegExp(`^${key.split('/').map((segment) => (segment === '**' ? '(?:[^/]+/)*' : `${name(segment)}/`)).join('')}$`);
const foldersOf = (key: string): RegExp => new RegExp(`^(?:${key.split('/').reduceRight((below, segment) => (segment === '**' ? '.*' : `${name(segment)}/(?:${below})?`), '')})$`);

function walk(top: string, folder: string, held: Held[], seen: Map<string, Seen>): void {
  const inside: string[] = [];
  try {
    for (const entry of readdirSync(join(top, folder), { withFileTypes: true })) {
      const rel = folder ? `${folder}/${entry.name}` : entry.name;
      if (rel === '.git') continue;
      if (entry.isDirectory()) {
        if (held.some((h) => h.folders.test(`${rel}/`))) inside.push(rel);
        continue;
      }
      const lease = held.find((h) => h.files.test(`${rel}/`))?.id;
      if (!lease) continue;
      const path = join(top, rel);
      try {
        const stat = lstatSync(path);
        seen.set(path, { stamp: `${stat.size}:${stat.mtimeMs}:${stat.ino}`, path, lease, rel, top });
      } catch {
        continue;
      }
    }
  } catch {
    return;
  }
  for (const rel of inside) walk(top, rel, held, seen);
}

const states = new Map<number, { leases: Set<string>; files: Map<string, Seen> }>();
parentPort?.on('message', (job: StateJob & { n: number }) => {
  if (job.op === 'drop') {
    for (const id of job.ids) states.delete(id);
    return;
  }
  const now = new Map<string, Seen>();
  for (const root of job.roots) walk(root.top, '', root.leases.map((lease) => ({ id: lease.id, files: filesOf(lease.key), folders: foldersOf(lease.key) })), now);
  const all = new Set(job.roots.flatMap((root) => root.leases.map((lease) => lease.id)));
  const ids: number[] = job.op === 'before' ? [] : job.ids;
  const changed = ids.map((id) => {
    const before = states.get(id) ?? states.set(id, { leases: all, files: now }).get(id)!;
    const mine = before.leases.size === all.size ? now : new Map([...now].filter(([, seen]) => before.leases.has(seen.lease)));
    const files: Changed[] = [];
    for (const [path, seen] of mine) if (before.files.get(path)?.stamp !== seen.stamp) files.push({ path, lease: seen.lease, rel: seen.rel, top: seen.top });
    for (const [path, seen] of before.files) if (!mine.has(path)) files.push({ path, lease: seen.lease, rel: seen.rel, top: seen.top });
    before.files = mine;
    return { id, files };
  });
  if (job.op === 'before') states.set(job.id, { leases: all, files: now });
  parentPort?.postMessage({ n: job.n, changed });
});
