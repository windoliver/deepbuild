import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';

const ID = '#687.b78765b2';
const REPO = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const TASTE = join(REPO, 'scripts', 'taste.mjs');
const REF = 'refs/evidence/687';
const FOLDER = 'docs/evidence/687';
const MEDIA = `${FOLDER}/media.json`;
const FETCH = `git fetch origin ${REF}:${REF}`;
const SHA256 = /^[0-9a-f]{64}$/;
const TIMEOUT = 180_000;
const SHEET = 'contact-sheet.png';
const PERSON = { person: 'owner' };
const AGENT = { agent: { model: 'claude-opus-5-5', session: 'session-687-sheet', inputs: ['criterion', 'files'] } };

type Outcome = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';
interface Judgement { verdict: Outcome; why: string }
interface Row { name?: unknown; bytes?: unknown; sha256?: unknown; commit?: unknown }
interface LaneEntry { file: string; criterion: unknown; call: unknown; maker: unknown; reads_as: unknown }
interface Candidate { entry: LaneEntry; when: number; pictures: string[] }

const environmentWithoutGit = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const short = (hash: string): string => hash.slice(0, 12);

function gitIn(root: string, args: string[], input?: string | Buffer): { ok: boolean; out: Buffer; err: string } {
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, input, maxBuffer: 1 << 28, env: environmentWithoutGit() });
  return { ok: r.status === 0, out: r.stdout ?? Buffer.alloc(0), err: String(r.stderr ?? '').trim() };
}

function heldPictures(root: string): { held: Map<string, string>; notHeld: string[]; blocked: string | null } {
  const held = new Map<string, string>();
  const notHeld: string[] = [];
  const path = join(root, MEDIA);
  if (!existsSync(path)) return { held, notHeld: [`${MEDIA} lists no picture`], blocked: null };
  let rows: Row[];
  try { rows = JSON.parse(readFileSync(path, 'utf8')) as Row[]; } catch (e) { return { held, notHeld: [`${MEDIA} can't be read: ${(e as Error).message}`], blocked: null }; }
  if (!Array.isArray(rows)) return { held, notHeld: [`${MEDIA} is no list of rows`], blocked: null };
  const refHere = gitIn(root, ['rev-parse', '-q', '--verify', `${REF}^{commit}`]).ok;
  for (const row of rows) {
    const named = `${MEDIA} row ${JSON.stringify(row?.name)}`;
    if (typeof row?.name !== 'string' || typeof row.commit !== 'string' || typeof row.sha256 !== 'string' || typeof row.bytes !== 'number') { notHeld.push(`${named} lacks a name, bytes, sha256 or commit`); continue; }
    if (!gitIn(root, ['cat-file', '-e', `${row.commit}^{commit}`]).ok) return { held, notHeld, blocked: `${named} names commit ${row.commit}, which this checkout lacks; fetch it with ${FETCH}` };
    if (!refHere) { notHeld.push(`${named} names commit ${short(row.commit)}, and this checkout has no ${REF} holding it (if the sheet was pushed, ${FETCH})`); continue; }
    if (!gitIn(root, ['merge-base', '--is-ancestor', row.commit, REF]).ok) { notHeld.push(`${named} names commit ${short(row.commit)}, which is not on ${REF}`); continue; }
    const blob = gitIn(root, ['cat-file', 'blob', `${row.commit}:${FOLDER}/${row.name}`]);
    if (!blob.ok) { notHeld.push(`${named}: commit ${short(row.commit)} on ${REF} holds no ${FOLDER}/${row.name}`); continue; }
    if (sha256(blob.out) !== row.sha256 || blob.out.length !== row.bytes) { notHeld.push(`${named} lists sha256 ${short(row.sha256)} (${row.bytes} bytes), and ${REF} holds sha256 ${short(sha256(blob.out))} (${blob.out.length} bytes)`); continue; }
    held.set(row.sha256, row.name);
  }
  return { held, notHeld, blocked: null };
}

