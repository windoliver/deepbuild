import { projectFile, smallProject, type Files } from '../5965/projects.ts';

export const STRAY = 'tools/stray.gd';
export const STRAY_LINE = 7;

const STRAY_SCRIPT = [
  'extends Node',
  '',
  '',
  'func weigh(count: int) -> int:',
  '\tvar total := 0',
  '\tfor crate in count:',
  '\t\ttotal += crate *',
  '\treturn total',
  '',
];

export const projectWithAStrayScriptThatDoesNotParse = (): Files => ({ ...smallProject(), [STRAY]: STRAY_SCRIPT.join('\n') });

const PLUGIN = 'addons/counter/plugin.cfg';

export const projectWithAnAutoloadAGlobalClassAndAPlugin = (): Files => ({
  ...smallProject(),
  [PLUGIN]: ['[plugin]', '', 'name="Counter"', 'description="Counts crates"', 'author="Crate"', 'version="1.0"', 'script="plugin.gd"', ''].join('\n'),
  'addons/counter/plugin.gd': [
    '@tool',
    'extends EditorPlugin',
    '',
    '',
    'func _enter_tree() -> void:',
    '\tadd_tool_menu_item("Count crates", _count)',
    '',
    '',
    'func _exit_tree() -> void:',
    '\tremove_tool_menu_item("Count crates")',
    '',
    '',
    'func _count() -> void:',
    '\tprint("crates")',
    '',
  ].join('\n'),
  'crate_kind.gd': ['class_name CrateKind', 'extends RefCounted', '', 'const WEIGHT := 3', ''].join('\n'),
  'score.gd': ['extends Node', '', 'var total := 0', '', '', 'func add(weight: int) -> int:', '\ttotal += weight', '\treturn total', ''].join('\n'),
  'tally.gd': ['extends Node', '', '', 'func tally() -> int:', '\treturn Score.add(CrateKind.WEIGHT)', ''].join('\n'),
  'project.godot': projectFile('', '[autoload]', '', 'Score="*res://score.gd"', '', '[editor_plugins]', '', `enabled=PackedStringArray("res://${PLUGIN}")`),
});
