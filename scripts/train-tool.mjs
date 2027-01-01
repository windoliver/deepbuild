import { fileURLToPath } from 'node:url';
import { checkBuilt } from './built-record.mjs';

export const TRAIN_RECORD = 'crates/deep-train/built.json';
export const TRAIN_WASM = 'packages/jobs/train/tool/logic_bg.wasm';

if (import.meta.main) {
  const at = process.argv.indexOf('--root');
  const root = at >= 0 ? process.argv[at + 1] : fileURLToPath(new URL('../', import.meta.url));
  checkBuilt({ root, label: 'train-tool', what: "the train job's tool", record: TRAIN_RECORD, module: TRAIN_WASM, rebuild: 'node scripts/train-wasm.mjs' });
}
