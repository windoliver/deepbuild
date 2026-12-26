export interface Pin {
  url: string;
  path: string;
  sha256: string;
  unpack: (zip: string, into: string) => string[];
  program: string;
  selfContained: string;
  ownErrors: readonly string[];
  docsCache: string;
}

const MACOS: Pin = {
  url: 'https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_macos.universal.zip',
  path: 'godot/4.5-stable/Godot_v4.5-stable_macos.universal.zip',
  sha256: 'abb7cabe99fead0bd63ce03bd8c611734b2941f9b90051e8e3b5c6691527954d',
  unpack: (zip, into) => ['/usr/bin/ditto', '-xk', zip, into],
  program: 'Godot.app/Contents/MacOS/Godot',
  selfContained: '_sc_',
  ownErrors: ['ERROR: Condition "ret != noErr" is true. Returning: "" at: get_system_ca_certificates (platform/macos/os_macos.mm:991)'],
  docsCache: 'UlNSQwAAAAAAAAAABAAAAAUAAAAGAAAACQAAAFJlc291cmNlAAAAAAAAAAAAAwAAAP//////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFAAAAGAAAAHJlc291cmNlX2xvY2FsX3RvX3NjZW5lAA4AAAByZXNvdXJjZV9uYW1lAAcAAABzY3JpcHQAFgAAAG1ldGFkYXRhL3ZlcnNpb25faGFzaAARAAAAbWV0YWRhdGEvY2xhc3NlcwAAAAAAAQAAABcAAABsb2NhbDovL1Jlc291cmNlXzdlZHBlAPwAAAAAAAAACQAAAFJlc291cmNlAAMAAAACAAAAAQAAAAMAAAAFAAAANQAAADEwNDA2MzgyMjQvMjIxMzk1MDQ5OC8zODI1MjE2NDM3LzQyMzE4OTY0MTAyNTI0NTg2NDYABAAAAB4AAAAAAAAAUlNSQw==',
};

const LINUX_X86_64: Pin = {
  url: 'https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_linux.x86_64.zip',
  path: 'godot/4.5-stable/Godot_v4.5-stable_linux.x86_64.zip',
  sha256: 'c7316e1fd782ad276a4d985a7673b5976eaaa8d90561a2bea5289210dc53e9ba',
  unpack: (zip, into) => ['/usr/bin/unzip', '-q', zip, '-d', into],
  program: 'Godot_v4.5-stable_linux.x86_64',
  selfContained: '_sc_',
  ownErrors: [],
  docsCache: 'UlNSQwAAAAAAAAAABAAAAAUAAAAGAAAACQAAAFJlc291cmNlAAAAAAAAAAAAAwAAAP//////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFAAAAGAAAAHJlc291cmNlX2xvY2FsX3RvX3NjZW5lAA4AAAByZXNvdXJjZV9uYW1lAAcAAABzY3JpcHQAFgAAAG1ldGFkYXRhL3ZlcnNpb25faGFzaAARAAAAbWV0YWRhdGEvY2xhc3NlcwAAAAAAAQAAABcAAABsb2NhbDovL1Jlc291cmNlXzdlZHBlAPwAAAAAAAAACQAAAFJlc291cmNlAAMAAAACAAAAAQAAAAMAAAAFAAAANQAAADEwNDA2MzgyMjQvMjIxMzk1MDQ5OC8zODI1MjE2NDM3LzU4MDg2MjE2NTAyMDM3MzYxNjkABAAAAB4AAAAAAAAAUlNSQw==',
};

export const PINS: Readonly<Record<string, Pin>> = { 'darwin arm64': MACOS, 'darwin x64': MACOS, 'linux x64': LINUX_X86_64 };

export const ENGINE = {
  version: '4.5-stable',
  cacheFolder: '.godot',
  binaryExtensions: ['anim', 'atlastex', 'curvetex', 'dpitex', 'fontdata', 'lmbake', 'material', 'mesh', 'meshlib', 'meshtex', 'mp3str', 'multimesh', 'occ', 'oggvorbisstr', 'phymat', 'repl', 'res', 'sample', 'scn', 'shape', 'stylebox', 'tex', 'theme', 'translation'],
  editorData: 'editor_data',
  docsCache: 'editor_data/cache/editor_doc_cache-4.5.res',
  loadEveryScript: [
    'extends SceneTree',
    '',
    '',
    'func _initialize() -> void:',
    '\tfor path in _scripts("res://"):',
    '\t\tload(path)',
    '\tquit()',
    '',
    '',
    'func _scripts(dir: String) -> PackedStringArray:',
    '\tvar found := PackedStringArray()',
    '\tfor file in DirAccess.get_files_at(dir):',
    '\t\tif file.get_extension() == "gd":',
    '\t\t\tfound.append(dir.path_join(file))',
    '\tfor sub in DirAccess.get_directories_at(dir):',
    '\t\tvar inside := dir.path_join(sub)',
    '\t\tif not FileAccess.file_exists(inside.path_join(".gdignore")) and not FileAccess.file_exists(inside.path_join("project.godot")):',
    '\t\t\tfound.append_array(_scripts(inside))',
    '\treturn found',
    '',
  ].join('\n'),
} as const;
