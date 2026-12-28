import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll } from 'vitest';

for (const key of Object.keys(process.env)) if (/^(DEEP_|CLAUDE|CODEX|ANTHROPIC_)/.test(key) || key === 'AI_AGENT') delete process.env[key];

export type Line = { [key: string]: any };
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh4477-${tag}-`));
  made.push(dir);
  return dir;
}
export const HOME = tempDir('home');
process.env.HOME = HOME;
process.env.XDG_CACHE_HOME = join(HOME, '.cache');
mkdirSync(process.env.XDG_CACHE_HOME, { recursive: true });

const closers: (() => Promise<unknown>)[] = [];
export const atEnd = (close: () => Promise<unknown>): void => void closers.push(close);
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}, 120_000);
