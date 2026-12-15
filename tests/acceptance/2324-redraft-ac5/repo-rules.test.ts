import { expect, test } from 'vitest';
import { MANIFESTS_PINNING_THE_ENGINE, engineVersionsInLock, repoRulesEngineRows, runRepoRules } from './helpers.ts';

test('#2324.d9f104bf scripts/repo-rules.mjs passes its deps check with the three wasmtime rows moved to the locked engine version', () => {
  const run = runRepoRules();
  const deps = run.lines.filter((line) => /^\w+ deps: /.test(line));
  expect(deps.filter((line) => !/^(?:PASS|NOTE) deps: /.test(line)), 'repo-rules.mjs deps findings').toEqual([]);
  expect(deps.some((line) => line.startsWith('PASS deps: ')), `repo-rules.mjs prints PASS deps:\n${run.lines.join('\n')}`).toBe(true);
  expect(run.lines.filter((line) => /^(?:FAIL|INVALID|BLOCKED) /.test(line) && line.includes('wasmtime')), 'repo-rules.mjs lines naming wasmtime').toEqual([]);

  const [version] = engineVersionsInLock();
  const rows = repoRulesEngineRows();
  expect(Object.keys(rows).sort(), 'scripts/repo-rules.json rows for wasmtime').toEqual([...MANIFESTS_PINNING_THE_ENGINE].sort());
  for (const manifest of MANIFESTS_PINNING_THE_ENGINE) expect(rows[manifest], `${manifest} wasmtime row`).toBe(`=${version}`);
}, 600_000);