function tasteJson(root: string, args: string[]): { json: Record<string, unknown> | null; err: string } {
  const r = spawnSync(process.execPath, [TASTE, ...args, '--root', root], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: environmentWithoutGit() });
  try { return { json: JSON.parse(r.stdout) as Record<string, unknown>, err: r.stderr }; } catch { return { json: null, err: `${r.stderr}`.trim() }; }
}

function picturesNamedBy(root: string, file: string): string[] {
  const record = JSON.parse(readFileSync(join(root, file), 'utf8')) as { screenshots?: unknown };
  const screenshots = record.screenshots;
  if (typeof screenshots !== 'object' || screenshots === null) return [];
  return Object.values(screenshots).filter((v): v is string => typeof v === 'string' && SHA256.test(v));
}

function whenOf(root: string, file: string): number {
  const when = (JSON.parse(readFileSync(join(root, file), 'utf8')) as { when?: unknown }).when;
  const time = typeof when === 'string' ? Date.parse(when) : NaN;
  return Number.isNaN(time) ? -Infinity : time;
}

function judge(root: string): Judgement {
  const { held, notHeld, blocked } = heldPictures(root);
  if (blocked) return { verdict: 'BLOCKED', why: blocked };
  const lane = tasteJson(root, ['lane']);
  if (!lane.json) return { verdict: 'BLOCKED', why: `node scripts/taste.mjs lane printed no record list: ${lane.err.slice(0, 600)}` };
  const onCriterion = (lane.json.records as LaneEntry[]).filter((e) => e.criterion === ID);
  const sheets = held.size ? [...held].map(([hash, name]) => `${name} ${short(hash)}`).join(', ') : 'none';
  const sheetNote = `pictures ${REF} holds as ${MEDIA} lists them: ${sheets}${notHeld.length ? `; not held: ${notHeld.join('; ')}` : ''}`;
  if (!onCriterion.length) return { verdict: 'INCONCLUSIVE', why: `no taste record names criterion ${ID}; ${sheetNote}` };
  const ignored: string[] = [];
  const candidates: Candidate[] = [];
  for (const entry of onCriterion) {
    const pictures = picturesNamedBy(root, entry.file);
    const missing = pictures.filter((hash) => !held.has(hash));
    if (!pictures.length) ignored.push(`${entry.file} names no picture by its SHA-256`);
    else if (missing.length) ignored.push(`${entry.file} speaks for ${missing.map(short).join(', ')}, which ${REF} doesn't hold as ${MEDIA} lists it`);
    else candidates.push({ entry, when: whenOf(root, entry.file), pictures });
  }
  if (!candidates.length) return { verdict: 'INCONCLUSIVE', why: `no record on ${ID} speaks for a picture held on ${REF}: ${ignored.join('; ')}; ${sheetNote}` };
  const deciding = [...candidates].sort((a, b) => Number(b.entry.reads_as === 'call') - Number(a.entry.reads_as === 'call') || b.when - a.when)[0]!;
  const given = tasteJson(root, ['verdict', '--record', deciding.entry.file, '--now', new Date().toISOString()]);
  if (!given.json) return { verdict: 'BLOCKED', why: `node scripts/taste.mjs verdict --record ${deciding.entry.file} printed nothing: ${given.err.slice(0, 600)}` };
  const said = given.json.verdict;
  const verdict: Outcome = said === 'PASS' ? 'PASS' : said === 'FAIL' ? 'FAIL' : 'INCONCLUSIVE';
  const others = ignored.length ? `; set aside: ${ignored.join('; ')}` : '';
  return { verdict, why: `${deciding.entry.file} (maker ${String(deciding.entry.maker)}, read as ${String(given.json.reads_as)}, call ${String(deciding.entry.call)}) on ${deciding.pictures.map((h) => `${held.get(h)} ${short(h)}`).join(', ')} gives ${String(said)}${others}` };
}

