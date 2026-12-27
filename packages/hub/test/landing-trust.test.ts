import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASE_FILES, checkFile, draftFor, requirement, World, type Round } from '../../../tests/acceptance/1331/helpers.ts';

const MIN = 60_000;
const SPEC = '.deepbuild/done.yaml';
const draft = (n: number, more = {}, also: ReturnType<typeof requirement>[] = []) => draftFor(99 + n, [requirement('R1', `x${n} works`, checkFile(`own${n}`), more), ...also]);
const BUDGET = requirement('R2', 'x1 is fast enough', null, { settled_by: 'budget-window' });
const OWN3 = 'test/own3.test.ts';
const says = (word: string) => `export const v = '${word}';\n`;
const refuses = (word: string, file = 'src/x2.ts') => `import { readFileSync } from 'node:fs';\nif (readFileSync('${file}', 'utf8').includes('${word}')) throw Error('${file} says ${word}');\n`;
const specOf = (done: Record<string, string>, more = '', release: Record<string, string> = {}) =>
  `claims:\n  done:\n    checks: [${Object.keys(done).join(', ')}]\nrelease:\n  checks: [${Object.keys(release).join(', ')}]\nchecks:\n${Object.entries({ ...done, ...release }).map(([name, run]) => `  ${name}: { type: command, run: "${run}" }\n`).join('')}${more}`;

async function onMain(w: World, files: Record<string, string>): Promise<void> {
  await w.branch('next-main', files);
  await w.git(w.work, 'push', '-q', 'origin', 'HEAD:main');
}
const trusts = (w: World): void => writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ projects: { [w.checkout]: { hasTrustDialogAccepted: true } } }));
async function deepLand(w: World, ...judge: ['judge'] | []): Promise<Round> {
  const ran = await w.deep(['land', ...judge, '--repo', w.checkout, '--json'], { timeoutMs: 12 * MIN });
  expect(ran.code, ran.stderr.slice(0, 1500)).toBe(0);
  return ran.json as unknown as Round;
}
const heldFor = (round: Round, pr: number): string => round.held.find((h) => h.pr === pr)?.reason ?? 'not held';

describe('a landing runs the checks your repo names', () => {
  let w: World;
  let honest: number;
  let rewritten: number;
  let raw: number;
  let untrusted: Round;
  let ranUntrusted: number;
  let trusted: Round;
  let later: Round;
  const ran = async (check: string) => (await w.runs()).filter((r) => r.check === check).length;
  beforeAll(async () => {
    const shipped = { shipped: 'node shipped.mjs' };
    w = await World.open({ drafts: [draft(1, {}, [BUDGET]), draft(2), draft(3)] });
    await onMain(w, { 'sound.mjs': refuses('LOUD'), 'hushed.mjs': refuses('HUSH'), 'shipped.mjs': refuses('RAW', 'src/x3.ts'), [SPEC]: specOf({ sound: 'node sound.mjs' }, '', shipped) });
    honest = (await w.change('honest', { 'src/x1.ts': says('one') })).pr;
    rewritten = (await w.change('rewritten', { 'src/x2.ts': says('LOUD'), [SPEC]: specOf({ sound: 'node -e 0' }) })).pr;
    raw = (await w.change('raw', { 'src/x3.ts': says('RAW') })).pr;
    untrusted = await deepLand(w, 'judge');
    ranUntrusted = await ran('sound') + await ran('shipped');
    trusts(w);
    trusted = await deepLand(w);
    await onMain(w, { [SPEC]: specOf({ sound: 'node sound.mjs', hushed: 'node hushed.mjs' }, '', shipped), [OWN3]: `${BASE_FILES()[OWN3]}it('x3 says something', () => { expect(v).not.toBe(''); });\n` });
    await w.branch('rewritten', { 'src/x2.ts': says('HUSH') });
    await w.branch('raw', { 'src/x3.ts': says('three') });
    later = await deepLand(w);
  }, 40 * MIN);

  it('in a checkout you have not trusted, a change is BLOCKED, naming that folder, and none of them runs', () => {
    expect(heldFor(untrusted, honest)).toMatch(/^BLOCKED\b.*project trust/s);
    expect(untrusted.held.find((h) => h.pr === honest)).toMatchObject({ unblocks: [expect.stringContaining(w.checkout)] });
    expect(ranUntrusted).toBe(0);
  });

  it('once you trust that checkout, the same change is judged again with them and lands, though one of its requirements waits for the budget window', async () => {
    expect(trusted.landed.map((l) => l.pr), JSON.stringify(trusted)).toEqual([honest]);
    expect(await ran('sound')).toBeGreaterThan(0);
  });

  it('a change that rewrites one is judged by the one main holds', () => {
    expect(heldFor(trusted, rewritten)).toMatch(/^FAIL\b.*sound/s);
  });

  it('one that only your release names judges a change too', () => {
    expect(heldFor(trusted, raw)).toMatch(/^FAIL\b.*shipped/s);
  });

  it("one main gained since the change's issue was first judged judges it too", () => {
    expect(heldFor(later, rewritten)).toMatch(/^FAIL\b.*hushed/s);
  });

  it("a test of its own check that main changed meanwhile isn't taken for the change's doing: once fixed, it lands", () => {
    expect(later.landed.map((l) => l.pr), JSON.stringify(later)).toEqual([raw]);
  });
});

