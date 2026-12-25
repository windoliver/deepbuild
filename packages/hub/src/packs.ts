// Installed data packs (#1820): immutable manifests and license files, pinned by owner/name@version.
// Downloads and authority live in the library fetch job; this module never calls the network or admits bytes.
import { createHash, randomBytes, type Hash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalize, isRecord as object, type JsonValue } from '@deepbuild/contracts';
import { checkPacks, type Canvas, type PackChecks } from './canvas.js';
import { shedStartup } from './settle.js';
import { syncPath } from './vfs.js';

type Obj = Record<string, unknown>;
const hash = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const ID = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
interface PackAsset {
  path: string; url: string; sha256: string; size: number;
  license: { id: string; terms: string; shareable: boolean; credit: string | null };
  upstream: { url: string; version: string; modified: string };
  title?: string; publisher?: string; edition?: string;
}
export const PUBLICATION_FIELDS = ['title', 'publisher', 'edition'] as const;
interface PackVersion {
  id: string; version: string; ref: string; digest: string; manifest: Obj; assets: PackAsset[];
  /** How many times the canvas core's pack check ran on this version, for a pack the release ships (#1720). */
  checks?: number;
}
const safe = (path: string) => path.length > 0 && !isAbsolute(path) && !path.includes('\\') && path.split('/').every((p) => p !== '..' && p !== '.' && p !== '');
const urlOf = (text: string) => { const u = new URL(text); if (u.protocol !== 'https:' || u.username || u.password || u.hash) throw Error(`asset URL ${text} must be https without credentials or a fragment`); return u; };

/** The owner of the packs a release ships (#1720): a document names one `deepbuild/<name>@<version>`. */
const FIRST_PARTY = 'deepbuild';
/** Reads only files inside the pack, resolving links first. Terms may name a bundled file or an https license. */
function local(from: string, path: string): Buffer {
  if (!safe(path)) throw Error(`pack path ${path} is not relative to the pack`);
  const file = realpathSync(join(from, path));
  const rel = relative(realpathSync(from), file);
  if (!safe(rel)) throw Error(`pack path ${path} leaves its folder`);
  return readFileSync(file);
}
/**
 * Reads a pack folder. The release's own packs name only their `name` and are read as `deepbuild/<name>` (#1720); no
 * other pack is installed under that owner, since the canvas core lists a `deepbuild/` pack as first-party.
 */