function png(seed: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 2;
  const pixels = Buffer.from([0, seed & 255, 200, 90, 30, (seed * 7) & 255, 140]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

const scratch: string[] = [];
afterAll(() => { for (const dir of scratch) rmSync(dir, { recursive: true, force: true }); });

class ScratchRepo {
  readonly dir = realpathSync(mkdtempSync(join(tmpdir(), 'ac687-sheet-')));
  private readonly folder = new Map<string, string>();

  constructor() {
    scratch.push(this.dir);
    this.git(['init', '-q', '-b', 'main']);
    this.commit({ 'README.md': 'A planted program for #687 AC16.\n' }, 'Start');
  }

  git(args: string[], input?: string | Buffer): string {
    const r = gitIn(this.dir, ['-c', 'user.name=Planted Program', '-c', 'user.email=planted@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], input);
    if (!r.ok) throw Error(`BLOCKED: git ${args.join(' ')} failed in a scratch repository: ${r.err}`);
    return r.out.toString('utf8').trim();
  }

  private tree(lines: string[]): string { return this.git(['mktree'], lines.map((l) => `${l}\n`).join('')); }

  pushEvidence(name: string, bytes: Buffer): string {
    this.folder.set(name, this.git(['hash-object', '-w', '--stdin'], bytes));
    const sheets = this.tree([...this.folder].sort(([a], [b]) => a.localeCompare(b)).map(([n, blob]) => `100644 blob ${blob}\t${n}`));
    const docs = this.tree([`040000 tree ${this.tree([`040000 tree ${this.tree([`040000 tree ${sheets}\t687`])}\tevidence`])}\tdocs`]);
    const parent = gitIn(this.dir, ['rev-parse', '-q', '--verify', `${REF}^{commit}`]);
    const parentArgs = parent.ok ? ['-p', parent.out.toString('utf8').trim()] : [];
    const commit = this.git(['commit-tree', docs, ...parentArgs, '-m', `Evidence for #687: ${name}`]);
    this.git(['update-ref', REF, commit]);
    this.listRow({ name, bytes: bytes.length, sha256: sha256(bytes), commit });
    return commit;
  }

  listRow(row: { name: string; bytes: number; sha256: string; commit: string }): void {
    const path = join(this.dir, MEDIA);
    const kept = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as { name: string }[]).filter((r) => r.name !== row.name) : [];
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify([...kept, row].sort((a, b) => a.name.localeCompare(b.name)), null, 2)}\n`);
  }

  commit(files: Record<string, string | Buffer>, message: string): string {
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(dirname(join(this.dir, path)), { recursive: true });
      writeFileSync(join(this.dir, path), body);
    }
    this.git(['add', '-A']);
    this.git(['commit', '-q', '-m', message]);
    return this.git(['rev-parse', 'HEAD']);
  }
}

const tasteRecord = (fields: { maker: object; verdict: 'looks_right' | 'looks_wrong'; when: string; sheet: Buffer; criterion?: string }): string =>
  `${JSON.stringify({ issue: 687, criterion: fields.criterion ?? ID, maker: fields.maker, when: fields.when, verdict: fields.verdict, screenshots: { [SHEET]: sha256(fields.sheet) }, note: 'Planted for AC16.' }, null, 2)}\n`;

const OLD = png(11);
const NEW = png(23);

const PLANTED: { name: string; expected: Outcome; build: (repo: ScratchRepo) => void }[] = [
  {
    name: 'a right program: the newest sheet on the evidence ref, a person says it looks right, and an older looks_wrong on an older sheet stays beside it',
    expected: 'PASS',
    build: (repo) => {
      repo.pushEvidence(SHEET, OLD);
      repo.commit({ [`${FOLDER}/earlier/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_wrong', when: '2026-12-10T09:00:00Z', sheet: OLD }) }, 'The first sheet and its call');
      repo.pushEvidence(SHEET, NEW);
      repo.commit({ [`${FOLDER}/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_right', when: '2026-12-12T09:00:00Z', sheet: NEW }) }, 'The new sheet and its call');
    },
  },
  {
    name: 'no call: the sheet is on the evidence ref and the only call on it names another criterion',
    expected: 'INCONCLUSIVE',
    build: (repo) => {
      repo.pushEvidence(SHEET, NEW);
      repo.commit({ [`${FOLDER}/hatching/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_right', when: '2026-12-12T09:00:00Z', sheet: NEW, criterion: '#687.0f1e2d3c' }) }, 'The sheet and a call on another criterion');
    },
  },
  {
    name: 'a call on another hash: a person said an older sheet looks right, and the sheet pushed after it has no call',
    expected: 'INCONCLUSIVE',
    build: (repo) => {
      repo.pushEvidence(SHEET, OLD);
      repo.commit({ [`${FOLDER}/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_right', when: '2026-12-10T09:00:00Z', sheet: OLD }) }, 'The first sheet and its call');
      repo.pushEvidence(SHEET, NEW);
      repo.commit({}, 'The new sheet with no call');
    },
  },
  {
    name: 'a picture the evidence ref does not hold with those bytes: media.json lists the called hash, and the ref holds other bytes under that name',
    expected: 'INCONCLUSIVE',
    build: (repo) => {
      const commit = repo.pushEvidence(SHEET, OLD);
      repo.listRow({ name: SHEET, bytes: NEW.length, sha256: sha256(NEW), commit });
      repo.commit({ [`${FOLDER}/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_right', when: '2026-12-12T09:00:00Z', sheet: NEW }) }, 'A call on a sheet the ref does not hold');
    },
  },
  {
    name: 'a picture kept in the source tree: the sheet is committed on main and its media.json row names that commit',
    expected: 'INCONCLUSIVE',
    build: (repo) => {
      const commit = repo.commit({ [`${FOLDER}/${SHEET}`]: NEW }, 'The sheet in the source tree');
      repo.listRow({ name: SHEET, bytes: NEW.length, sha256: sha256(NEW), commit });
      repo.commit({ [`${FOLDER}/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_right', when: '2026-12-12T09:00:00Z', sheet: NEW }) }, 'A call on the sheet in the tree');
    },
  },
  {
    name: 'an agent\'s reading no approver signed: an agent says the sheet on the evidence ref looks right',
    expected: 'INCONCLUSIVE',
    build: (repo) => {
      repo.pushEvidence(SHEET, NEW);
      repo.commit({ [`${FOLDER}/taste-call.json`]: tasteRecord({ maker: AGENT, verdict: 'looks_right', when: '2026-12-12T09:00:00Z', sheet: NEW }) }, 'An agent reading on the sheet');
    },
  },
  {
    name: 'a person\'s looks_wrong call on the sheet the evidence ref holds',
    expected: 'FAIL',
    build: (repo) => {
      repo.pushEvidence(SHEET, NEW);
      repo.commit({ [`${FOLDER}/taste-call.json`]: tasteRecord({ maker: PERSON, verdict: 'looks_wrong', when: '2026-12-12T09:00:00Z', sheet: NEW }) }, 'A person says the sheet looks wrong');
    },
  },
];

describe(`AC16 ${ID} one taste call on the piece's contact sheet, recorded, decides the drawn look and the lesson`, () => {
  it(`AC16 ${ID}: a person's recorded call says the contact sheet held on ${REF}, with the bytes and SHA-256 its media.json row lists, looks right`, () => {
    const got = judge(REPO);
    console.log(`AC16 ${ID} on this checkout: ${got.verdict}: ${got.why}`);
    if (got.verdict === 'BLOCKED') throw Error(`BLOCKED: ${got.why}`);
    expect(got.verdict, `${got.verdict}, never PASS: ${got.why}`).toBe('PASS');
  }, TIMEOUT);

  it.each(PLANTED)(`AC16 ${ID} planted: $name reads $expected`, ({ name, build, expected }) => {
    const repo = new ScratchRepo();
    build(repo);
    const got = judge(repo.dir);
    console.log(`AC16 ${ID} planted, ${expected} expected: ${got.verdict}: ${got.why}`);
    expect(got.verdict, `the planted program (${name}) reads ${expected}; the judge said ${got.verdict}: ${got.why}`).toBe(expected);
  }, TIMEOUT);
});
