import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { failedCriteria } from '../337/validate.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const RECORD = join(ROOT, 'docs', 'spikes', '337', 'record.json');
const RETIRED_RUNTIMES = ['gpui-shell'];

function extensionPanelProblems(record) {
  const decision = record?.decision ?? {};
  const problems = [];
  if (failedCriteria(record).length) {
    if (decision.extensionPanels !== 'wait') problems.push('on the fallback, extension panels wait for a toolkit that passes (decision.extensionPanels: wait)');
    return problems;
  }
  if (decision.extensionPanels === 'wait') problems.push('every criterion passed, so extension panels run, not wait (decision.extensionPanels: wait)');
  else if (typeof decision.extensionPanels !== 'string' || !decision.extensionPanels.trim()) problems.push('decision.extensionPanels names no runtime the extension panels run in');
  else if (RETIRED_RUNTIMES.includes(decision.extensionPanels)) problems.push(`decision.extensionPanels names ${decision.extensionPanels}, a runtime that left the repo`);
  return problems;
}

const record = () => JSON.parse(readFileSync(RECORD, 'utf8'));

test('#337.9e506bd8 with every criterion passed, the decision names the runtime extension panels run in, and it is one the repo still holds', () => {
  assert.deepEqual(extensionPanelProblems(record()), []);
});

test('#337.9e506bd8 planted: a decision whose extension panels wait though every criterion passed, or that names no runtime, is refused; on the fallback, panels that run are refused', () => {
  const passed = record();
  assert.deepEqual(failedCriteria(passed), []);
  const waiting = structuredClone(passed);
  waiting.decision.extensionPanels = 'wait';
  assert.deepEqual(extensionPanelProblems(waiting), ['every criterion passed, so extension panels run, not wait (decision.extensionPanels: wait)']);
  const unnamed = structuredClone(passed);
  delete unnamed.decision.extensionPanels;
  assert.deepEqual(extensionPanelProblems(unnamed), ['decision.extensionPanels names no runtime the extension panels run in']);
  const fallback = structuredClone(passed);
  fallback.stocks.result = 'fail';
  fallback.decision.extensionPanels = 'deep-panel-runtime';
  assert.deepEqual(extensionPanelProblems(fallback), ['on the fallback, extension panels wait for a toolkit that passes (decision.extensionPanels: wait)']);
});
