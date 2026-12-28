import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { metaOf } from '@deepbuild/record/meta';

const file = (dir: string) => join(dir, 'resume.json');

function stoppedAt(ledger: string): { generation: number; next: number } | undefined {
  if (!existsSync(ledger)) return undefined;
  const { generation, next, stopped } = metaOf(ledger);
  return stopped ? { generation, next } : undefined;
}

export function keptResumeId(dir: string, ledger: string): string | undefined {
  try {
    const kept = JSON.parse(readFileSync(file(dir), 'utf8')) as { resume?: unknown; generation?: unknown; next?: unknown };
    const now = stoppedAt(ledger);
    return now && typeof kept.resume === 'string' && kept.generation === now.generation && kept.next === now.next ? kept.resume : undefined;
  } catch {
    return undefined;
  }
}

export function keepResumeId(dir: string, ledger: string, resume: string): void {
  const now = stoppedAt(ledger);
  if (now) writeFileSync(file(dir), JSON.stringify({ resume, ...now }));
}
