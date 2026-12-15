import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const CRITERION = '#687.b78765b2';
const REF = 'refs/evidence/687';
const FOLDER = 'docs/evidence/687';
const CHECKOUT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const TASTE = join(CHECKOUT, 'scripts', 'taste.mjs');
const RECORD = /(^|\/)(TASTE|taste|taste-call)\.json$/;
const TWINS = /^tests\/acceptance\/[^/]+\/(.*\/)?twins\//;
const IDENTITY = ['-c', 'user.name=Planted Program', '-c', 'user.email=planted@example.invalid', '-c', 'commit.gpgsign=false'];

const envWithoutGit = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function git(root, args, { input, env } = {}) {
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, input, env: { ...envWithoutGit(), ...env }, maxBuffer: 1 << 30 });
  return { ok: r.status === 0, out: r.stdout ?? Buffer.alloc(0), err: String(r.stderr ?? '').trim() };
}

function gitOrBlocked(root, args, options) {
  const r = git(root, args, options);
  if (!r.ok) throw new Error(`BLOCKED: git ${args.join(' ')} failed in a scratch program: ${r.err}`);
  return r.out.toString().trim();
}

function picturesTheRefHolds(root) {
  const why = [];
  const held = new Map();
  if (!existsSync(join(root, FOLDER, 'media.json'))) return { held, why: [`${FOLDER}/media.json lists no contact sheet`] };
  const tip = git(root, ['rev-parse', '-q', '--verify', `${REF}^{commit}`]);
  if (!tip.ok) return { held, why: [`this checkout has no ${REF}; fetch it with git fetch origin ${REF}:${REF}`] };
  for (const row of JSON.parse(readFileSync(join(root, FOLDER, 'media.json'), 'utf8'))) {
    const onRef = git(root, ['merge-base', '--is-ancestor', String(row.commit), tip.out.toString().trim()]).ok;
    const blob = onRef ? git(root, ['cat-file', 'blob', `${row.commit}:${FOLDER}/${row.name}`]) : null;
    if (!onRef) why.push(`${row.name}: its row names commit ${row.commit}, which is not on ${REF}`);
    else if (!blob.ok) why.push(`${row.name}: ${REF} holds no ${FOLDER}/${row.name} at ${row.commit}`);
    else if (sha256(blob.out) !== row.sha256 || blob.out.length !== row.bytes) why.push(`${row.name}: ${REF} holds sha256 ${sha256(blob.out)} (${blob.out.length} bytes) where its row lists ${row.sha256} (${row.bytes} bytes)`);
    else held.set(row.sha256, row.name);
  }
  return { held, why };
}

function recordsOnTheCriterion(root) {
  const tracked = git(root, ['ls-files', '-z']).out.toString().split('\0').filter((path) => RECORD.test(path) && !TWINS.test(path));
  return tracked.flatMap((file) => {
    try {
      const record = JSON.parse(readFileSync(join(root, file), 'utf8'));
      return record?.criterion === CRITERION ? [{ file, record }] : [];
    } catch {
      return [];
    }
  });
}

function whatTasteGives(root, file) {
  const r = spawnSync(process.execPath, [TASTE, 'verdict', '--record', file, '--now', new Date().toISOString(), '--root', root], { cwd: root, env: envWithoutGit(), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`BLOCKED: scripts/taste.mjs verdict --record ${file} exited ${r.status}: ${r.stderr.trim()}`);
  return JSON.parse(r.stdout);
}

function judgeTheContactSheetCall(root) {
  const { held, why } = picturesTheRefHolds(root);
  const records = recordsOnTheCriterion(root);
  if (!records.length) return { verdict: 'INCONCLUSIVE', why: [`git tracks no taste record on ${CRITERION}`, ...why] };
  const deciding = [];
  for (const { file, record } of records) {
    const named = Object.values(record.screenshots ?? {});
    const unheld = named.filter((hash) => !held.has(hash));
    if (!named.length || unheld.length) {
      why.push(`${file} names ${named.length ? `pictures ${REF} does not hold as ${FOLDER}/media.json lists them: ${unheld.join(', ')}` : 'no picture under screenshots'}`);
      continue;
    }
    const given = whatTasteGives(root, file);
    const on = named.map((hash) => held.get(hash)).join(', ');
    if (given.verdict === 'INCONCLUSIVE') {
      why.push(`${file} on ${on} is a ${given.reads_as} that scripts/taste.mjs reads INCONCLUSIVE`);
      continue;
    }
    const when = Date.parse(record.when);
    deciding.push({ file, on, verdict: given.verdict, readsAs: given.reads_as, when: Number.isNaN(when) ? -Infinity : when });
  }
  if (!deciding.length) return { verdict: 'INCONCLUSIVE', why };
  const newest = deciding.sort((a, b) => b.when - a.when)[0];
  return { verdict: newest.verdict, why: [`${newest.file}, the newest ${newest.readsAs} on ${newest.on}, gives ${newest.verdict}`, ...why] };
}

function onePixelPng([red, green, blue]) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    const check = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.from([0, red, green, blue]))), chunk('IEND', Buffer.alloc(0))]);
}

