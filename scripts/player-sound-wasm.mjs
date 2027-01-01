import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SOUND_RECORD, SOUND_WASM } from './player-sound.mjs';
import { TARGET, linkedInto, place, root, runInCheckout, target, useCompilerForC } from './wasm-build.mjs';

useCompilerForC();
runInCheckout('cargo', ['rustc', '--locked', '--profile', 'dist', '-p', 'deep-player-sound', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols']);
place(join(target, TARGET, 'dist', 'deep_player_sound.wasm'), SOUND_WASM);
writeFileSync(join(root, SOUND_RECORD), `${JSON.stringify({ module: SOUND_WASM, ...linkedInto('deep-player-sound', SOUND_WASM) }, null, 1)}\n`);
