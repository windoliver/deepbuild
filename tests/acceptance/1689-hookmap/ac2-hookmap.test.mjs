import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, aboutSession, brief, FAKES, paseoTurn, recordUntil, session, startHub } from './helpers.mjs';

const asks = (record, token) => record.filter((e) => e.kind === 'user.ask' && String(e.data?.text ?? '').includes(token));
const handle = (id) => `session:${id.replace(/[^0-9A-Za-z]/g, '')}`;
const questions = (record, id) => record.filter((e) => e.kind === 'permission.request' && e.subject === handle(id) && e.data?.kind === 'question');
const lacking = (record, id, provider) => aboutSession(record, id).filter((e) => e.kind === 'session.reading' && String(e.data?.reading ?? '').includes(provider) && String(e.data?.reading ?? '').includes('watch-only'));

async function slashAndPrompt(hub, agent, id, shape, n) {
  const s = session(hub, agent, id, shape);
  const ack = (await s.start()).ack;
  await s.prompt(`/compact keep the plan c0de${n}a`);
  await s.prompt(`lint the package c0de${n}b`);
  return ack;
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts reads a Codex slash command at UserPromptSubmit as no prompt, as Codex does, while one with Claude Code's facts and parts records it as a prompt`, async (t) => {
  const hub = await startHub(t);
  const codexAck = await slashAndPrompt(hub, 'codex', 'aaaaaaaa-1689-4d00-8000-000000000001', 'codex', 1);
  const fakeAck = await slashAndPrompt(hub, FAKES.codexCopy.name, 'bbbbbbbb-1689-4d00-8000-000000000002', 'codex', 2);
  const claudeAck = await slashAndPrompt(hub, FAKES.claudeCopy.name, 'cccccccc-1689-4d00-8000-000000000003', 'claude', 3);
  const record = await recordUntil(hub, (r) => [1, 2, 3].every((n) => asks(r, `c0de${n}b`).length) && asks(r, 'c0de3a').length);
  t.diagnostic(`asks: ${brief(record.filter((e) => e.kind === 'user.ask'))}`);
  assert.equal(codexAck?.error, undefined, `the hub refused Codex's SessionStart: ${JSON.stringify(codexAck)}`);
  assert.equal(fakeAck?.error, undefined, `the hub refused the SessionStart of the fake adapter ${FAKES.codexCopy.name}: ${JSON.stringify(fakeAck)}`);
  assert.equal(claudeAck?.error, undefined, `the hub refused the SessionStart of the fake adapter ${FAKES.claudeCopy.name}: ${JSON.stringify(claudeAck)}`);
  assert.equal(asks(record, 'c0de1b').length, 1, `Codex's plain prompt was not recorded as one user.ask: ${brief(asks(record, 'c0de1b'))}`);
  assert.deepEqual(asks(record, 'c0de1a'), [], `Codex's /compact was recorded as a prompt: ${brief(asks(record, 'c0de1a'))}`);
  assert.equal(asks(record, 'c0de2b').length, 1, `the fake adapter ${FAKES.codexCopy.name}'s plain prompt was not recorded as one user.ask: ${brief(asks(record, 'c0de2b'))}`);
  assert.deepEqual(asks(record, 'c0de2a'), [], `the fake adapter ${FAKES.codexCopy.name}, with Codex's facts and parts, had its /compact recorded as a prompt, unlike Codex: ${brief(asks(record, 'c0de2a'))}`);
  assert.equal(asks(record, 'c0de3a').length, 1, `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts, did not have /compact recorded as a prompt: ${brief(asks(record, 'c0de3a'))}`);
});

