import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { asks, job, newAsks, show, stored, until, yes, type Line, type Outcome } from '../1820-redraft-3525/helpers.ts';
import { CC0 } from '../1820/pack.ts';
import { addAsset, bytes, installOrBlock, LICENSE_TEXT, scopedWorld, sha, writePack, type Listed, type Scoped } from '../1820/scope/world.ts';

export { asks, job, sha, type Line, type Outcome, type Scoped };

export type Plant = 'version-blind' | 'keeps-nothing';
export const plant = (): Plant | undefined => {
  const named = process.env.PLANT_4723;
  if (named === undefined || named === '') return undefined;
  if (named !== 'version-blind' && named !== 'keeps-nothing') throw Error(`PLANT_4723=${named} names no planted program`);
  return named;
};

export const PACK = 'acme/reuse';
export const V1 = '1.0.0';
export const V2 = '1.1.0';
export const NEVER = '9.9.9';
export const PATH = 'r/a.bin';
export const ITEM = 'prop';
const listed = (seed: string): Listed => ({ path: PATH, body: bytes(seed, 2000), license: CC0, licenseText: LICENSE_TEXT.cc0 });
export const ONE = listed('reuse-1.0.0');
export const TWO = listed('reuse-1.1.0');
export const MOVED = bytes('reuse-upstream-moved', 2000);
export const at = (version: string) => `${PACK}@${version}`;

const installed = new Map<string, string>();

export async function twoVersionWorld(): Promise<Scoped> {
  const w = await scopedWorld();
  for (const [version, a] of [[V1, ONE], [V2, TWO]] as const) {
    addAsset(w.srv, PACK, version, a, `reuse-${version}`);
    await installOrBlock(w, writePack(join(w.tmp, `pack-${version}`), w.srv, PACK, version, [{ a, tag: `reuse-${version}` }]));
    installed.set(sha(a.body), version);
  }
  return w;
}

export interface FirstFetch { held: Outcome; asked: number; done: Outcome }
export async function fetchAfterOneYes(w: Scoped, version: string): Promise<FirstFetch> {
  const args: Line = { op: 'fetch', pack: at(version), asset: PATH };
  const before = (await asks(w)).length;
  const held = await job(w, args);
  const raised = held.value.status === 'held' ? await newAsks(w, before, 'authority') : [];
  if (raised.length === 1) await yes(w, raised[0]!);
  const done = raised.length === 1 ? await until(w, args) : held;
  if (plant() === 'keeps-nothing') forget(w, sha(version === V1 ? ONE.body : TWO.body));
  return { held, asked: (await asks(w)).length - before, done };
}

const storeFile = (w: Scoped, hash: string) => join(w.hub.root, 'evidence', hash.slice(0, 2), hash.slice(2));
function forget(w: Scoped, hash: string): void {
  rmSync(storeFile(w, hash), { force: true });
}
export async function keptBytes(w: Scoped, hash: string): Promise<{ entry: Line | undefined; hashed: string | undefined }> {
  const file = storeFile(w, hash);
  return { entry: await stored(w, hash), hashed: existsSync(file) ? sha(readFileSync(file)) : undefined };
}

export function packDoc(version: string, hash: string): Line {
  const named = plant() === 'version-blind' ? installed.get(hash) ?? version : version;
  return { format: 1, profile: 'scene', title: 'Pack asset reuse', description: 'One prop naming a pack asset by its sha256.', size: [320, 200], packs: [at(named)],
    items: { [ITEM]: { id: ITEM, kind: 'asset.game@1', name: ITEM, from: { asset: hash }, budget: 'small_prop' } } };
}

export interface Checked { code: number | null; reply: Line | undefined; said: string; assets: Line[] }
export async function check(w: Scoped, version: string, hash: string): Promise<Checked> {
  if (plant() === 'keeps-nothing') forget(w, hash);
  const { ran, reply } = await show(w, packDoc(version, hash));
  const assets = Array.isArray(reply?.assets) ? (reply.assets as Line[]) : [];
  return { code: ran.code, reply, assets, said: `exit ${ran.code}, outcome ${String(reply?.outcome)}, result ${String(reply?.result)}, code ${String(reply?.code)}, issues ${JSON.stringify(reply?.issues ?? []).slice(0, 500)}, assets ${JSON.stringify(assets).slice(0, 700)},stderr ${JSON.stringify(ran.stderr.slice(-300))}` };
}
export const blockedWord = (c: Checked) => /\bBLOCKED\b/.test(JSON.stringify(c.reply ?? {}));
export const accepted = (c: Checked) => c.reply?.outcome === 'presented' && !['FAIL', 'INVALID', 'BLOCKED'].includes(String(c.reply.result)) && !blockedWord(c)
  && !((c.reply.issues as Line[] | undefined) ?? []).some((i) => i.severity === 'error');
export const boundTo = (c: Checked, hash: string) => c.assets.filter((a) => a.item === ITEM && a.asset === hash).map((a) => String(a.pack ?? a.library ?? ''));
