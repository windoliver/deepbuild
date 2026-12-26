import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

export function writeLauncher(file: string, pids: string, preload?: string): void {
  const loads = preload === undefined ? '' : `, env: { ...process.env, NODE_OPTIONS: '--import=${preload}' }`;
  writeFileSync(file, `#!${process.execPath}
const { spawn } = require('node:child_process'); const fs = require('node:fs');
const text = fs.readFileSync(process.argv[2], 'utf8');
const plist = /<key>ProgramArguments<\\/key>\\s*<array>([\\s\\S]*?)<\\/array>/.exec(text);
const argv = plist
  ? [...plist[1].matchAll(/<string>([\\s\\S]*?)<\\/string>/g)].map((m) => m[1].replace(/&amp;/g, '&'))
  : [.../^ExecStart=(.*)$/m.exec(text)[1].matchAll(/"((?:[^"\\\\]|\\\\.)*)"/g)].map((m) => m[1].replace(/\\\\(.)/g, '$1'));
const child = spawn(argv[0], argv.slice(1), { detached: true, stdio: 'ignore'${loads} });
fs.appendFileSync(${JSON.stringify(pids)}, child.pid + '\\n'); child.unref();
`);
  chmodSync(file, 0o755);
}

export const launched = (pids: string): number[] => (existsSync(pids) ? readFileSync(pids, 'utf8').split('\n').filter(Boolean).map(Number) : []);
