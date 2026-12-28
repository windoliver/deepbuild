import { constants, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const BUILT = join(CHECKOUT, 'target', 'debug');
const KEPT_HELPERS = ['deep-hook', 'deep-evidence'];
const LAID_APART = new Set(['packages', 'node_modules', 'target', '.git']);

for (const helper of KEPT_HELPERS) if (!existsSync(join(BUILT, helper))) throw Error(`BLOCKED: ${helper} (cargo build --locked -p ${helper}) is not built at ${join(BUILT, helper)}`);

export const CODE = realpathSync(mkdtempSync('/tmp/dh6061-code-'));
export const CODE_CLI = join(CODE, 'packages', 'cli', 'dist', 'main.js');
afterAll(() => rmSync(CODE, { recursive: true, force: true }), 180_000);

for (const entry of readdirSync(CHECKOUT)) if (!LAID_APART.has(entry)) symlinkSync(join(CHECKOUT, entry), join(CODE, entry));
cpSync(join(CHECKOUT, 'packages'), join(CODE, 'packages'), { recursive: true, mode: constants.COPYFILE_FICLONE });
mkdirSync(join(CODE, 'node_modules', '@deepbuild'), { recursive: true });
for (const entry of readdirSync(join(CHECKOUT, 'node_modules'))) if (entry !== '@deepbuild') symlinkSync(join(CHECKOUT, 'node_modules', entry), join(CODE, 'node_modules', entry));
for (const entry of readdirSync(join(CHECKOUT, 'node_modules', '@deepbuild'))) symlinkSync(readlinkSync(join(CHECKOUT, 'node_modules', '@deepbuild', entry)), join(CODE, 'node_modules', '@deepbuild', entry));
mkdirSync(join(CODE, 'target', 'debug'), { recursive: true });
for (const helper of KEPT_HELPERS) copyFileSync(join(BUILT, helper), join(CODE, 'target', 'debug', helper), constants.COPYFILE_FICLONE);