function scratchProgram(t) {
  const root = mkdtempSync(join(tmpdir(), 'deep-687-ac16-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  gitOrBlocked(root, ['init', '-q', '-b', 'main']);
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const commit = (message) => {
    gitOrBlocked(root, ['add', '-A']);
    gitOrBlocked(root, [...IDENTITY, 'commit', '-q', '-m', message]);
    return gitOrBlocked(root, ['rev-parse', 'HEAD']);
  };
  write('README.md', 'a planted program for #687\n');
  commit('base');
  const pushEvidence = (name, bytes) => {
    const env = { GIT_INDEX_FILE: join(root, '.git', 'evidence-index') };
    const parent = git(root, ['rev-parse', '-q', '--verify', `${REF}^{commit}`]);
    const parentSha = parent.ok ? parent.out.toString().trim() : null;
    if (parentSha) gitOrBlocked(root, ['read-tree', parentSha], { env });
    const blob = gitOrBlocked(root, ['hash-object', '-w', '--stdin'], { input: bytes });
    gitOrBlocked(root, ['update-index', '--add', '--cacheinfo', `100644,${blob},${FOLDER}/${name}`], { env });
    const tree = gitOrBlocked(root, ['write-tree'], { env });
    const made = gitOrBlocked(root, [...IDENTITY, 'commit-tree', tree, ...(parentSha ? ['-p', parentSha] : []), '-m', `Evidence for #687: ${name}`]);
    gitOrBlocked(root, ['update-ref', REF, made]);
    return { name, bytes: bytes.length, sha256: sha256(bytes), commit: made };
  };
  const list = (rows) => write(`${FOLDER}/media.json`, `${JSON.stringify([...rows].sort((a, b) => a.name.localeCompare(b.name)), null, 2)}\n`);
  const call = (path, { maker = { person: 'a planted person' }, verdict = 'looks_right', when = '2026-12-14T10:00:00Z', screenshots }) =>
    write(path, `${JSON.stringify({ issue: 687, criterion: CRITERION, maker, when, verdict, screenshots }, null, 2)}\n`);
  return { root, write, commit, pushEvidence, list, call };
}

const SHEET = onePixelPng([200, 180, 140]);
const EARLIER_SHEET = onePixelPng([90, 90, 90]);
const OTHER_PICTURE = onePixelPng([10, 200, 10]);

const PROGRAMS = [
  ['a right program: a person\'s looks_right on the sheet the evidence ref holds as media.json lists it', 'PASS', /newest call on contact-sheet\.png/, (p) => {
    const sheet = p.pushEvidence('contact-sheet.png', SHEET);
    p.list([sheet]);
    p.call(`${FOLDER}/taste-call.json`, { screenshots: { [sheet.name]: sheet.sha256 } });
  }],
  ['a right program whose older looks_wrong on an earlier sheet stays beside the looks_right on the sheet re-pushed under its name', 'PASS', /newest call on contact-sheet\.png/, (p) => {
    const earlier = p.pushEvidence('contact-sheet.png', EARLIER_SHEET);
    p.call(`${FOLDER}/first-sheet/taste-call.json`, { verdict: 'looks_wrong', when: '2026-12-10T10:00:00Z', screenshots: { [earlier.name]: earlier.sha256 } });
    const sheet = p.pushEvidence('contact-sheet.png', SHEET);
    p.list([sheet]);
    p.call(`${FOLDER}/taste-call.json`, { screenshots: { [sheet.name]: sheet.sha256 } });
  }],
  ['the sheet pushed and listed with no call recorded', 'INCONCLUSIVE', /git tracks no taste record on #687\.b78765b2/, (p) => {
    p.list([p.pushEvidence('contact-sheet.png', SHEET)]);
  }],
  ['a person\'s looks_right naming another picture\'s hash', 'INCONCLUSIVE', new RegExp(`does not hold as .*: ${sha256(OTHER_PICTURE)}`), (p) => {
    const sheet = p.pushEvidence('contact-sheet.png', SHEET);
    p.list([sheet]);
    p.call(`${FOLDER}/taste-call.json`, { screenshots: { [sheet.name]: sha256(OTHER_PICTURE) } });
  }],
  ['a media.json row listing bytes the evidence ref does not hold, with the call on that row\'s hash', 'INCONCLUSIVE', /contact-sheet\.png: refs\/evidence\/687 holds sha256 .* where its row lists/, (p) => {
    const pushed = p.pushEvidence('contact-sheet.png', SHEET);
    const row = { ...pushed, bytes: OTHER_PICTURE.length, sha256: sha256(OTHER_PICTURE) };
    p.list([row]);
    p.call(`${FOLDER}/taste-call.json`, { screenshots: { [row.name]: row.sha256 } });
  }],
  ['the sheet kept in the source tree, its row naming the source commit, beside an earlier sheet on the evidence ref', 'INCONCLUSIVE', /contact-sheet\.png: its row names commit [0-9a-f]{40}, which is not on refs\/evidence\/687/, (p) => {
    const earlier = p.pushEvidence('earlier-sheet.png', EARLIER_SHEET);
    p.write(`${FOLDER}/contact-sheet.png`, SHEET);
    const source = p.commit('the contact sheet in the source tree');
    p.list([earlier, { name: 'contact-sheet.png', bytes: SHEET.length, sha256: sha256(SHEET), commit: source }]);
    p.call(`${FOLDER}/taste-call.json`, { screenshots: { 'contact-sheet.png': sha256(SHEET) } });
  }],
  ['an agent\'s looks_right reading on the held sheet that no approver signed', 'INCONCLUSIVE', /is a reading that scripts\/taste\.mjs reads INCONCLUSIVE/, (p) => {
    const sheet = p.pushEvidence('contact-sheet.png', SHEET);
    p.list([sheet]);
    p.call(`${FOLDER}/taste-call.json`, { maker: { agent: { model: 'planted-model', session: 'planted-session', inputs: ['criterion', 'files'] } }, screenshots: { [sheet.name]: sheet.sha256 } });
  }],
  ['an older person\'s looks_right on an earlier sheet, with none on the sheet re-pushed under its name', 'INCONCLUSIVE', new RegExp(`does not hold as .*: ${sha256(EARLIER_SHEET)}`), (p) => {
    const earlier = p.pushEvidence('contact-sheet.png', EARLIER_SHEET);
    p.call(`${FOLDER}/first-sheet/taste-call.json`, { when: '2026-12-10T10:00:00Z', screenshots: { [earlier.name]: earlier.sha256 } });
    p.list([p.pushEvidence('contact-sheet.png', SHEET)]);
  }],
  ['a person\'s explicit looks_wrong on the held sheet', 'FAIL', /newest call on contact-sheet\.png, gives FAIL/, (p) => {
    const sheet = p.pushEvidence('contact-sheet.png', SHEET);
    p.list([sheet]);
    p.call(`${FOLDER}/taste-call.json`, { verdict: 'looks_wrong', screenshots: { [sheet.name]: sheet.sha256 } });
  }],
];

test(`AC16 ${CRITERION} a person's looks_right taste call on the contact sheet refs/evidence/687 holds, as media.json lists it, makes the run PASS`, () => {
  const { verdict, why } = judgeTheContactSheetCall(CHECKOUT);
  assert.equal(verdict, 'PASS', `${verdict}: ${why.join('; ')}`);
});

test(`AC16 ${CRITERION} planted programs: only a person's looks_right on the held sheet passes, a looks_wrong fails, and every other call reads INCONCLUSIVE`, async (t) => {
  for (const [name, expected, reason, build] of PROGRAMS) {
    await t.test(name, (st) => {
      const program = scratchProgram(st);
      build(program);
      program.commit('the program\'s evidence list and taste records');
      const { verdict, why } = judgeTheContactSheetCall(program.root);
      assert.equal(verdict, expected, `${verdict}: ${why.join('; ')}`);
      assert.match(why.join('; '), reason);
    });
  }
});
