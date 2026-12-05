import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, claudeSession, FAKES, held, heldFor, HOUR_MS, paseoSession, said, startHub } from './helpers.mjs';

const FAKE = FAKES.paseoCopy.name;
const CALL = { tool_name: 'Bash', tool_input: { command: 'npm run lint', description: 'Lint the package' } };

test(`${AC2} AC2: a fake adapter with paseo's facts and parts has its permission prompt held for the person's answer as long as paseo's is, while Claude Code's is held only for a saved decision`, async (t) => {
  const hub = await startHub(t);
  const claude = claudeSession(hub, 'dddddddd-1689-4d00-8000-000000000004');
  await claude('SessionStart', { source: 'startup' });
  const prompt = await claude('PermissionRequest', { ...CALL, permission_mode: 'default', permission_suggestions: [] }, { untilAck: true });
  t.diagnostic(`claude-code: ${said(prompt)}`);
  assert.ok(held(prompt), `Claude Code's permission prompt was not held: ${said(prompt)}`);
  assert.ok(heldFor(prompt) < HOUR_MS, `Claude Code's permission prompt was held an hour or more, as only paseo's is: ${said(prompt)}`);
  const paseo = await paseoSession(hub, 'paseo', 'eeeeeeee-1689-4d00-8000-000000000005')('agent.permission.before', { request_id: 'req-p3', permission_kind: 'tool', ...CALL }, { untilAck: true });
  t.diagnostic(`paseo: ${said(paseo)}`);
  assert.ok(held(paseo), `paseo's permission prompt was not held: ${said(paseo)}`);
  assert.ok(heldFor(paseo) > 12 * HOUR_MS, `paseo's permission prompt was not held for the person's answer (more than 12 hours): ${said(paseo)}`);
  const fake = await paseoSession(hub, FAKE, 'ffffffff-1689-4d00-8000-000000000006')('agent.permission.before', { request_id: 'req-q3', permission_kind: 'tool', ...CALL }, { untilAck: true });
  t.diagnostic(`${FAKE}: ${said(fake)}`);
  assert.ok(held(fake), `the fake adapter ${FAKE}, with paseo's facts and parts (answerPermission among its caps), had its permission prompt refused or not held: ${said(fake)}`);
  assert.ok(heldFor(fake) > 12 * HOUR_MS, `the fake adapter ${FAKE}, with paseo's facts (their providers among them) and parts, had its permission prompt held ${heldFor(fake)} ms, not for the person's answer as paseo's is: ${said(fake)}`);
});
