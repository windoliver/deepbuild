import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { maskOf } from '../src/shell.js';

const checkout = mkdtempSync(join(tmpdir(), 'script-lines-'));
afterAll(() => rmSync(checkout, { recursive: true, force: true }));
const scriptMask = (text: string): string | null => {
  writeFileSync(join(checkout, 'check.sh'), text);
  return maskOf('sh check.sh', checkout);
};

describe('a script read as the shell reads its lines', () => {
  it('a backslash the shell does not join on keeps the next line a command of its own', () => {
    for (const text of ['npm test \\\n\ntrue\n', 'npm test \\\n# all of them\ntrue\n', 'npm test \\ \ntrue\n', 'npm test \\\r\ntrue\r\n']) {
      expect(scriptMask(text), JSON.stringify(text)).toBe('; true in check.sh');
    }
  });

  it('a line that closes a quote stays a line, even when it starts with #', () => {
    expect(scriptMask("npm test -t 'x \\\n#'\ntrue\n")).toBe('; true in check.sh');
    expect(scriptMask('npm test -t "x \\\n  #"\ntrue\n')).toBe('; true in check.sh');
    expect(scriptMask("echo hi # don't\nnpm test -t 'a \\\nb'\ntrue 'z'\n")).not.toBeNull();
  });

  it('one command carried over two lines is one command', () => {
    expect(scriptMask('#!/bin/sh\nnpm test \\\n  --reporter=json\n')).toBeNull();
    expect(scriptMask('npm test \\\n  --reporter=json\necho done\n')).toBe('; echo in check.sh');
  });
});
