import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { meshVolume, readGlb, sha256, type Line } from './cad.ts';
import { KIND, OCCT, USD, brief, install, job, lastPos, ok, outputsOf, processesSince, statusOf, stored, type Run, type World } from './helpers.ts';

export interface Pin { repo: string | null; commit: string | null; path: string | null; sha256: string | null; license?: string | null }
export type Pins = Record<string, Pin>;
const PINS = fileURLToPath(new URL('./fixtures/pins.json', import.meta.url));
export const pins = (): Record<string, Line> => JSON.parse(readFileSync(PINS, 'utf8')) as Record<string, Line>;
const CACHE = join(homedir(), '.cache', 'deepbuild-acceptance', '470');

export function pinGap(name: string, p: Pin | undefined): string {
  const missing = (['repo', 'commit', 'path', 'sha256'] as const).filter((k) => !p?.[k]);
  return missing.length ? `BLOCKED: the fixture ${name} has no pinned ${missing.join(', ')} in tests/acceptance/470/fixtures/pins.json; ask: which file, at which commit, with which SHA-256; this is not a pass` : '';
}

export async function fetchPinned(name: string, p: Pin): Promise<Buffer> {
  ok(pinGap(name, p), `the fixture ${name} is pinned`);
  const at = join(CACHE, p.sha256!);
  if (existsSync(at)) {
    const bytes = readFileSync(at);
    ok(sha256(bytes) === p.sha256 ? '' : `BLOCKED: the cached ${name} at ${at} isn't ${p.sha256}; this is not a pass`, `the cached ${name} matches its hash`);
    return bytes;
  }
  const url = `https://raw.githubusercontent.com/${p.repo}/${p.commit}/${p.path}`;
  const res = await fetch(url).catch((e: unknown) => ({ ok: false, status: String(e) }) as const);
  ok(res.ok ? '' : `BLOCKED: fetching ${name} from ${url} gave ${String(res.status)}; this is not a pass`, `${name} is fetched`);
  const bytes = Buffer.from(await (res as Response).arrayBuffer());
  ok(sha256(bytes) === p.sha256 ? '' : `BLOCKED: ${name} from ${url} hashes ${sha256(bytes)}, not the pinned ${p.sha256}; this is not a pass`, `${name} matches its pin`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(at, bytes);
  return bytes;
}

const PACKAGE_ENV: Record<string, string> = { [OCCT]: 'DEEP_470_PACKAGE_OCCT', [USD]: 'DEEP_470_PACKAGE_USD_BREP' };
export async function installReal(w: World, tool: string): Promise<void> {
  const env = PACKAGE_ENV[tool]!;
  const folder = process.env[env];
  ok(folder && existsSync(folder) ? '' : `BLOCKED: ${tool} isn't installed here; ask: install the package that registers ${tool} for ${KIND} and name its folder in ${env}; this is not a pass`, `${tool} is at hand`);
  const ran = await install(w, folder!);
  ok(ran.code === 0 ? '' : `BLOCKED: deep install ${folder} refused: exit ${ran.code} ${ran.stderr.slice(-800)}; this is not a pass`, `${tool} joins ${KIND}`);
}

export function onReferenceMac(): void {
  ok(process.platform === 'darwin' && process.arch === 'arm64' ? '' : `BLOCKED: this reading needs the reference Mac, and this is ${process.platform} ${process.arch}; ask: run this file on the reference Mac; this is not a pass`, 'on the reference Mac');
}
export function onLinux(): void {
  ok(process.platform === 'linux' ? '' : `BLOCKED: this reading needs Linux, and this is ${process.platform}; this is not a pass`, 'on Linux');
}

export async function runFile(w: World, tool: string, name: string, bytes: Buffer, params: Line): Promise<Run & { ms: number }> {
  const path = join(w.tmp, name.replace(/[^\w.-]/g, '_'));
  writeFileSync(path, bytes);
  const before = await lastPos(w);
  const t0 = performance.now();
  const outcome = await job(w, { op: 'run', kind: KIND, tool, params: JSON.stringify(params), inputs: [{ name: 'file', sha256: null, path }] });
  const ms = performance.now() - t0;
  return { outcome, started: await processesSince(w, before), ms };
}

export interface Measured { report: Line; parts: { id: string; meshVolume: number; exact: Line; error: Line }[] }
export function measured(w: World, r: Run): Measured {
  ok(statusOf(r.outcome) === 'done' ? '' : `the job isn't done: ${brief(r)}`, 'the job is done');
  const out = outputsOf(r.outcome);
  const mesh = stored(w, out.mesh ?? '');
  const report = stored(w, out.report ?? '');
  ok(mesh && report ? '' : `the mesh or report isn't in the evidence store: ${JSON.stringify(out)}`, 'the outputs are stored');
  const rep = JSON.parse(report!.toString('utf8')) as Line;
  const glb = readGlb(mesh!);
  const byName = new Map(glb.nodes.filter((n) => n.mesh !== undefined).map((n) => [n.name, glb.meshes[n.mesh!]!]));
  return {
    report: rep,
    parts: (rep.parts as Line[]).map((p) => ({
      id: String(p.id), exact: p.exact as Line, error: p.error as Line,
      meshVolume: (byName.get(String(p.id))?.primitives ?? []).reduce((s, prim) => s + meshVolume(prim), 0),
    })),
  };
}

export const USD_BREP_FIXTURES = ['usd-brep box', 'usd-brep plate with a hole', 'usd-brep cylinder seam', 'usd-brep sphere seam', 'usd-brep torus seam'];

export async function fixtureRuns(w: World, tool: string, names: string[]): Promise<{ name: string; m: Measured }[]> {
  const all = pins();
  const runs: { name: string; m: Measured }[] = [];
  for (const name of names) {
    const pin = all[name] as Pin & { from: string };
    const bytes = await fetchPinned(name, pin);
    const r = await runFile(w, tool, `${name}.${pin.from}`, bytes, { from: pin.from, error: 0.001 });
    runs.push({ name, m: measured(w, r) });
  }
  return runs;
}

export function boundFailures(m: Measured, what: string): string[] {
  const failures: string[] = [];
  for (const p of m.parts) {
    if (!(Number(p.error?.measured) <= Number(p.error?.target))) failures.push(`${what} ${p.id}: error.measured ${p.error?.measured} isn't within its target ${p.error?.target}`);
    const bound = Number(p.exact.accuracy) * Math.abs(Number(p.exact.volume)) + Number(p.error?.measured) * Number(p.exact.area);
    const off = Math.abs(p.meshVolume - Number(p.exact.volume));
    if (!(off <= bound)) failures.push(`${what} ${p.id}: mesh volume ${p.meshVolume} is ${off} off exact.volume ${p.exact.volume}, past ${bound}`);
    if (Number(p.exact.accuracy) > 1e-6) failures.push(`${what} ${p.id}: exact.accuracy ${p.exact.accuracy} is coarser than 1e-6`);
  }
  return failures;
}
