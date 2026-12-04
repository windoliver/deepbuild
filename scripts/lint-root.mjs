import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const underHome = (path) => {
  const home = homedir();
  return home && (path === home || path.startsWith(home + sep)) ? `~${path.slice(home.length)}` : path;
};

export function lintRoot(label, script, usage = '[--root <checkout>]') {
  const blocked = (why, holding) => {
    console.log(`BLOCKED ${label}: ${why}\n  Fix: node scripts/${script}.mjs ${usage}, at a checkout holding ${holding}`);
    process.exit(2);
  };
  const at = process.argv.indexOf('--root');
  if (at !== -1 && (!process.argv[at + 1] || process.argv[at + 1].startsWith('--'))) blocked('--root takes a folder', 'what it reads');
  const root = at === -1 ? fileURLToPath(new URL('../', import.meta.url)) : process.argv[at + 1];
  const holdsNo = (what) => blocked(`${underHome(root)} holds no ${what}`, what);
  const needs = (...paths) => {
    for (const path of paths) if (!existsSync(join(root, path))) holdsNo(path);
  };
  const some = (found, what) => (found.length ? found : holdsNo(what));
  return { root, needs, some };
}
