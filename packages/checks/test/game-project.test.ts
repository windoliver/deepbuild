import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { duplicateUids } from '../game-project/uids.ts';

const SAVED_BY_THE_ENGINE = {
  plain: 'UlNSQwAAAAAAAAAABAAAAAUAAAAGAAAACQAAAFJlc291cmNlAAAAAAAAAAAAAwAAAEVVWAkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAGAAAAHJlc291cmNlX2xvY2FsX3RvX3NjZW5lAA4AAAByZXNvdXJjZV9uYW1lAAcAAABzY3JpcHQAAAAAAAEAAAAXAAAAbG9jYWw6Ly9SZXNvdXJjZV9hbjJsdQDNAAAAAAAAAAkAAABSZXNvdXJjZQABAAAAAgAAAAEAAABSU1JD',
  packed: 'UlNDQwIAAAAAEAAA5wAAAIAAAAAotS/9IOe9AwBCxhQesKk5LBqGYdXQmvRb7odLuWkKIAHBmxfkGyutkZ0CG8mRAFckociJIrUsiiNCoIdb74XMYZ5D9rD1VIOohlmtUe6JymLCWA9ky0XaY+mGEz644A0AXzPFGQxHA+8YGluP6GAAzlp/+KJw6lZWGBgUeAMDbVJTQ0M=',
  bigEndian: 'UlNSQwEAAAAAAAAAAAAABAAAAAUAAAAGAAAACVJlc291cmNlAAAAAAAAAAAAAAAAAwAAAAAAAdIyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAGHJlc291cmNlX2xvY2FsX3RvX3NjZW5lAAAAAA5yZXNvdXJjZV9uYW1lAAAAAAdzY3JpcHQAAAAAAAAAAAEAAAAXbG9jYWw6Ly9SZXNvdXJjZV95OGhoZgAAAAAAAAAAzQAAAAlSZXNvdXJjZQAAAAABAAAAAgAAAAFSU1JD',
};
const bytes = (form: keyof typeof SAVED_BY_THE_ENGINE): Buffer => Buffer.from(SAVED_BY_THE_ENGINE[form], 'base64');
const resource = (uid: string): string => `[gd_resource type="Resource" format=3 uid="${uid}"]\n\n[resource]\n`;
const imported = (uid: string): string => `[remap]\n\nimporter="texture"\nuid="${uid}"\n\n[deps]\n\nsource_file="res://a.png"\n`;

const folders: string[] = [];
afterAll(() => { for (const folder of folders) rmSync(folder, { recursive: true, force: true }); });

function projectOf(files: Record<string, string | Buffer>): string {
  const folder = mkdtempSync(join(tmpdir(), 'deepbuild-uids-'));
  folders.push(folder);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
}

it('lists the pairs the pinned engine 4.5-stable warns of, whichever form declares the UID', async () => {
  const project = projectOf({
    'a/plain.res': bytes('plain'), 'b/plain.res': bytes('plain'),
    'a/packed.res': bytes('packed'), 'b/packed.res': bytes('packed'),
    'a/big.res': bytes('bigEndian'), 'b/big.res': bytes('bigEndian'),
    'a/image.png': '', 'a/image.png.import': imported('uid://bimage'), 'b/image.png': '', 'b/image.png.import': imported('uid://bimage'),
    'a/script.gd': '', 'a/script.gd.uid': 'uid://bside\n', 'b/script.gd': '', 'b/script.gd.uid': 'uid://bside\r\n',
    'a/text.tres': resource('uid://btext'), 'b/text.tscn': '; a note\n[gd_scene format=3\n uid = "uid://aabtext"]\n',
    'a/nine.tres': resource('uid://b9'), 'b/nine.tres': resource('uid://ca'),
  });
  expect(await duplicateUids(project)).toEqual([
    { uid: 'uid://dbig', owners: ['a/big.res', 'b/big.res'] },
    { uid: 'uid://bimage', owners: ['a/image.png', 'b/image.png'] },
    { uid: 'uid://b9', owners: ['a/nine.tres', 'b/nine.tres'] },
    { uid: 'uid://dpacked', owners: ['a/packed.res', 'b/packed.res'] },
    { uid: 'uid://dplain', owners: ['a/plain.res', 'b/plain.res'] },
    { uid: 'uid://bside', owners: ['a/script.gd', 'b/script.gd'] },
    { uid: 'uid://btext', owners: ['a/text.tres', 'b/text.tscn'] },
  ]);
});

it('lists no file the pinned engine 4.5-stable never reads a UID from', async () => {
  const project = projectOf({
    'owner.tres': resource('uid://btext'), 'owner.res': bytes('plain'),
    'reference.tscn': '[gd_scene format=3 uid="uid://bscene"]\n\n[ext_resource type="Resource" uid="uid://btext" path="res://owner.tres" id="1"]\n',
    'mention.tres': '[gd_resource type="Resource" script_class="uid=uid://btext" format=3]\n\n[resource]\nmetadata/uid="uid://btext"\n',
    'owner.res.bak': bytes('plain'), 'notes.tex': 'RS',
    'gone.gd.uid': 'uid://btext\n', 'gone.png.import': imported('uid://btext'),
    'ignored/.gdignore': '', 'ignored/copy.tres': resource('uid://btext'),
    'nested/project.godot': '', 'nested/copy.tres': resource('uid://btext'),
    '.hidden/copy.tres': resource('uid://btext'),
    'invalid/a.tres': resource('uid://<invalid>'), 'invalid/b.tres': resource('uid://<invalid>'),
  });
  expect(await duplicateUids(project)).toEqual([]);
});
