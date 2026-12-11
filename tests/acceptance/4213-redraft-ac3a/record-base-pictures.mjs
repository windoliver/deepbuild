import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { BASE, RECORD, REPO } from './pictures.mjs';

if (!process.env.DEEP_BIN_DIR) {
  process.stderr.write('Give DEEP_BIN_DIR: the folder of a deep-show built at the merge base.\n');
  process.exit(2);
}

rmSync(RECORD, { force: true });
const ran = spawnSync('npx', ['vitest', 'run', '--root', 'tests/acceptance/4213-redraft-ac3a', 'ac3-pictures.test.ts'], {
  cwd: REPO, stdio: 'inherit', env: { ...process.env, DEEP_4213_RECORD_BASE: '1', NO_COLOR: '1' },
});
const record = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : null;
const missing = ['806', '3222'].filter((suite) => !record?.suites?.[suite]?.own?.length);
if (ran.status !== 0 || record?.base !== BASE || missing.length) {
  process.stderr.write(`Not recorded: vitest exited ${ran.status}; no presented writer layer recorded for ${missing.map((s) => `#${s}`).join(' and ') || 'none missing'}.\n`);
  rmSync(RECORD, { force: true });
  process.exit(1);
}
for (const suite of ['806', '3222']) {
  const kept = record.suites[suite];
  process.stdout.write(`#${suite}: ${kept.answers} presented answers, ${Object.keys(kept.pictures).length} writer-layer pictures, ${kept.failed} scenario failures\n`);
}
process.stdout.write('wrote tests/acceptance/4213-redraft-ac3a/base-pictures.json\n');
