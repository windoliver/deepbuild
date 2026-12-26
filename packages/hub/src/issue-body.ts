import { hostname } from 'node:os';
import { settle } from '@deepbuild/leases';

const MACHINES: Record<string, () => boolean> = {
  mac: () => process.platform === 'darwin', macos: () => process.platform === 'darwin',
  spark: () => process.platform === 'linux' && process.arch === 'arm64', linux: () => process.platform === 'linux',
};
const PLANNED = /^[ \t]*(?:[-*][ \t]+)?\**Planned paths\**:\**[ \t]*(.*)$/im;
const GLOB = /^(?:`([^`{}]+)`|([^\s`{}]+?))\.?$/;

export function dependsOn(body: string): number[] {
  const m = /^#+\s*depends on\s*$([\s\S]*?)(?=^#+\s|(?![\s\S]))/im.exec(body);
  return m ? [...m[1]!.matchAll(/^\s*[-*]\s*#(\d+)\b/gm)].map((x) => Number(x[1])) : [];
}

export function unserved(body: string): string | undefined {
  const line = /^\s*\**Runs on:?\**:?\s*(.+)$/im.exec(body)?.[1];
  if (!line) return undefined;
  const names = line.split(/,|;|\bor\b|\band\b|\bboth\b/i).map((s) => s.trim().replace(/^the\s+/i, '').replace(/[`*.]/g, '')).filter(Boolean);
  const host = hostname().toLowerCase();
  const serves = (m: string): boolean => MACHINES[m.toLowerCase()]?.() ?? (m.toLowerCase() === host || m.toLowerCase() === host.split('.')[0]);
  return names.some(serves) ? undefined : names.join(', ');
}

export function plannedIn(body: string): string[] | undefined {
  const line = PLANNED.exec(body)?.[1];
  if (line === undefined) return [];
  try {
    return line.split(',').map((entry) => {
      const [, quoted, bare] = GLOB.exec(entry.trim()) ?? [];
      return settle((quoted ?? bare ?? '').replace(/\/$/, '/**'));
    });
  } catch {
    return undefined;
  }
}

const plans = new WeakMap<{ body: string }, string[] | undefined>();
export function plannedOf(issue: { body: string }): string[] | undefined {
  if (!plans.has(issue)) plans.set(issue, plannedIn(issue.body));
  return plans.get(issue);
}
