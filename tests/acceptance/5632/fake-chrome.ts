import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = `import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
const dir = process.argv.find((a) => a.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
const url = process.argv[process.argv.length - 1];
mkdirSync(join(dir, 'Default', 'Cache'), { recursive: true });
writeFileSync(join(dir, 'Default', 'Cache', 'data_0'), 'chrome cache');
if (process.env.FAKE_CHROME_LOCK === '1') {
  mkdirSync(join(dir, 'Locked'));
  writeFileSync(join(dir, 'Locked', 'LOCK'), 'held');
  chmodSync(join(dir, 'Locked'), 0o500);
}
writeFileSync(process.env.FAKE_CHROME_INFO, JSON.stringify({ pid: process.pid, profile: dir }));
createServer().listen(0, '127.0.0.1');
const requests = await (await fetch(url + 'requests.json')).json();
await fetch(url + 'results', { method: 'POST', body: JSON.stringify({ userAgent: 'fake-chrome/5632', replies: requests.map((r) => ({ echo: r })) }) });
`;

export interface Fake { bin: string; info: string; dir: string }

export function makeFakeChrome(): Fake {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5632-fake-'));
  writeFileSync(join(dir, 'fake-chrome.mjs'), SCRIPT);
  const bin = join(dir, 'chrome');
  writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${join(dir, 'fake-chrome.mjs')}" "$@"\n`);
  chmodSync(bin, 0o755);
  return { bin, info: join(dir, 'info.json'), dir };
}
