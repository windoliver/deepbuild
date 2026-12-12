import { mkdirSync, mkdtempSync, readFile, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { FileWatch } from '../src/file-watch.js';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4905-')));
afterAll(() => rmSync(root, { recursive: true, force: true }));

it('reports a file made under folders that did not exist when it was watched, as managed settings are made', async () => {
  let reported!: () => void;
  const changed = new Promise<string>((done) => { reported = () => done('reported'); });
  const watch = new FileWatch(() => reported());
  let timer: NodeJS.Timeout | undefined;
  try {
    const file = join(root, 'ClaudeCode', 'policies', 'managed-settings.json');
    expect(watch.set([file])).toBe(true);
    mkdirSync(join(root, 'ClaudeCode', 'policies'), { recursive: true });
    writeFileSync(file, '{ "disableAllHooks": true }\n');
    // deadline: the folder poll reads once a second, so ten of them bound a loaded machine
    const late = new Promise<string>((done) => { timer = setTimeout(() => done('not reported in 10 s'), 10_000); });
    expect(await Promise.race([changed, late])).toBe('reported');
  } finally {
    clearTimeout(timer);
    watch.close();
  }
}, 15_000);

it('reports a write made before the OS holds a watch begun in an I/O callback, as a hub subscribe begins one', async () => {
  const file = join(root, 'servers.json');
  writeFileSync(file, '{}');
  let reported!: () => void;
  const changed = new Promise<string>((done) => { reported = () => done('reported'); });
  const watch = new FileWatch(() => reported());
  let timer: NodeJS.Timeout | undefined;
  try {
    readFile(file, () => {
      watch.set([file]);
      setImmediate(() => writeFileSync(file, '{ "probe": {} }'));
    });
    // deadline: a watched file's write is reported at once, so ten seconds bound a loaded machine
    const late = new Promise<string>((done) => { timer = setTimeout(() => done('not reported in 10 s'), 10_000); });
    expect(await Promise.race([changed, late])).toBe('reported');
  } finally {
    clearTimeout(timer);
    watch.close();
  }
}, 15_000);
