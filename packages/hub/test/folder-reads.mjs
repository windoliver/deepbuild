import { appendFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';

const fs = createRequire(import.meta.url)('node:fs');
const log = process.env.DEEP_TEST_FOLDER_LOG;
for (const [module, names] of [[fs, ['readdir', 'readdirSync', 'opendir', 'opendirSync']], [fs.promises, ['readdir', 'opendir']]]) {
  for (const name of names) {
    const original = module[name];
    module[name] = function (...args) {
      appendFileSync(log, `${JSON.stringify(String(args[0]))}\n`);
      return original.apply(this, args);
    };
  }
}
syncBuiltinESMExports();
