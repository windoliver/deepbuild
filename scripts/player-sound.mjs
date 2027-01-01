import { fileURLToPath } from 'node:url';
import { checkBuilt } from './built-record.mjs';

export const SOUND_RECORD = 'crates/deep-player-sound/built.json';
export const SOUND_WASM = 'crates/deep-player/web/sound.wasm';

if (import.meta.main) {
  const at = process.argv.indexOf('--root');
  const root = at >= 0 ? process.argv[at + 1] : fileURLToPath(new URL('../', import.meta.url));
  checkBuilt({ root, label: 'player-sound', what: "the web player's sound module", record: SOUND_RECORD, module: SOUND_WASM, rebuild: 'node scripts/player-sound-wasm.mjs' });
}
