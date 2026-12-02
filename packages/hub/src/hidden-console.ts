import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';

export function lacksConsole(): boolean {
  if (process.platform !== 'win32') return false;
  try {
    closeSync(openSync('//./CONOUT$', 'r+'));
    return false;
  } catch {
    return true;
  }
}

export function rerunWithHiddenConsole(): Promise<number> {
  return new Promise((done) => {
    const inner = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', windowsHide: true });
    inner.on('error', () => done(1));
    inner.on('exit', (code) => done(code ?? 1));
  });
}