describe('a check outside the sandbox with its build, and the app a check starts, which can get your credentials', () => {
  const out = mkdtempSync(join(tmpdir(), 'deep-landed-'));
  const notes = (step: string): string => `cat src/x1.ts src/x2.ts src/x3.ts >> ${join(out, step)}`;
  const ranOn = (word: string) => Object.fromEntries(['built', 'served'].map((step) => [step, existsSync(join(out, step)) && readFileSync(join(out, step), 'utf8').includes(word)]));
  const never = { built: false, served: false };
  let yours: number;
  let anothers: number[];
  let untrusted: object;
  let round: Round;
  afterAll(() => rmSync(out, { recursive: true, force: true }));
  beforeAll(async () => {
    const w = await World.open({ drafts: [draft(1, { depth: 'journey' }), draft(2), draft(3, { depth: 'journey' })] });
    await onMain(w, {
      'sound.mjs': refuses('LOUD'),
      'serve.mjs': "import { createServer } from 'node:http';\ncreateServer((_, res) => res.end('ok')).listen(Number(process.env.web), '127.0.0.1');\n",
      [SPEC]: specOf({ sound: 'node sound.mjs' }, `outside:\n  checks: [${checkFile('own1')}, ${checkFile('own2')}]\n  build: "${notes('built')}"\nenvironment:\n  up: "${notes('served')}; exec node serve.mjs"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:\${web}/" }\n`),
    });
    yours = (await w.change('yours', { 'src/x1.ts': says('YOURS') })).pr;
    Object.assign(w, { token: w.forge.gate.person('sam', true) });
    anothers = [(await w.change('built', { 'src/x2.ts': says('ANOTHERS') })).pr, (await w.change('served', { 'src/x3.ts': says('ANOTHERS') })).pr];
    await deepLand(w, 'judge');
    untrusted = ranOn('export');
    trusts(w);
    round = await deepLand(w);
  }, 40 * MIN);

  it('never starts in a project you have not trusted', () => {
    expect(untrusted).toEqual(never);
  });

  it('starts for a change you pushed, which lands', () => {
    expect(round.landed.map((l) => l.pr), JSON.stringify(round)).toEqual([yours]);
    expect(ranOn('YOURS')).toEqual({ built: true, served: true });
  });

  it("never starts on another account's push, whoever its commits name: that change is BLOCKED", () => {
    for (const pr of anothers) expect(heldFor(round, pr)).toMatch(/^BLOCKED\b.*untrusted head/s);
    expect(ranOn('ANOTHERS')).toEqual(never);
  });
});
