import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function diag(site: string, session: string | undefined, details: Record<string, unknown> = {}): void {
  try {
    const line = JSON.stringify({ time: Date.now(), pid: process.pid, session: session ?? null, site, details });
    appendFileSync(join(dirname(tmpdir()), `deep-diag-${process.pid}.jsonl`), `${line}\n`);
  } catch {
    return;
  }
}
