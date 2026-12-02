import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNITS = ['packages', 'crates', 'extensions', 'apps', 'spikes'];

const central = (name) => `scripts/${name}.json`;

function home(name, path) {
  const parts = path.split('/');
  return UNITS.includes(parts[0]) && parts.length > 2 ? `${parts[0]}/${parts[1]}/${name}.json` : central(name);
}

const isList = (name, path) => path === central(name) || (home(name, path) === path && path.endsWith(`/${name}.json`));

export function filesIn(root, name) {
  const parts = UNITS.flatMap((top) => (existsSync(join(root, top)) ? readdirSync(join(root, top)).map((unit) => `${top}/${unit}/${name}.json`) : []));
  return [central(name), ...parts.sort()].filter((path) => existsSync(join(root, path)));
}

export function filesAt(git, rev, name) {
  return git('ls-tree', '-r', '--name-only', rev, '--', central(name), ...UNITS).split('\n').filter((path) => isList(name, path))
    .sort((a, b) => (a === central(name) ? -1 : b === central(name) ? 1 : a < b ? -1 : 1));
}

export function ceilingsOf(files, read, parse) {
  const all = {};
  const holder = new Map();
  for (const path of files) {
    for (const [key, value] of Object.entries(parse(read(path), path))) {
      if (holder.has(key)) throw Error(`${key} is listed in both ${holder.get(key)} and ${path}`);
      all[key] = value;
      holder.set(key, path);
    }
  }
  return { all, holder };
}

export function placeCeilings(root, name, next, holder) {
  const files = Object.fromEntries([central(name), ...holder.values()].map((path) => [path, {}]));
  for (const [path, value] of Object.entries(next)) (files[holder.get(path) ?? home(name, path)] ??= {})[path] = value;
  for (const [path, value] of Object.entries(files)) {
    if (path !== central(name) && !Object.keys(value).length) rmSync(join(root, path), { force: true });
    else writeFileSync(join(root, path), `${JSON.stringify(value, null, 2)}\n`);
  }
  return new Map(Object.entries(files).flatMap(([path, value]) => Object.keys(value).map((key) => [key, path])));
}

export const readText = (root) => (path) => readFileSync(join(root, path), 'utf8');

export const listIn = (root, name) => ceilingsOf(filesIn(root, name), readText(root), (text) => JSON.parse(text)).all;
