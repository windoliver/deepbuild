import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { ID, cleanEnv, linksSection, sectionOrFail } from './helpers.mjs';

const REPO = 'windoliver/deepbuild';
const ISSUES = [1447, 1448, 1449, 1450];

function liveBodies(t) {
  const bodies = new Map();
  for (const number of ISSUES) {
    const gh = spawnSync('gh', ['issue', 'view', String(number), '--repo', REPO, '--json', 'body'], { env: cleanEnv(), encoding: 'utf8', timeout: 120_000 });
    if (gh.status !== 0) {
      t.skip(`INCONCLUSIVE: gh couldn't read #${number}, so its body can't be judged: ${`${gh.error?.message ?? ''}${gh.stderr ?? ''}`.trim()}`);
      return null;
    }
    bodies.set(number, JSON.parse(gh.stdout).body ?? '');
  }
  return bodies;
}

const notLinking = (bodies, section) => ISSUES.filter((number) => !linksSection(bodies.get(number), section)).map((number) => `#${number}`);

test(`${ID.linked} #1447, #1448, #1449 and #1450 each link into the new section, in their live bodies`, { timeout: 600_000 }, (t) => {
  const section = sectionOrFail(assert);
  const bodies = liveBodies(t);
  if (!bodies) return;
  const missing = notLinking(bodies, section);
  assert.deepEqual(missing, [], `these live issue bodies hold no link to ${section.doc.split('/').at(-1)}#${section.anchors.join(' or #')}`);
});

test(`${ID.linked} a planted body of #1449 with its links into the new section taken out fails the check, naming #1449`, { timeout: 600_000 }, (t) => {
  const section = sectionOrFail(assert);
  const bodies = liveBodies(t);
  if (!bodies) return;
  const file = section.doc.split('/').at(-1);
  const stripped = section.anchors.reduce((body, anchor) => body.replaceAll(`${file}#${anchor}`, `${file}#a-heading-planted-by-1445`), bodies.get(1449));
  const missing = notLinking(new Map([...bodies, [1449, stripped]]), section);
  assert.ok(missing.includes('#1449'), `the check passes a body of #1449 with no link into ${file}#${section.anchors[0]}: ${missing.join(', ') || 'nothing named'}`);
});