test(`${AC2} AC2: a fake adapter with Codex's facts and parts gets a question tool's PreToolUse recorded as a permission request of kind question, as Codex does, while one with Claude Code's facts and parts does not`, async (t) => {
  const hub = await startHub(t);
  const ids = { codex: 'dddddddd-1689-4d00-8000-000000000004', fake: 'eeeeeeee-1689-4d00-8000-000000000005', claude: 'ffffffff-1689-4d00-8000-000000000006' };
  const run = async (agent, id, shape, tool, input) => {
    const s = session(hub, agent, id, shape);
    await s.start();
    await s.prompt('ask me which branch');
    return (await s.tool(tool, input)).ack;
  };
  const codexAck = await run('codex', ids.codex, 'codex', 'request_user_input', { questions: [{ id: 'q1', header: 'Branch', question: 'Which branch?', options: [{ label: 'main', description: 'main' }] }] });
  const fakeAck = await run(FAKES.codexCopy.name, ids.fake, 'codex', 'request_user_input', { questions: [{ id: 'q1', header: 'Branch', question: 'Which branch?', options: [{ label: 'main', description: 'main' }] }] });
  const claudeAck = await run(FAKES.claudeCopy.name, ids.claude, 'claude', 'AskUserQuestion', { questions: [{ question: 'Which branch?', header: 'Branch', options: [{ label: 'main', description: 'main' }], multiSelect: false }] });
  const record = await recordUntil(hub, (r) => questions(r, ids.codex).length && questions(r, ids.fake).length && r.some((e) => e.kind === 'tool.before' && JSON.stringify(e).includes('AskUserQuestion')));
  t.diagnostic(`requests: ${brief(record.filter((e) => e.kind === 'permission.request' || e.kind === 'tool.before'))}`);
  assert.equal(codexAck?.error, undefined, `the hub refused Codex's PreToolUse: ${JSON.stringify(codexAck)}`);
  assert.equal(fakeAck?.error, undefined, `the hub refused the PreToolUse of the fake adapter ${FAKES.codexCopy.name}: ${JSON.stringify(fakeAck)}`);
  assert.equal(claudeAck?.error, undefined, `the hub refused the PreToolUse of the fake adapter ${FAKES.claudeCopy.name}: ${JSON.stringify(claudeAck)}`);
  assert.deepEqual(questions(record, ids.codex).map((e) => e.data.tool), ['request_user_input'], `Codex's request_user_input call was not recorded as one question request: ${brief(aboutSession(record, ids.codex))}`);
  assert.deepEqual(questions(record, ids.fake).map((e) => e.data.tool), ['request_user_input'], `the fake adapter ${FAKES.codexCopy.name}, with Codex's facts and parts, did not get its request_user_input call recorded as one question request, unlike Codex: ${brief(aboutSession(record, ids.fake))}`);
  assert.deepEqual(questions(record, ids.claude), [], `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts, got a question request from PreToolUse, where Claude Code's question comes by PermissionRequest: ${brief(questions(record, ids.claude))}`);
});

test(`${AC2} AC2: a fake adapter with paseo's facts and parts is told its provider's facts are missing and is watch-only for a provider paseo's facts don't list, as paseo is, and not for one they list`, async (t) => {
  const hub = await startHub(t);
  const ids = { paseo: 'abababab-1689-4d00-8000-000000000007', fake: 'cdcdcdcd-1689-4d00-8000-000000000008', listed: 'efefefef-1689-4d00-8000-000000000009' };
  const paseoAck = (await paseoTurn(hub, 'paseo', ids.paseo, 'zephyrine')).ack;
  const fakeAck = (await paseoTurn(hub, FAKES.paseoCopy.name, ids.fake, 'zephyrine')).ack;
  const listedAck = (await paseoTurn(hub, FAKES.paseoCopy.name, ids.listed, 'claude')).ack;
  const record = await recordUntil(hub, (r) => lacking(r, ids.paseo, 'zephyrine').length && lacking(r, ids.fake, 'zephyrine').length);
  t.diagnostic(`readings: ${brief(record.filter((e) => e.kind === 'session.reading'))}`);
  assert.equal(paseoAck?.error, undefined, `the hub refused paseo's agent.turn.before: ${JSON.stringify(paseoAck)}`);
  assert.equal(fakeAck?.error, undefined, `the hub refused the agent.turn.before of the fake adapter ${FAKES.paseoCopy.name}: ${JSON.stringify(fakeAck)}`);
  assert.equal(listedAck?.error, undefined, `the hub refused the agent.turn.before of the fake adapter ${FAKES.paseoCopy.name} for a listed provider: ${JSON.stringify(listedAck)}`);
  assert.equal(lacking(record, ids.paseo, 'zephyrine').length, 1, `paseo's session on the unlisted provider zephyrine was not told once that it is watch-only: ${brief(aboutSession(record, ids.paseo))}`);
  assert.equal(lacking(record, ids.fake, 'zephyrine').length, 1, `the fake adapter ${FAKES.paseoCopy.name}, with paseo's facts and parts, was not told once that its session on the unlisted provider zephyrine is watch-only, unlike paseo: ${brief(aboutSession(record, ids.fake))}`);
  assert.deepEqual(aboutSession(record, ids.listed).filter((e) => e.kind === 'session.reading' && String(e.data?.reading ?? '').includes('watch-only')), [], `the fake adapter ${FAKES.paseoCopy.name}'s session on the listed provider claude was read as watch-only: ${brief(aboutSession(record, ids.listed))}`);
});
