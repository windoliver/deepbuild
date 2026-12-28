import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = 'benchmarks/budgets.json';
const TASKS = 'benchmarks/tasks';
const NAME = /^\d{4}-[a-z0-9][a-z0-9-]*\.json$/;

export const taskFileOf = (index, id) => `${TASKS}/${String(index).padStart(4, '0')}-${id}.json`;

export function compose(text, tasks, from = FILE) {
  if (!tasks.length) return text;
  if (Object.hasOwn(JSON.parse(text), 'tasks')) throw Error(`${from} holds tasks of its own beside ${TASKS}/`);
  const head = text.replace(/\n}\n?$/, '');
  if (head === text) throw Error(`${from} doesn't end in its closing brace`);
  const body = tasks.map(({ path, text: task }) => {
    const value = JSON.parse(task);
    if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.id !== 'string' || !path.endsWith(`-${value.id}.json`)) throw Error(`${path} isn't one task named after its id`);
    return task.trimEnd().split('\n').map((line) => (line ? `    ${line}` : line)).join('\n');
  });
  return `${head},\n  "tasks": [\n${body.join(',\n')}\n  ]\n}\n`;
}

export function budgetsText(file) {
  const path = file instanceof URL ? fileURLToPath(file) : String(file);
  const folder = join(dirname(path), 'tasks');
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => NAME.test(name)).sort() : [];
  return compose(readFileSync(path, 'utf8'), names.map((name) => ({ path: `${TASKS}/${name}`, text: readFileSync(join(folder, name), 'utf8') })), path);
}

export function budgetsTextAt(cwd, rev) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const text = git('show', `${rev}:${FILE}`);
  const names = git('ls-tree', '-r', '--name-only', rev, '--', `${TASKS}/`).split('\n').filter((path) => NAME.test(path.slice(TASKS.length + 1))).sort();
  return compose(text, names.map((path) => ({ path, text: git('show', `${rev}:${path}`) })), `${FILE} at ${rev}`);
}

export function budgetsShownAt(cwd, rev) {
  try {
    return { status: 0, stdout: budgetsTextAt(cwd, rev), stderr: '' };
  } catch (error) {
    return { status: error.status ?? 1, stdout: '', stderr: error.stderr?.toString() || error.message };
  }
}
