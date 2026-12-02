import { appendFileSync } from 'node:fs';
import { beforeEach } from 'vitest';

beforeEach(({ task }) => {
  const names = [];
  for (let at = task; at && at !== task.file; at = at.suite) names.unshift(at.name);
  try { appendFileSync(process.env.DEEP_PROOF_VITEST_REPORT, `${JSON.stringify({ type: 'begin', file: task.file.filepath, name: names.join(' › ') })}\n`); } catch {}
});
