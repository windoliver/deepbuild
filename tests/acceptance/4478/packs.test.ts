import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Canvas } from '../../../packages/hub/src/canvas.ts';
import { Packs, readPack } from '../../../packages/hub/src/packs.ts';

const AC = '#4478.ea435ec9';
const PLANTED = '#4478.a208bbe6';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SHIPPED = join(REPO, 'packs');
const made: string[] = [];
let built = 'not built';

function tempDir(tag: string): string {
  const dir = mkdtempSync(`/tmp/dh4478-${tag}-`);
  made.push(dir);
  return dir;
}

function shippedIds(): string[] {
  return readdirSync(SHIPPED).sort().filter((folder) => existsSync(join(SHIPPED, folder, 'pack.json')))
    .map((folder) => `deepbuild/${String((JSON.parse(readFileSync(join(SHIPPED, folder, 'pack.json'), 'utf8')) as { name: unknown }).name)}`);
}

class CanvasFailingItsFirstCall extends Canvas {
  calls = 0;
  override call(...args: Parameters<Canvas['call']>): ReturnType<Canvas['call']> {
    this.calls += 1;
    if (this.calls === 1) return Promise.reject(Error('the canvas core is still starting (a transient boot error)'));
    return super.call(...args);
  }
}

function writePack(root: string, name: string, title: string): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({ id: `acme/${name}`, version: '1.0.0', title }));
  return dir;
}

function cachedFileOf(root: string, ref: string): string {
  const folder = join(root, 'packs');
  const file = readdirSync(folder).filter((name) => name.endsWith('.json')).map((name) => join(folder, name))
    .find((path) => (JSON.parse(readFileSync(path, 'utf8')) as { ref?: unknown }).ref === ref);
  expect(file, `the store keeps ${ref} as a JSON file under ${folder}`).toBeDefined();
  return file!;
}

beforeAll(() => {
  const env = { ...process.env };
  delete env['CARGO_TARGET_DIR'];
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  built = run.error ? `cargo could not run: ${run.error.message}` : run.status === 0 ? '' : `cargo build --bin deep-show failed:\n${run.stderr.slice(-4000)}`;
}, 3_600_000);

afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it(`${AC} ${PLANTED} a transient failure on the first checkPacks() call recovers on the next shipped(canvas) call, which installs every shipped pack`, async () => {
  expect(built, 'the canvas core builds: cargo build --locked --bin deep-show').toBe('');
  const ids = shippedIds();
  expect(ids.length, 'the release ships packs').toBeGreaterThan(0);
  const packs = new Packs(join(tempDir('home'), '.deepbuild'));
  const canvas = new CanvasFailingItsFirstCall(tempDir('evidence'));
  try {
    const first = await packs.shipped(canvas);
    expect(first.filter((row) => row.state === 'not_checked').length, `the injected failure leaves packs not checked: ${JSON.stringify(first).slice(0, 600)}`).toBeGreaterThan(0);
    const second = await packs.shipped(canvas);
    expect(canvas.calls, 'the second shipped(canvas) call reaches the canvas core again').toBeGreaterThanOrEqual(2);
    expect(Object.fromEntries(second.map((row) => [String(row.pack ?? row.folder), row.state])), 'every shipped pack is installed after the retry')
      .toEqual(Object.fromEntries(ids.map((id) => [id, 'installed'])));
    expect(new Set(packs.all().map((pack) => pack.id)), 'the store holds every shipped pack').toEqual(new Set(ids));
  } finally {
    canvas.close();
  }
}, 600_000);

it(`${AC} ${PLANTED} a cached pack JSON modified on disk is refused when the store reloads, while an untouched one stays installed`, () => {
  const root = join(tempDir('home'), '.deepbuild');
  const sources = tempDir('src');
  const alpha = readPack(writePack(sources, 'alpha', 'Alpha'));
  const beta = readPack(writePack(sources, 'beta', 'Beta'));
  const store = new Packs(root);
  store.admit(alpha);
  store.admit(beta);
  expect(new Packs(root).get(alpha.ref)?.digest, 'an untouched cached pack reloads').toBe(alpha.digest);
  const file = cachedFileOf(root, alpha.ref);
  const cached = JSON.parse(readFileSync(file, 'utf8')) as { manifest: Record<string, unknown> };
  cached.manifest.title = 'Alpha, changed on disk';
  writeFileSync(file, JSON.stringify(cached));
  const reloaded = new Packs(root);
  expect(reloaded.get(alpha.ref), `${alpha.ref}, whose manifest no longer hashes to its digest, is refused on reload`).toBeUndefined();
  expect(reloaded.all().map((pack) => pack.id), 'the refused pack is not offered to the canvas core').not.toContain(alpha.id);
  expect(reloaded.get(beta.ref)?.digest, `${beta.ref}, untouched, stays installed`).toBe(beta.digest);
});
