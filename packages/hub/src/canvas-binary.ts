import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const program = (bin: string): string => (process.platform === 'win32' ? `${bin}.exe` : bin);
export const newestBuild = (target: string, bin: string): string | undefined => ['release', 'debug'].map((p) => join(target, p, program(bin))).filter((p) => existsSync(p)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
export function shippedOrBuilt(bin: string): string | undefined {
  const shipped = fileURLToPath(new URL(`./${program(bin)}`, import.meta.url));
  return existsSync(shipped) ? shipped : newestBuild(fileURLToPath(new URL('../../../target', import.meta.url)), bin);
}
