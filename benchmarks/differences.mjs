import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COMPARE } from '../packages/hub/dist/difference-checks.js';

const workloads = {
  'differences-1000'() {
    const dir = mkdtempSync(join(tmpdir(), 'differences-'));
    try {
      mkdirSync(join(dir, '.deepbuild/goal'), { recursive: true });
      writeFileSync(join(dir, 'upper.mjs'), "import { readFileSync } from 'node:fs';\nconsole.log(readFileSync(0, 'utf8').toUpperCase());\n");
      const requests = Array.from({ length: 1000 }, (_, i) => `request ${i}`);
      const answers = requests.map((request, i) => (i % 100 ? request.toUpperCase() : request));
      writeFileSync(join(dir, '.deepbuild/goal/compare.mjs'), COMPARE);
      writeFileSync(join(dir, '.deepbuild/goal/compare.json'), JSON.stringify({ argv: [process.execPath, 'upper.mjs'], requests, answers }));
      const run = spawnSync(process.execPath, ['.deepbuild/goal/compare.mjs'], { cwd: dir, encoding: 'utf8' });
      const expected = JSON.stringify({ compared: 1000, differ: answers.flatMap((_, i) => (i % 100 ? [] : [i])) });
      if (run.stdout.trim() !== expected) throw Error(`expected ${expected}, got ${run.stdout.trim()}${run.stderr}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
};

const task = process.argv[2];
if (!workloads[task]) throw Error(`Unknown task ${task}; one of: ${Object.keys(workloads).join(', ')}`);
workloads[task]();
