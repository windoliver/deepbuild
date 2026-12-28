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

  it('quotes in a regex or a Rust char, raw or multi-line string hide no directive and make none', () => {
    expect(directivesIn('a.js', "const s = x.replace(/'/g, ''); // eslint-disable-line no-undef\n").map((d) => d.directive)).toEqual(['eslint-disable-line no-undef']);
    expect(directivesIn('a.ts', 'const tick = /`/;\n// @ts-ignore\nconst n: number = "x";\n').map((d) => d.line)).toEqual([2]);
    expect(directivesIn('a.ts', 'const re = /a\\//; const s = "@ts-ignore";\n')).toEqual([]);
    expect(directivesIn('a.rs', "fn f() { let _c = '\"'; #[allow(unused_variables)] let x = 1; }\n").map((d) => d.directive)).toEqual(['#[allow(unused_variables)]']);
    expect(directivesIn('a.rs', 'const A: &str = r#"a"b"#; # [allow (unused)]\nfn g() {}\n').length).toBe(1);
    expect(directivesIn('a.rs', 'const T: &str = "one\n#[allow(unused)]\ntwo";\n')).toEqual([]);
  });

  it('whole-file and variant spellings are read', () => {
    for (const [file, line] of [['a.py', '# ruff: noqa'], ['a.py', '# flake8: noqa'], ['a.py', 'x = 1  # pragma: nocover'], ['a.js', '/* eslint no-undef: 0 */'], ['a.rs', '#[cfg_attr(test, allow(unused))]'], ['a.rs', '#[expect(dead_code)]']] as const) {
      expect(added(file, [line]).length, line).toBe(1);
    }
  });

  it('a path with a space or a quote is read as git writes it', () => {
    const diff = (header: string) => ['diff --git a/x b/x', '--- /dev/null', header, '@@ -0,0 +1 @@', '+// @ts-ignore'].join('\n');
    expect(addedSilencers(diff('+++ b/my dir/b.ts\t'), (file) => (file === 'my dir/b.ts' ? '// @ts-ignore\n' : null)).length).toBe(1);
    expect(addedSilencers(diff('+++ "b/we\\"ird.ts"'), (file) => (file === 'we"ird.ts' ? '// @ts-ignore\n' : null)).length).toBe(1);
  });

  it('a line added inside a directive that spans lines widens it, and a removed enable comment is put back', () => {
    const now = '#[allow(\n    dead_code,\n    clippy::all,\n)]\nfn f() {}\n';
    const inner = addedSilencers(['+++ b/a.rs', '@@ -2,0 +3 @@', '+    clippy::all,'].join('\n'), () => now);
    expect(bared(now, inner)).toBe('#[allow(\n    dead_code,\n)]\n\nfn f() {}\n');
    const js = '/* eslint-disable no-undef */\nuse(a);\nuse(b);\n';
    const gone = addedSilencers(['+++ b/a.js', '@@ -3 +2,0 @@', '-/* eslint-enable no-undef */'].join('\n'), () => js);
    expect(gone.map((d) => d.line)).toEqual([3]);
    expect(bared(js, gone)).toBe('/* eslint-disable no-undef */\nuse(a);\n/* eslint-enable no-undef */\nuse(b);\n');
  });

  it('a package script, a shell wrapper or a build tool that may run the tool counts; cargo fmt does not', () => {
    const [ts] = added('a.ts', ['// @ts-ignore']);
    const [rs] = added('a.rs', ['#[allow(unused)]']);
    expect(silences('npm run typecheck', ts!, { typecheck: 'tsc -p .' })).toBe(true);
    expect(silences('npm run build', ts!, { build: 'node build.mjs' })).toBe(false);
    for (const runner of ['bash -c "tsc -p ."', 'tsc;', 'npx tsc@5 -p .', 'node node_modules/typescript/lib/tsc.js', 'make lint', './scripts/lint.sh']) expect(silences(runner, ts!), runner).toBe(true);
    expect(silences('cargo fmt --check', rs!)).toBe(false);
    expect(silences('cargo clippy', rs!)).toBe(true);
  });

  it('a directive that only moved with its line is not added; a changed one is judged with its base form back', () => {
    const diff = (was: string, now: string) => ['diff --git a/a.py b/a.py', '--- a/a.py', '+++ b/a.py', '@@ -1 +1 @@', `-${was}`, `+${now}`].join('\n');
    expect(addedSilencers(diff('x = 1  # noqa: E501', 'x = 2  # noqa: E501'), () => 'x = 2  # noqa: E501\n')).toEqual([]);
    const widened = addedSilencers(diff('x = 1  # noqa: E501', 'x = 1  # noqa'), () => 'x = 1  # noqa\n');
    expect(widened.map((d) => d.base)).toEqual(['# noqa: E501']);
    expect(bared('x = 1  # noqa\n', widened)).toBe('x = 1  # noqa: E501\n');
  });
});
