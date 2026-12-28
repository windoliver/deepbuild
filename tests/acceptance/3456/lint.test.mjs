import test from 'node:test';
import { PLANTED, assertFailsNaming, assertPasses, guard, guardCommand, put, repo } from './helpers.mjs';

for (const [kind, { path, text }] of Object.entries(PLANTED))
  test(`#3456.0be35b6e the lint lane fails a planted ${kind} file whose one comment is a doc comment giving a field's unit, naming the file, and passes it with the comment gone`, (t) => {
    guardCommand();
    const cwd = repo(t);
    put(cwd, path, text(false));
    assertPasses(guard(cwd), `(${path}, new since the merge base, with no comment)`);
    put(cwd, path, text(true));
    assertFailsNaming(guard(cwd), path, `(${path}, new since the merge base, whose one comment is a doc comment on the field mb giving its unit, MB; the ruling: such a comment goes)`);
    put(cwd, path, text(false));
    assertPasses(guard(cwd), `(${path} with the doc comment taken out again)`);
  });
