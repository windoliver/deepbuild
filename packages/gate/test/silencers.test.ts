import { describe, expect, it } from 'vitest';
import { addedSilencers, bared, directivesIn, silences } from '../src/silencers.js';

const added = (file: string, lines: string[]) => addedSilencers([`diff --git a/${file} b/${file}`, '--- /dev/null', `+++ b/${file}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join('\n'), () => `${lines.join('\n')}\n`);

describe('the silencing directives, read as comment tokens', () => {
  const LISTED: [string, string, string, string][] = [
    ['a.ts', '// @ts-expect-error', '@ts-expect-error', 'npx tsc --noEmit'],
    ['a.ts', '// @ts-nocheck', '@ts-nocheck', 'tsc -p .'],
    ['a.js', '/* eslint-disable no-alert -- legacy */', 'eslint-disable no-alert', 'pnpm exec eslint .'],
    ['a.js', 'alert(1); // eslint-disable-line', 'eslint-disable-line', 'eslint src'],
    ['a.ts', '// biome-ignore lint/suspicious/noExplicitAny: later', 'biome-ignore lint/suspicious/noExplicitAny: later', 'biome check'],
    ['a.py', 'x: int = "a"  # type: ignore[assignment]', '# type: ignore[assignment]', 'python -m mypy app'],
    ['a.py', 'import os  # noqa: F401', '# noqa: F401', 'flake8 app'],
    ['a.py', 'import os  # pylint: disable=unused-import', '# pylint: disable=unused-import', 'pylint app'],
    ['a.rs', '#![allow(dead_code)]', '#![allow(dead_code)]', 'cargo clippy -- -D warnings'],
    ['a.go', 'x := f() //nolint:errcheck', '//nolint:errcheck', 'golangci-lint run'],
    ['a.rb', 'x = 1 # rubocop:disable Lint/UselessAssignment', 'rubocop:disable Lint/UselessAssignment', 'bundle exec rubocop'],
    ['a.js', '/* istanbul ignore next */', 'istanbul ignore next', 'nyc mocha'],
    ['a.js', '/* c8 ignore start */', 'c8 ignore start', 'c8 node test.js'],
    ['a.py', 'def f():  # pragma: no cover', '# pragma: no cover', 'coverage run -m unittest'],
  ];
  it.each(LISTED)('%s: %s is one added directive, taken out without moving a line', (file, line, directive, runner) => {
    const text = `${line}\n`;
    const found = added(file, [line]);
    expect(found.map((d) => ({ line: d.line, directive: d.directive, base: d.base }))).toEqual([{ line: 1, directive, base: null }]);
    expect(silences(runner, found[0]!)).toBe(true);
    expect(silences('node scripts/other.mjs', found[0]!)).toBe(false);
    const out = bared(text, found);
    expect(out).not.toContain(directive);
    expect(out.split('\n').length).toBe(text.split('\n').length);
  });

  it('the same text inside a string, a docstring or another language is no directive', () => {
    expect(directivesIn('a.py', 'hint = "# noqa"\n"""\n# type: ignore\n"""\n')).toEqual([]);
    expect(directivesIn('a.rs', 'const HINT: &str = "#[allow(unused)]"; // #[allow(unused)]\n')).toEqual([]);
    expect(directivesIn('a.go', 'var hint = `//nolint`\n')).toEqual([]);
    expect(directivesIn('notes.md', '// @ts-ignore\n')).toEqual([]);
  });

  it('a directive that only moved with its line is not added; a changed one is judged with its base form back', () => {
    const diff = (was: string, now: string) => ['diff --git a/a.py b/a.py', '--- a/a.py', '+++ b/a.py', '@@ -1 +1 @@', `-${was}`, `+${now}`].join('\n');
    expect(addedSilencers(diff('x = 1  # noqa: E501', 'x = 2  # noqa: E501'), () => 'x = 2  # noqa: E501\n')).toEqual([]);
    const widened = addedSilencers(diff('x = 1  # noqa: E501', 'x = 1  # noqa'), () => 'x = 1  # noqa\n');
    expect(widened.map((d) => d.base)).toEqual(['# noqa: E501']);
    expect(bared('x = 1  # noqa\n', widened)).toBe('x = 1  # noqa: E501\n');
  });
});
