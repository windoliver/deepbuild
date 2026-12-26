import { join } from 'node:path';
import { TARGET, place, runInCheckout, target, useCompilerForC } from './wasm-build.mjs';

useCompilerForC();
runInCheckout('cargo', ['rustc', '--locked', '--profile', 'dist', '-p', 'deep-player-sound', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols']);
place(join(target, TARGET, 'dist', 'deep_player_sound.wasm'), 'crates/deep-player/web/sound.wasm');
