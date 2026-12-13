import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type JsonObject = { [k: string]: Json };

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const INTERFACE = 'nav.lib@1';
export const REFERENCE = 'nav.astar@1.0.0';
export const OTHER = 'nav.walks@1.0.0';

const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const asObject = (v: Json | undefined, what: string): JsonObject => {
  if (v === null || v === undefined || typeof v !== 'object' || Array.isArray(v)) throw Error(`${what} is not an object: ${JSON.stringify(v)?.slice(0, 400)}`);
  return v;
};
const asArray = (v: Json | undefined, what: string): Json[] => {
  if (!Array.isArray(v)) throw Error(`${what} is not a list: ${JSON.stringify(v)?.slice(0, 400)}`);
  return v;
};

let built = '';
export function buildDeepLogic(): string {
  if (built) return built;
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-logic'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status !== 0) throw Error(`cargo build --locked --bin deep-logic failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  built = join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-logic');
  return built;
}

export function callDeepLogic(calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(buildDeepLogic(), [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.status !== 0) throw Error(`deep-logic exited ${run.status}: ${run.stderr.slice(-2000)}`);
  const lines = run.stdout.split('\n').filter((l) => l.trim() !== '');
  if (lines.length !== calls.length) throw Error(`deep-logic gave ${lines.length} replies to ${calls.length} calls: ${run.stdout.slice(0, 2000)}`);
  return lines.map((l, i) => asObject(JSON.parse(l) as Json, `reply ${i}`));
}

interface Navlib {
  assets: Record<string, string>;
  interfaceFixtures: string[];
  reference: { asset: string; ownFixture: string };
}

export function firstPartyNavlib(): Navlib {
  const [reply] = callDeepLogic([{ call: 'first_party' }]);
  const assets = asObject(reply!['assets'], 'first_party.assets') as Record<string, string>;
  const pack = asArray(reply!['packs'], 'first_party.packs').map((p, i) => asObject(p, `first_party.packs[${i}]`))
    .find((p) => p['interfaces'] && asObject(p['interfaces'], 'interfaces')[INTERFACE]);
  if (!pack) throw Error(`no first-party pack declares ${INTERFACE}`);
  const iface = asObject(asObject(pack['interfaces'], 'interfaces')[INTERFACE], INTERFACE);
  const lib = asObject(asObject(pack['libs'], 'libs')[REFERENCE], REFERENCE);
  return {
    assets,
    interfaceFixtures: asArray(iface['fixtures'], `${INTERFACE}.fixtures`).map(String),
    reference: { asset: String(lib['asset']), ownFixture: String(asArray(lib['fixtures'], `${REFERENCE}.fixtures`)[0]) },
  };
}

const bytesOf = (assets: Record<string, string>, id: string): Buffer => Buffer.from(assets[id] ?? '', 'base64');
const put = (assets: Record<string, string>, b: Buffer): string => { const id = sha256(b); assets[id] = b.toString('base64'); return id; };

export function navRsBuiltAtOptLevel2(): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'deep-925-walks-'));
  try {
    const out = join(dir, 'walks.o');
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'walks', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=2', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '-o', out, join(REPO, 'packs', 'navlib-1.0.0', 'src', 'nav.rs'),
    ], { cwd: REPO, encoding: 'utf8' });
    if (run.status !== 0) throw Error(`rustc could not build nav.rs at opt-level 2: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function renamedImport(wasm: Buffer, from: string, to: string): Buffer {
  const a = Buffer.from(from), b = Buffer.from(to);
  const at = wasm.indexOf(a);
  if (a.length !== b.length || at < 0 || wasm.indexOf(a, at + 1) >= 0) throw Error(`cannot rename ${from} to ${to} in the fixture program`);
  const out = Buffer.from(wasm);
  b.copy(out, at);
  return out;
}

export interface Swap { before: JsonObject; after: JsonObject; otherAsset: string; referenceAsset: string; interfaceFixtures: string[] }

export function piecesBeforeAndAfterTheSwap(): Swap {
  const nav = firstPartyNavlib();
  const assets: Record<string, string> = { ...nav.assets };
  const otherAsset = put(assets, navRsBuiltAtOptLevel2());
  const own = asObject(JSON.parse(bytesOf(assets, nav.reference.ownFixture).toString('utf8')) as Json, 'nav.astar own fixture');
  const ownParams = asObject(asObject(own['item'], 'own fixture item')['params'], 'own fixture params');
  const ownProgram = put(assets, renamedImport(bytesOf(assets, String(ownParams['program'])), 'lib:nav.astar', 'lib:nav.walks'));
  const otherFixture = { ...own, name: 'walks_own', item: { kind: 'logic@1', params: { ...ownParams, program: ownProgram, links: [{ name: OTHER, asset: otherAsset }] } } };
  const otherFixtureId = put(assets, Buffer.from(JSON.stringify(otherFixture)));
  const walks = { name: 'walks', version: '1.0.0', origin: 'installed', libs: { [OTHER]: { asset: otherAsset, exports: ['path', 'funnel', 'follow', 'clamp'], fixtures: [otherFixtureId], implements: [INTERFACE] } } };
  const paths = nav.interfaceFixtures.map((id) => asObject(JSON.parse(bytesOf(assets, id).toString('utf8')) as Json, `fixture ${id}`)).find((f) => f['name'] === 'paths');
  if (!paths) throw Error(`${INTERFACE} ships no fixture named paths`);
  const seekParams = asObject(asObject(paths['item'], 'paths item')['params'], 'paths params');
  const item = (name: string, asset: string): JsonObject => ({ kind: 'logic@1', params: { ...seekParams, links: [{ name, asset }] } });
  const piece = (seekName: string, seekAsset: string): JsonObject => ({
    seed: 925, packs: [walks], assets,
    items: { seek: item(seekName, seekAsset), stay: item(REFERENCE, nav.reference.asset) },
  });
  return { before: piece(REFERENCE, nav.reference.asset), after: piece(OTHER, otherAsset), otherAsset, referenceAsset: nav.reference.asset, interfaceFixtures: nav.interfaceFixtures };
}

export interface Receipt { program: Json; linked: Json; libraries: { name: string; hash: string }[] }

export function receiptOf(reply: JsonObject, item: string): Receipt {
  if (reply['ok'] !== true) throw Error(`check refused the piece: ${JSON.stringify(reply).slice(0, 3000)}`);
  const it = asObject(asObject(reply['items'], 'items')[item], `items.${item}`);
  const linked = it['linked'] === null ? null : asObject(it['linked'], `items.${item}.linked`)['sha256'] ?? null;
  return {
    program: it['program'] ?? null,
    linked,
    libraries: asArray(it['libraries'], `items.${item}.libraries`).map((l) => { const o = asObject(l, 'a library'); return { name: String(o['name']), hash: String(o['hash']) }; }),
  };
}

export function interfaceFixturesRun(reply: JsonObject): string[] {
  if (reply['ok'] !== true) throw Error(`check refused the piece: ${JSON.stringify(reply).slice(0, 3000)}`);
  return Object.entries(asObject(reply['items'], 'items')).flatMap(([item, receipt]) =>
    asArray(asObject(receipt, item)['libraries'], `${item}.libraries`).flatMap((l) => {
      const lib = asObject(l, `${item} library`);
      return asArray(lib['interfaces'] ?? [], `${item} ${lib['name']} interfaces`).flatMap((x) => {
        const run = asObject(x, 'an interface run');
        return asArray(run['fixtures'], 'its fixtures').map((f) => asObject(f, 'a fixture run'))
          .filter((f) => f['ran'] === true)
          .map((f) => `${item} ${lib['name']} ${run['interface']} ${f['fixture']} ${f['verdict']}`);
      });
    })).sort();
}
