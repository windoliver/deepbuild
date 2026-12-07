import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, REPO, answerOf, binary, fixtureDocuments, lines, roundtripAnswers, sha256 } from './helpers.mjs';

const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, env: gitEnv, encoding: 'utf8' }).trim();
const docs = fixtureDocuments();
const answers = lines(binary('deep-canvas'), ['canonical'], docs.map((d) => ({ doc: d.doc }))).answers;
const documents = Object.fromEntries(docs.map((d, i) => [d.key, { input: sha256(JSON.stringify(d.doc)), answer: answerOf(answers[i]) }]));
const roundtrips = Object.fromEntries(Object.entries(roundtripAnswers()).map(([name, { apply, merge }]) => [name, {
  apply: { outcome: apply.outcome, hash: apply.hash },
  merge: { outcome: merge.outcome, hash: merge.hash },
}]));
writeFileSync(join(HERE, 'fixtures', 'base-canonical.json'), `${JSON.stringify({ commit, documents, roundtrips }, null, 1)}\n`);
console.log(`recorded ${docs.length} documents and ${Object.keys(roundtrips).length} round trips at ${commit}`);
