export const ENGINE = {
  version: '4.5-stable',
  url: 'https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_macos.universal.zip',
  path: 'godot/4.5-stable/Godot_v4.5-stable_macos.universal.zip',
  sha256: 'abb7cabe99fead0bd63ce03bd8c611734b2941f9b90051e8e3b5c6691527954d',
  program: 'Godot.app/Contents/MacOS/Godot',
  cacheFolder: '.godot',
  binaryExtensions: ['anim', 'atlastex', 'curvetex', 'dpitex', 'fontdata', 'lmbake', 'material', 'mesh', 'meshlib', 'meshtex', 'mp3str', 'multimesh', 'occ', 'oggvorbisstr', 'phymat', 'repl', 'res', 'sample', 'scn', 'shape', 'stylebox', 'tex', 'theme', 'translation'],
  selfContained: '_sc_',
  editorData: 'editor_data',
  docsCache: {
    path: 'editor_data/cache/editor_doc_cache-4.5.res',
    base64: 'UlNSQwAAAAAAAAAABAAAAAUAAAAGAAAACQAAAFJlc291cmNlAAAAAAAAAAAAAwAAAP//////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFAAAAGAAAAHJlc291cmNlX2xvY2FsX3RvX3NjZW5lAA4AAAByZXNvdXJjZV9uYW1lAAcAAABzY3JpcHQAFgAAAG1ldGFkYXRhL3ZlcnNpb25faGFzaAARAAAAbWV0YWRhdGEvY2xhc3NlcwAAAAAAAQAAABcAAABsb2NhbDovL1Jlc291cmNlXzdlZHBlAPwAAAAAAAAACQAAAFJlc291cmNlAAMAAAACAAAAAQAAAAMAAAAFAAAANQAAADEwNDA2MzgyMjQvMjIxMzk1MDQ5OC8zODI1MjE2NDM3LzQyMzE4OTY0MTAyNTI0NTg2NDYABAAAAB4AAAAAAAAAUlNSQw==',
  },
  ownErrors: ['ERROR: Condition "ret != noErr" is true. Returning: "" at: get_system_ca_certificates (platform/macos/os_macos.mm:991)'],
} as const;
