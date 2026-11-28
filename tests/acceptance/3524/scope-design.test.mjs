import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { REPO } from './drive.mjs';
import { DESIGN_FILES, designProblems, settle } from './judge.mjs';

test('#3524 scope: the design says who bounds an indirect count: the core bounds an indirect draw\'s instance count by its rows and an indirect dispatch\'s workgroups by its declared max', () => {
  settle('#3524 scope', designProblems(DESIGN_FILES.map((file) => readFileSync(join(REPO, file), 'utf8'))));
});
