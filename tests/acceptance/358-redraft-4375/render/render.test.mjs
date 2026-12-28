import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CASES, layout, panelSource, writePanel } from '../panels.mjs';
import { checkProblems, decodePng, pixelProblems, signatureProblems } from '../judge.mjs';
import { appWithRuntime, blocked, checkArgv, readSignature, requireMacos, run, scratch, signedCopy } from '../runtime.mjs';

const RENDER = '#358.bdd2af21';
const JIT = '#358.fc68d243';
const holds = (problems) => assert.deepEqual(problems, [], `\n${problems.join('\n')}`);

async function renderCase(id, app) {
  const shape = layout();
  const dir = scratch(id);
  const out = join(dir, 'out.json'), png = join(dir, 'render.png');
  const panel = writePanel(panelSource(id, shape));
  const result = await run(checkArgv(app, panel, { area: shape.area, card: shape.card, question: shape.question, updates: 3, out, png }), { out });
  const want = { pass: CASES[id].pass, kinds: CASES[id].kinds, firstUpdate: CASES[id].firstUpdate, marker: shape.marker, area: shape.area, card: shape.card, question: shape.question, updates: 3, fill: shape.fill, escape: shape.escape };
  return { want, result, png };
}

for (const id of Object.keys(CASES)) {
  const title = CASES[id].pass
    ? 'a panel inside its area, with the question card up, passes the in-process headless render and is drawn where it belongs'
    : `a panel that draws ${id === 'over-card' ? 'over the question card' : `outside its area (${id})`} fails the in-process headless render, and nothing it drew shows there`;
  test(`${RENDER} ${title}`, async () => {
    requireMacos();
    const { want, result, png } = await renderCase(id, appWithRuntime());
    holds(checkProblems(id, want, result));
    assert.ok(existsSync(png), `${id}: the check wrote no render at --png: ${result.stderr.slice(-600)}`);
    holds(pixelProblems(id, want, decodePng(readFileSync(png))));
  });
}

test(`${JIT} the app that runs panels in process, signed with the hardened runtime, carries no JIT entitlement and still renders and refuses panels right`, async () => {
  const signed = signedCopy(appWithRuntime());
  holds(signatureProblems('the app', readSignature(signed)));
  const passing = await renderCase('in-bounds', signed);
  holds(checkProblems('signed in-bounds', passing.want, passing.result));
  const refused = await renderCase('over-card', signed);
  holds(checkProblems('signed over-card', refused.want, refused.result));
});

test(`${JIT} planted: under the same signing a program that maps a JIT page is refused, so the signed app's run mapped none`, () => {
  requireMacos();
  const dir = scratch('jit');
  const source = join(dir, 'maps-jit.c');
  writeFileSync(source, '#include <sys/mman.h>\nint main(void){void*p=mmap(0,16384,PROT_READ|PROT_WRITE|PROT_EXEC,MAP_PRIVATE|MAP_ANON|MAP_JIT,-1,0);return p==MAP_FAILED?3:0;}\n');
  const compiled = spawnSync('cc', ['-o', join(dir, 'maps-jit'), source], { encoding: 'utf8' });
  if (compiled.status !== 0) blocked(`cc failed: ${compiled.stderr}`);
  const signed = signedCopy(join(dir, 'maps-jit'));
  holds(signatureProblems('the planted program', readSignature(signed)));
  assert.equal(spawnSync(signed).status, 3, 'a hardened program with no JIT entitlement mapped a JIT page');
});
