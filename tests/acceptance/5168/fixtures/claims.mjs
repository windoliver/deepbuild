import { existsSync } from 'node:fs';
import { join } from 'node:path';

export async function claims({ issue, file, line, dir, writeFile, bash, stop, step }) {
  while (!existsSync(join(dir, `go-${issue}`))) await new Promise((r) => setTimeout(r, 200));
  step('go');
  await writeFile(file, `${line}\n`);
  await bash(`git add ${file} && git -c user.name=agent -c user.email=agent@example.invalid -c commit.gpgsign=false commit -q -m 'Do the work'`);
  await stop('Done: the change is committed on this branch.');
}
