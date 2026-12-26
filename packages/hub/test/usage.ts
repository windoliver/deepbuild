import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { deep } from './hub.js';

export async function refusesWithUsage(command: string, usage: string, lines: readonly (readonly string[])[]): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), `deep-${command}-`));
  try {
    for (const args of lines) {
      const ran = await deep(home, home, [command, ...args]);
      expect(ran.code, `deep ${command} ${args.join(' ')}: ${ran.stderr}`).toBe(2);
      expect(ran.stderr).toContain(usage);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