function readManifest(from: string, shipped: boolean): { id: string; version: string; manifest: Obj; assets: PackAsset[] } {
  const m: unknown = JSON.parse(readFileSync(join(from, 'pack.json'), 'utf8'));
  if (shipped && object(m) && m.id === undefined && typeof m.name === 'string') m.id = `${FIRST_PARTY}/${m.name}`;
  if (!object(m) || typeof m.id !== 'string' || !ID.test(m.id) || typeof m.version !== 'string' || !VERSION.test(m.version)) throw Error('pack.json must name owner/name and an exact version');
  if (!shipped && m.id.startsWith(`${FIRST_PARTY}/`)) throw Error(`${m.id}: the ${FIRST_PARTY} owner is the release's own; publish this pack under an owner of yours`);
  const assets: PackAsset[] = [];
  const paths = new Set<string>();
  if (m.assets !== undefined && !Array.isArray(m.assets)) throw Error(`${m.id}: assets must be a list`);
  for (const a of (m.assets ?? []) as unknown[]) {
    if (!object(a) || typeof a.path !== 'string' || !safe(a.path) || paths.has(a.path) || typeof a.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(a.sha256) || !Number.isSafeInteger(a.size) || Number(a.size) < 0) throw Error(`${m.id}: asset ${object(a) ? String(a.path) : ''} needs a unique relative path, sha256 and size`);
    paths.add(a.path);
    if (a.url === undefined) { a.hex = local(from, a.path); continue; }
    const l = a.license, u = a.upstream;
    if (typeof a.url !== 'string' || !object(l) || typeof l.id !== 'string' || !l.id || typeof l.terms !== 'string' || !l.terms || typeof l.shareable !== 'boolean' || (l.credit !== null && typeof l.credit !== 'string') || !object(u) || typeof u.url !== 'string' || typeof u.version !== 'string' || typeof u.modified !== 'string') throw Error(`${m.id}: ${a.path} needs its URL, license terms and pinned upstream`);
    for (const field of PUBLICATION_FIELDS) if (a[field] !== undefined && (typeof a[field] !== 'string' || !a[field])) throw Error(`${m.id}: ${a.path} names its ${field} as text, or leaves it out`);
    urlOf(a.url); urlOf(u.url);
    if (/^https:\/\//.test(l.terms)) urlOf(l.terms);
    else l.terms = local(from, l.terms).toString('utf8');
    assets.push(a as unknown as PackAsset);
  }
  // A score's sample library (#154: a pack with `samples`) under CC BY-SA, NC or GPL, its own or an asset's, is
  // refused here, at install, naming the license; any other pack's asset is refused when it is fetched.
  if (m.samples !== undefined) {
    const named = [typeof m.license === 'string' ? m.license : '', ...assets.map((a) => `${a.license.id}\n${/^https:\/\//.test(a.license.terms) ? '' : a.license.terms}`)];
    for (const text of named) {
      const denied = forbiddenLicense(text);
      if (denied) throw Error(`${m.id}: a sample library under ${denied} (${text.split('\n')[0]}) isn't installed: a score bundles CC0 or CC BY only`);
    }
  }
  if (object(m.recipes)) for (const [key, value] of Object.entries(m.recipes)) if (typeof value === 'string') m.recipes[key] = JSON.parse(local(from, value).toString('utf8')) as unknown;
  // #1493: a familiar-names pack's census, read in place of its file's name, as the canvas core reads it.
  if (typeof m.census === 'string') m.census = JSON.parse(local(from, m.census).toString('utf8')) as unknown;
  return { id: m.id, version: m.version, manifest: m, assets };
}

const HEX_CHUNK = 1 << 16;
function feed(digest: Hash, value: unknown): void {
  if (Buffer.isBuffer(value)) {
    digest.update('"');
    for (let at = 0; at < value.length; at += HEX_CHUNK) digest.update(value.subarray(at, at + HEX_CHUNK).toString('hex'));
    digest.update('"');
    return;
  }
  if (value === null || typeof value !== 'object') {
    digest.update(JSON.stringify(value));
    return;
  }
  const list = Array.isArray(value);
  const entries: [string | null, unknown][] = list ? value.map((item) => [null, item]) : Object.keys(value).sort().map((key) => [key, (value as Obj)[key]]);
  digest.update(list ? '[' : '{');
  entries.forEach(([key, item], i) => {
    if (i) digest.update(',');
    if (key !== null) digest.update(`${JSON.stringify(key)}:`);
    feed(digest, item);
  });
  digest.update(list ? ']' : '}');
}
const digestOf = (manifest: Obj): string => {
  const digest = createHash('sha256');
  feed(digest, manifest);
  return digest.digest('hex');
};

export function readPack(from: string, shipped = false): PackVersion {
  const { id, version, manifest, assets } = readManifest(from, shipped);
  const digest = digestOf(manifest);
  for (const a of (manifest.assets ?? []) as Obj[]) if (Buffer.isBuffer(a.hex)) a.hex = a.hex.toString('hex');
  return { id, version, ref: `${id}@${version}`, digest, manifest, assets };
}

/** The release's packs/ folder, beside the hub's code as in the checkout. */
const SHIPPED = fileURLToPath(new URL('../../../packs/', import.meta.url));
const READ_BEFORE_SHED = 1_000_000;

/** The packs the release ships: each folder of its packs/ that holds a pack.json, or why it can't be read. */
function releasePacks(): { folder: string; pack?: Pick<PackVersion, 'id' | 'version' | 'ref' | 'digest'> & { requires: unknown }; error?: string }[] {
  if (!existsSync(SHIPPED)) return [];
  let read = 0;
  const packs = readdirSync(SHIPPED).sort().filter((name) => existsSync(join(SHIPPED, name, 'pack.json'))).map((folder) => {
    if (read > READ_BEFORE_SHED) { shedStartup(); read = 0; }
    try {
      const { id, version, manifest } = readManifest(join(SHIPPED, folder), true);
      for (const a of (manifest.assets ?? []) as Obj[]) if (Buffer.isBuffer(a.hex)) read += a.hex.length;
      return { folder, pack: { id, version, ref: `${id}@${version}`, digest: digestOf(manifest), requires: manifest.requires } };
    } catch (error) { return { folder, error: error instanceof Error ? error.message : String(error) }; }
  });
  shedStartup();
  return packs;
}

/** A version the pack check refused (#1720), kept with its issues so it isn't checked again: `checks` counts the runs. */
function readable(file: string): PackVersion | undefined {
  try {
    const pack = JSON.parse(readFileSync(file, 'utf8')) as PackVersion;
    if (object(pack) && typeof pack.ref === 'string') return pack;
    throw Error('it names no ref');
  } catch (e) {
    process.stderr.write(`deep hub: ${file} doesn't read (${e instanceof Error ? e.message : String(e)}); safe mode leaves that pack out and as it is\n`);
    return undefined;
  }
}

interface Refusal { ref: string; digest: string; issues: unknown[]; checks: number }

function intact(pack: PackVersion): boolean {
  const m = pack.manifest;
  const fetched = Array.isArray(m.assets) ? m.assets.filter((a) => object(a) && a.url !== undefined) : [];
  return hash(canonicalize(m as JsonValue)) === pack.digest && pack.id === m.id && pack.version === m.version
    && pack.ref === `${pack.id}@${pack.version}` && hash(canonicalize(pack.assets as unknown as JsonValue)) === hash(canonicalize(fetched as JsonValue));
}

function save(file: string, value: unknown): void {
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  const fd = openSync(tmp, 'w');
  try { writeSync(fd, JSON.stringify(value)); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, file);
  syncPath(dirname(file));
}

/** Only a copy that passed the canvas pack check is registered. A republished version can't change its bytes. */
export class Packs {
  private readonly held = new Map<string, PackVersion>();
  private readonly folder: string;
  readonly checks: PackChecks;
  /** The release's packs, read, checked and installed once a process, as the canvas core starts (#1720). */
  private shipping?: ReturnType<typeof releasePacks>;
  private release?: Promise<Obj[]>;
  private checking = Promise.resolve();
  constructor(root: string, safe = false) {
    this.folder = join(root, 'packs');
    this.checks = { dir: join(this.folder, 'checked'), key: randomBytes(32).toString('hex') };
    mkdirSync(join(this.folder, 'refused'), { recursive: true });
    for (const name of readdirSync(this.folder)) if (name.endsWith('.json')) {
      const pack = safe ? readable(join(this.folder, name)) : JSON.parse(readFileSync(join(this.folder, name), 'utf8')) as PackVersion;
      if (pack && intact(pack)) this.held.set(pack.ref, pack);
      else if (pack) process.stderr.write(`deep hub: ${join(this.folder, name)} no longer holds the bytes its digest names, so ${String(pack.ref)} isn't installed\n`);
    }
  }
  private refusalFile(ref: string): string { return join(this.folder, 'refused', `${hash(ref)}.json`); }
  private refusal(ref: string): Refusal | undefined {
    const file = this.refusalFile(ref);
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Refusal : undefined;
  }
  private refuse(refusal: Refusal): void {
    save(this.refusalFile(refusal.ref), refusal);
  }
  /**
   * Each pack the release ships, as the store holds it: installed, refused with its issues, or not checked yet. Given
   * the canvas core, a version the store has no check of is checked once, by its pack check, and installed if it
   * passes, so a restart checks nothing again.
   */
  shipped(canvas?: Canvas, pins?: readonly unknown[]): Promise<Obj[]> {
    if (this.release) return this.release;
    if (!canvas) return this.ship();
    const checked = this.checking.then(() => this.ship(canvas, pins));
    this.checking = checked.then(() => {}, () => {});
    if (pins) return checked;
    const release: Promise<Obj[]> = this.release = checked.then((rows) => {
      if (rows.some((row) => row.state === 'not_checked') && this.release === release) delete this.release;
      return rows;
    });
    return release;
  }
  private async ship(canvas?: Canvas, pins?: readonly unknown[]): Promise<Obj[]> {
    const shipping = this.shipping ??= releasePacks();
    const versions = new Map(shipping.flatMap(({ pack }) => pack ? [[pack.ref, pack] as const] : []));
    const wanted = new Set(pins ? pins.filter((pin): pin is string => typeof pin === 'string') : versions.keys());
    const dependencies = new Set<string>();
    for (const ref of wanted) {
      const needs = versions.get(ref)?.requires;
      if (object(needs) && Array.isArray(needs.packs)) for (const dep of needs.packs) {
        if (typeof dep === 'string') { wanted.add(dep); dependencies.add(dep); }
      }
    }
    const rows: Obj[] = [];
    const fresh: { folder: string; pack: PackVersion }[] = [];
    for (const { folder, pack, error } of shipping) {
      if (pack && !wanted.has(pack.ref)) continue;
      if (!pack) { rows.push({ folder, state: 'refused', issues: [error] }); continue; }
      const row = { folder, pack: pack.id, version: pack.version };
      const held = this.held.get(pack.ref);
      const refused = this.refusal(pack.ref);
      if (held && held.digest !== pack.digest) rows.push({ ...row, state: 'refused', issues: [`${pack.ref} is installed with other bytes, and a published version never changes`] });
      else if (held) rows.push({ ...row, state: 'installed', issues: [], checks: held.checks ?? 0 });
      else if (refused?.digest === pack.digest) rows.push({ ...row, state: 'refused', issues: refused.issues, checks: refused.checks });
      else if (canvas) fresh.push({ folder, pack: readPack(join(SHIPPED, folder), true) });
      else rows.push({ ...row, state: 'not_checked', issues: [] });
    }
    if (!canvas || !fresh.length) return rows;
    const staged = fresh.map(({ folder, pack }) => ({ folder, pack, dir: this.stage(pack) }));
    let checked: Obj[];
    try {
      const inputs = staged.map(({ pack, dir }) => ({ id: pack.id, dir }));
      for (const ref of dependencies) {
        const held = this.held.get(ref);
        if (held) inputs.push({ id: held.id, dir: this.directory(held) });
      }
      checked = await checkPacks(canvas, inputs, this.checks);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return [...rows, ...fresh.map(({ folder, pack }) => ({ folder, pack: pack.id, version: pack.version, state: 'not_checked', issues: [why] }))];
    }
    for (const { folder, pack } of staged) {
      const got = checked.find((r) => r.pack === pack.id && r.version === pack.version);
      const state = got?.state === 'installed' ? 'installed' : 'refused';
      const issues = Array.isArray(got?.issues) ? got.issues : ['the canvas core gave this version no row'];
      // The store's own count: the runs the canvas core counted, added to an earlier refusal's.
      const checks = (this.refusal(pack.ref)?.checks ?? 0) + (typeof got?.checks === 'number' ? got.checks : 0);
      if (state === 'installed') this.admit({ ...pack, checks });
      else {
        this.refuse({ ref: pack.ref, digest: pack.digest, issues, checks });
        process.stderr.write(`deep hub: the release's pack ${pack.ref} failed its check and isn't installed: ${JSON.stringify(issues).slice(0, 600)}\n`);
      }
      rows.push({ folder, pack: pack.id, version: pack.version, state, issues, checks });
    }
    return rows;
  }
  get(ref: string): PackVersion | undefined { return this.held.get(ref); }
  named(id: string): boolean { return [...this.held.values()].some((p) => p.id === id); }
  all(): { id: string; dir: string }[] { return [...this.held.values()].map((p) => ({ id: p.id, dir: this.directory(p) })); }
  asset(ref: string, path: string): PackAsset | undefined { return this.held.get(ref)?.assets.find((a) => a.path === path); }
  byHash(refs: unknown, sha: string): { pack: string; asset: PackAsset } | undefined {
    for (const ref of Array.isArray(refs) ? refs : []) if (typeof ref === 'string') {
      const asset = this.held.get(ref)?.assets.find((a) => a.sha256 === sha);
      if (asset) return { pack: ref, asset };
    }
    return undefined;
  }
  owners(sha: string): string[] { return [...this.held.values()].filter((p) => p.assets.some((a) => a.sha256 === sha)).map((p) => p.ref); }
  /** Assets actually named by a document or a kind's inputs; merely installing a pack fetches none. */
  used(document: Obj): { pack: string; asset: PackAsset }[] {
    const hashes = new Set<string>();
    const visit = (v: unknown): void => {
      if (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)) hashes.add(v);
      else if (Array.isArray(v)) v.forEach(visit);
      else if (object(v)) Object.values(v).forEach(visit);
    };
    visit(document.assets);
    if (object(document.items)) for (const item of Object.values(document.items)) if (object(item)) { visit(item.params); visit(item.from); }
    const refs = Array.isArray(document.packs) ? document.packs : [];
    return refs.flatMap((ref) => typeof ref === 'string' ? (this.get(ref)?.assets ?? []).filter((a) => hashes.has(a.sha256)).map((asset) => ({ pack: ref, asset })) : []);
  }
  directory(pack: PackVersion): string { return join(this.folder, pack.digest); }
  stage(pack: PackVersion): string {
    const old = this.get(pack.ref);
    if (old && old.digest !== pack.digest) throw Error(`${pack.ref} is pinned to ${old.digest}; publish a new version`);
    const dir = this.directory(pack);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'pack.json'), JSON.stringify(pack.manifest));
    for (const a of (pack.manifest.assets ?? []) as Obj[]) if (typeof a.hex === 'string') {
      const file = join(dir, String(a.path));
      mkdirSync(join(file, '..'), { recursive: true });
      if (!existsSync(file)) writeFileSync(file, Buffer.from(a.hex, 'hex'));
    }
    return dir;
  }
  admit(pack: PackVersion): void {
    save(join(this.folder, `${hash(pack.ref)}.json`), pack);
    this.held.set(pack.ref, pack);
    rmSync(this.refusalFile(pack.ref), { force: true });
  }
}

/** Restrictive terms win over a permissive manifest ID, even after an authority answer or standing rule. */
export function forbiddenLicense(text: string): string | undefined {
  if (/\b(?:A?GPL|L?GPL)(?:v?\d|[-\s]|\b)|GNU\s+(?:Affero\s+|Lesser\s+)?General\s+Public\s+License/i.test(text)) return 'GPL';
  if (/\bNC\b|Non[ -]?Commercial/i.test(text)) return 'NC';
  if (/CC[ -]?BY[ -]?SA|Share[ -]?Alike|\/by-sa\//i.test(text)) return 'CC BY-SA';
  return undefined;
}
