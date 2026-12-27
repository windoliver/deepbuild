import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CLI = fileURLToPath(new URL('../packages/cli/dist/main.js', import.meta.url));
export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
export const envWithout = (...prefixes) => Object.fromEntries(Object.entries(process.env).filter(([name]) => !['DEEP_', 'CLAUDE', ...prefixes].some((prefix) => name.startsWith(prefix))));
export const startHub = (env, node = []) => spawn(process.execPath, [...node, CLI, 'hub', 'run'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
export const ready = (hub) => new Promise((resolve, reject) => { hub.stdout.once('data', resolve); hub.once('exit', () => reject(Error('the hub did not start'))); });
export async function stop(child) {
  child.kill('SIGTERM');
  await new Promise((resolve) => (child.exitCode !== null ? resolve() : child.once('exit', resolve)));
}
