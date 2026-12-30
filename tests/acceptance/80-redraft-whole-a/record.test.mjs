import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RECORD = join(dirname(fileURLToPath(import.meta.url)), '../../../spikes/80');
const CRITERIA = [
  '#80.373518b6', '#80.6231c088', '#80.9492ec1f', '#80.8c6cf36a', '#80.1af2fb72', '#80.16824563',
  '#80.9b528e55', '#80.b11edf91', '#80.119fc62b', '#80.15c33f50', '#80.661b1ddf',
];

const readDecision = () => JSON.parse(readFileSync(join(RECORD, 'decision.json'), 'utf8'));
const readLog = (path) => readFileSync(join(RECORD, path), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));

const findingCitations = ({ surface, session, log, transcript, invocation, from, call, callEnd }) => [
  { surface, session, log },
  ...[invocation, from, call, callEnd].filter(Boolean).map((cited) => ({ surface, session, log, invocation: cited })),
  ...(transcript ? [{ surface, session, log: transcript }] : []),
];
const heldStopCitations = ({ budgets }) => Object.entries(budgets?.heldStopExtraMs ?? {})
  .flatMap(([surface, stops]) => stops.map(({ log, invocation }) => ({ surface, log, invocation })));
const citationsOf = (entry) => [...entry.findings.flatMap(findingCitations), ...heldStopCitations(entry)];

const logHolds = ({ surface, session, log, invocation }) => readLog(log).some((line) => line.surface === surface
  && (session === undefined || line.session === session)
  && (invocation === undefined || line.invocation === invocation));

test('#80.373518b6 #80.6231c088 #80.9492ec1f #80.8c6cf36a #80.1af2fb72 #80.16824563 #80.9b528e55 #80.b11edf91 #80.119fc62b #80.15c33f50 #80.661b1ddf the spike\'s record answers each criterion of the issue and no other, and each one passes on evidence from a surface whose tested version it names', () => {
  const { criteria, surfaces } = readDecision();
  assert.deepEqual(Object.keys(criteria).sort(), [...CRITERIA].sort());
  for (const id of CRITERIA) {
    const citations = citationsOf(criteria[id]);
    assert.equal(criteria[id].status, 'PASS', `${id} is proven`);
    assert.notEqual(citations.length, 0, `${id} passes on evidence`);
    for (const { surface } of citations) {
      assert.match(surfaces[surface]?.agentVersion ?? '', /\d/, `${id} names the agent version tested on ${surface}`);
      if (surface.endsWith('-desktop')) assert.match(surfaces[surface].appVersion ?? '', /\d/, `${id} names the app version tested on ${surface}`);
    }
  }
});

test('#80.373518b6 #80.6231c088 #80.9492ec1f #80.8c6cf36a #80.1af2fb72 #80.16824563 #80.9b528e55 #80.b11edf91 #80.119fc62b #80.15c33f50 #80.661b1ddf every session and hook call the record cites is in the committed log it names, on the surface it names, with hook logs from both desktop apps', () => {
  const { criteria } = readDecision();
  const cited = Object.entries(criteria).flatMap(([id, entry]) => citationsOf(entry).map((citation) => ({ id, ...citation })));
  assert.deepEqual(cited.filter((citation) => !logHolds(citation)), []);
  for (const app of ['claude-desktop', 'codex-desktop']) {
    assert.ok(cited.some(({ surface, invocation }) => surface === app && invocation), `the record cites a hook call in ${app}`);
  }
});
