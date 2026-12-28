import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';

export const TREE = fileURLToPath(new URL('../../../', import.meta.url));
const SUITES_THE_WORLD_IMPORTS = ['1332', '29', '1331', '1325', '46'];
const LEFT_OUT = new Set(['node_modules', 'target', 'tests', 'known-failures', '.git']);
const HELPERS_THE_WORLD_NEEDS = ['deep-hook', 'deep-evidence'];
export const LISTER = 'deep-js-list';

const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); }, 180_000);

const clone = (from: string, to: string): void => { execFileSync('cp', ['-cR', from, to], { stdio: ['ignore', 'ignore', 'pipe'] }); };

function linkModules(root: string): void {
  const modules = join(TREE, 'node_modules');
  mkdirSync(join(root, 'node_modules/@deepbuild'), { recursive: true });
  for (const entry of readdirSync(modules)) {
    if (entry === '@deepbuild' || entry === '.vite' || entry === '.vitest-cache') continue;
    symlinkSync(join(modules, entry), join(root, 'node_modules', entry));
  }
  for (const name of readdirSync(join(modules, '@deepbuild'))) {
    const target = readlinkSync(join(modules, '@deepbuild', name));
    if (!target.startsWith('../../packages/')) continue;
    symlinkSync(target, join(root, 'node_modules/@deepbuild', name));
  }
}

export function codeRootWithoutLister(): string {
  for (const helper of HELPERS_THE_WORLD_NEEDS) {
    if (!existsSync(join(TREE, 'target/debug', helper))) throw Error(`BLOCKED: ${helper} (cargo build --locked -p ${helper}) is not built at ${join(TREE, 'target/debug', helper)}`);
  }
  const root = realpathSync(mkdtempSync('/tmp/dh6061-'));
  made.push(root);
  for (const entry of readdirSync(TREE)) if (!LEFT_OUT.has(entry)) clone(join(TREE, entry), join(root, entry));
  mkdirSync(join(root, 'tests/acceptance'), { recursive: true });
  for (const suite of SUITES_THE_WORLD_IMPORTS) clone(join(TREE, 'tests/acceptance', suite), join(root, 'tests/acceptance', suite));
  linkModules(root);
  mkdirSync(join(root, 'target/debug'), { recursive: true });
  for (const helper of HELPERS_THE_WORLD_NEEDS) execFileSync('cp', ['-c', join(TREE, 'target/debug', helper), join(root, 'target/debug', helper)]);
  const lister = ['release', 'debug'].map((p) => join(root, 'target', p, LISTER)).find((p) => existsSync(p))
    ?? (existsSync(join(root, 'packages/checks-command/dist', LISTER)) ? join(root, 'packages/checks-command/dist', LISTER) : undefined)
    ?? (existsSync(join(root, 'node_modules/@deepbuild', `deep-hook-${process.platform}-${process.arch}`)) ? `@deepbuild/deep-hook-${process.platform}-${process.arch}` : undefined);
  if (lister) throw Error(`BLOCKED: the world's code root still holds ${LISTER} at ${lister}`);
  if (!existsSync(join(root, 'packages/cli/dist/main.js'))) throw Error('BLOCKED: the deep CLI (npm run build --workspaces) is not built under the code root');
  return root;
}

export const helpersUnder = (root: string): string => pathToFileURL(join(root, 'tests/acceptance/1332/helpers.ts')).href;
