import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const goGiven = async (path) => {
  const made = spawnSync('/usr/bin/mkfifo', [path], { encoding: 'utf8' });
  if (made.status === 0) await readFile(path);
  else if (!existsSync(path)) throw Error(`no way to wait for the test's go at ${path}: ${made.stderr}`);
};

export async function claims({ issue, file, line, dir, writeFile, bash, stop, step }) {
  await goGiven(join(dir, `go-${issue}`));
  step('go');
  await writeFile(file, `${line}\n`);
  await bash(`git add ${file} && git -c user.name=agent -c user.email=agent@example.invalid -c commit.gpgsign=false commit -q -m 'Do the work'`);
  await stop('Done: the change is committed on this branch.');
}
