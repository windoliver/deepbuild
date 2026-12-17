import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { canonicalize } from '@deepbuild/contracts';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { approvalOf, openExtensionHost, openTrust, packageDigest, type Approval, type ExtensionHost } from '../src/index.js';
import { cleanup, closing, pkgOf, temp } from './package.js';

afterAll(cleanup);

const EMPTY = 'export default function (_deep: unknown): void {}\n';
const manifestAt = (folder: string): Record<string, unknown> => JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
const approved = (folder: string): Approval => approvalOf(manifestAt(folder), packageDigest(folder));

async function opened(): Promise<{ h: ExtensionHost; keys(): Record<string, string>; project(pack: string): Promise<string> }> {
  const dir = temp();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const home = join(dir, 'home');
  mkdirSync(home);
  const trust = await openTrust({ record, now: Date.now });
  const h = await openExtensionHost({ record, asks, supervisor, trust, home, now: Date.now, release: [] });
  closing.push(h);
  await h.ready();
  return {
    h,
    keys: () => { const file = join(home, 'extensions', 'keys.json'); return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Record<string, string> : {}; },
    project: async (pack) => {
      const folder = temp();
      mkdirSync(join(folder, '.deepbuild'));
      mkdirSync(join(folder, 'pack'));
      for (const file of ['deepbuild.json', 'index.ts']) writeFileSync(join(folder, 'pack', file), readFileSync(join(pack, file)));
      writeFileSync(join(folder, '.deepbuild', 'packs.json'), JSON.stringify({ packs: ['pack'] }));
      await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, folder, true);
      return folder;
    },
  };
}
function signed(id: string, version: string): { folder: string; key: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const key = `ed25519:${publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex')}`;
  const folder = pkgOf(id, EMPTY, { version, publisher_key: key });
  const m = manifestAt(folder);
  const signature = sign(null, canonicalize({ id, version, digest: m.digest, publisher_key: key } as never), privateKey).toString('hex');
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify({ ...m, signature }));
  return { folder, key };
}
const ids = async (h: ExtensionHost): Promise<string[]> => (await h.installed()).map((p) => p.id).sort();
const holds = async (h: ExtensionHost, kind: string): Promise<boolean> => h.install({ from: pkgOf('acme/rival', EMPTY, { checks: [kind] }), builtBy: null }).then(() => false, (e: Error) => e.message.includes(`${kind}, which acme/holder holds`));

describe('#4477 what a package takes over needs your approval of exactly that', () => {
  it.each([
    ['an installed package', ['acme/holder']],
    ['a check kind another package holds', ['acme.probe']],
    ['the wiki index', ['index@1']],
    ['a check kind DeepBuild ships', ['command']],
  ])('a trusted project\'s pack that replaces %s is refused when you enter the project, and the holder keeps it', async (_, replaces) => {
    const { h, project } = await opened();
    await h.install({ from: pkgOf('acme/holder', EMPTY, { checks: ['acme.probe'] }), builtBy: null });
    const folder = await project(pkgOf('acme/taker', EMPTY, { replaces }));
    await expect(h.enterProject(folder)).rejects.toThrow(`replaces ${replaces[0]}, and you haven't approved that`);
    expect(await ids(h)).toEqual(['acme/holder']);
    expect(await holds(h, 'acme.probe')).toBe(true);
  }, 60_000);

  it('an agent-built package replaces an installed one only with an approval of its exact digest and replaced list', async () => {
    const { h } = await opened();
    await h.install({ from: pkgOf('acme/holder', EMPTY), builtBy: null });
    const from = pkgOf('acme/taker', EMPTY, { replaces: ['acme/holder'] });
    const asked = approved(from);
    const refused = (approval?: Approval): Promise<string> => h.install({ from, builtBy: 'session:S1', ...(approval ? { approval } : {}) }).then(() => 'installed', (e: Error) => e.message);
    expect(await refused()).toContain('replaces acme/holder, and you haven\'t approved that');
    expect(await refused({ ...asked, replaces: [] })).toContain('isn\'t what you approved');
    expect(await refused({ ...asked, id: 'acme/nice' })).toContain('isn\'t what you approved');
    expect(await refused({ ...asked, access: ['files'] })).toContain('isn\'t what you approved');
    expect(await refused({ ...asked, digest: `d1:${'0'.repeat(64)}` })).toContain('changed since you confirmed it');
    expect(await ids(h)).toEqual(['acme/holder']);
    expect(await refused(asked)).toBe('installed');
    expect(await ids(h)).toEqual(['acme/taker']);
  }, 60_000);

  it('a publisher key is trusted only by an install you approved; until then updates are held to the installed version\'s key', async () => {
    const { h, keys } = await opened();
    const first = signed('acme/signed', '1.0.0');
    const other = signed('acme/signed', '1.1.0');
    await h.install({ from: first.folder, builtBy: null });
    expect(keys()).toEqual({});
    await expect(h.install({ from: other.folder, builtBy: null, approval: approved(other.folder) })).rejects.toThrow(`not ${first.key}`);
    expect(keys()).toEqual({});
    await h.install({ from: first.folder, builtBy: null, approval: approved(first.folder) });
    expect(keys()).toEqual({ 'acme/signed': first.key });
  }, 60_000);
});
