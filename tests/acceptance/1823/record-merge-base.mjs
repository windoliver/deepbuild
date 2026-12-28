import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROGRAM, REPO, binary, constraintRows, git, sha256 } from './helpers.mjs';
import { KIND, REGISTRY, entriesOf } from './judges.mjs';

const COMMAND = 'DEEP_BIN_DIR=<the merge base\'s debug build> node tests/acceptance/1823/record-merge-base.mjs <file to write>';
const stop = (status, text) => {
  console.error(text);
  process.exit(status);
};

const [target] = process.argv.slice(2);
if (!target) stop(2, `usage: ${COMMAND}, in a checkout of the merge base`);
const changed = git('-C', REPO, 'status', '--porcelain', '--untracked-files=no', '--', ...PROGRAM);
if (changed.status !== 0 || changed.out !== '') stop(1, `BLOCKED: this checkout's program differs from its commit, so its listing is no commit's: ${changed.out.split('\n').slice(0, 5).join('; ')}`);
const bin = binary('deep-show');
const rows = constraintRows(bin);
if (rows.length !== 1 || !entriesOf(rows[0]).has(KIND)) stop(1, `BLOCKED: this build's registries reply lists ${rows.length} registries named ${REGISTRY}, or its listing holds no ${KIND}`);
const listing = rows[0].toString('utf8');
if (!Buffer.from(listing, 'utf8').equals(rows[0])) stop(1, `BLOCKED: ${REGISTRY}'s listing isn't UTF-8 text, so a JSON string can't hold its bytes`);
const recording = {
  commit: git('-C', REPO, 'rev-parse', 'HEAD').out,
  binary: { name: 'deep-show', sha256: sha256(readFileSync(bin)) },
  command: COMMAND,
  sha256: sha256(rows[0]),
  listing,
};
writeFileSync(resolve(target), `${JSON.stringify(recording, null, 1)}\n`);
console.log(`${target}: ${REGISTRY}'s listing, ${rows[0].length} bytes and ${entriesOf(rows[0]).size} entries, at ${recording.commit.slice(0, 9)}`);
