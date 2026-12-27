import assert from 'node:assert/strict';
import test from 'node:test';
import { lessonRun } from './lesson-run.mjs';

test('a rejected lesson login ends the session even when Claude never reports a turn duration', t => {
  const { result } = lessonRun(t, `  emit('SessionStart', {});
  process.stdin.on('data', data => {
    if (String(data).includes('/exit')) process.exit(0);
    emit('StopFailure', { error: 'authentication_failed', last_assistant_message: 'API Error: 401 OAuth access token is invalid.' });
  });
`);
  assert.equal(result.verdict, 'FAIL');
  assert.equal(result.stop, 'done');
  assert.match(result.reason, /StopFailure/);
  assert.match(result.reason, /authentication/i);
});
