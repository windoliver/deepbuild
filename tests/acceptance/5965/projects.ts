import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export type Files = Record<string, string | Buffer>;

export const PROJECT = 'game';
export const PRESET = 'pack';
export const TEXTURE = 'art/crate.png';
const WIDTH = 37;
const HEIGHT = 23;
export const PRINTED = 'crate 37 x 23';
export const BROKEN_LINE = 9;

function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    const sum = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.alloc(1), Buffer.alloc(width * 3, 0x8a)]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

export const projectFile = (...more: string[]): string => ['config_version=5', '', '[application]', '', 'config/name="Crate"', 'run/main_scene="res://main.tscn"', 'config/features=PackedStringArray("4.5")', ...more, ''].join('\n');

export const presetsFile = (): string => [
  '[preset.0]', '', `name="${PRESET}"`, 'platform="Linux"', 'runnable=true', 'dedicated_server=false', 'custom_features=""',
  'export_filter="all_resources"', 'include_filter=""', 'exclude_filter=""', 'export_path=""', 'script_export_mode=2', '',
  '[preset.0.options]', '', 'binary_format/embed_pck=false', '',
].join('\n');

const MAIN_SCRIPT = [
  'extends Node2D',
  '',
  'const LABEL := "crate"',
  '',
  '',
  'func _ready() -> void:',
  '\tvar texture: Texture2D = $Crate.texture',
  '\tvar width := texture.get_width()',
  '\tvar height := texture.get_height()',
  '\tprint("%s %d x %d" % [LABEL, width, height])',
  '\tget_tree().quit()',
  '',
];

export const smallProject = (): Files => ({
  '.gitignore': '.godot/\n',
  [TEXTURE]: png(WIDTH, HEIGHT),
  'export_presets.cfg': presetsFile(),
  'main.gd': MAIN_SCRIPT.join('\n'),
  'main.tscn': [
    '[gd_scene load_steps=3 format=3]', '',
    '[ext_resource type="Script" path="res://main.gd" id="1"]',
    `[ext_resource type="Texture2D" path="res://${TEXTURE}" id="2"]`, '',
    '[node name="Main" type="Node2D"]', 'script = ExtResource("1")', '',
    '[node name="Crate" type="Sprite2D" parent="."]', 'texture = ExtResource("2")', '',
  ].join('\n'),
  'project.godot': projectFile(),
});

export const projectWithABrokenScript = (): Files => ({
  ...smallProject(),
  'main.gd': MAIN_SCRIPT.with(BROKEN_LINE - 1, '\tvar height := := texture.get_height()').join('\n'),
});

export const projectWithAPlugin = (enterTree: string[]): Files => ({
  ...smallProject(),
  'addons/helper/plugin.cfg': ['[plugin]', '', 'name="Helper"', 'description="An editor plug-in"', 'author="Crate"', 'version="1.0"', 'script="plugin.gd"', ''].join('\n'),
  'addons/helper/plugin.gd': ['@tool', 'extends EditorPlugin', '', '', 'func _enter_tree() -> void:', ...enterTree.map((line) => `\t${line}`), ''].join('\n'),
  'project.godot': projectFile('', '[editor_plugins]', '', 'enabled=PackedStringArray("res://addons/helper/plugin.cfg")'),
});
export const NEVER_RETURNS = ['while true:', '\tOS.delay_msec(100)'];
export const CRASHES = ['OS.crash("planted crash")'];

export function writeFiles(folder: string, files: Files, order = Object.keys(files)): string {
  for (const path of order) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), files[path]!);
  }
  return folder;
}

export interface Hashed { path: string; sha256: string }
export const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
export function hashesOf(folder: string): Hashed[] {
  const paths = readdirSync(folder, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1));
  return paths.sort().map((path) => ({ path, sha256: sha256(readFileSync(join(folder, path))) }));
}
