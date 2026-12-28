import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { refusal, refusedItem, show, stored } from '../1731/helpers.ts';
import { CC0 } from '../1820/pack.ts';
import { addAsset, bytes, installOrBlock, LICENSE_TEXT, scopedWorld, sha, writePack, type Scoped } from '../1820/scope/world.ts';
import { doc } from '../1820-redraft-3525/helpers.ts';
import { fetchAfterOneYes, TWIN } from './helpers.ts';

interface Case { path: string; body: Buffer; text: string; names: RegExp; license: string }
const restrictive = (dir: string, first: number): Case[] => [
  { license: 'CC BY-SA', names: /CC[ -]?BY[ -]?SA/i, text: LICENSE_TEXT.sa },
  { license: 'NC', names: /\bNC\b|Non[ -]?Commercial/i, text: LICENSE_TEXT.nc },
  { license: 'GPL', names: /\bGPL\b|General Public License/i, text: LICENSE_TEXT.gpl },
].map((c, i) => ({ ...c, path: `${dir}/take-${first + i}.wav`, body: bytes(`5390-${dir}-${first + i}`, 1500 + i) }));
const fileText = (c: Case) => (TWIN === 'license-file-unread' ? LICENSE_TEXT.cc0 : c.text);

const SERVED = 'acme/foley';
const SHIPPED = 'acme/ambience';
const VERSION = '1.0.0';
const at = (pack: string) => `${pack}@${VERSION}`;
const servedCases = restrictive('foley', 1);
const servedControl = { path: 'foley/take-4.wav', body: bytes('5390-foley-4', 1600) };
const shippedCases = restrictive('ambience', 5);
const shippedControl = { path: 'ambience/take-8.wav', body: bytes('5390-ambience-8', 1700) };

let w: Scoped;

function writePackWithLicenseFiles(dir: string, entries: { path: string; body: Buffer; text: string }[]): string {
  mkdirSync(dir, { recursive: true });
  const url = (path: string) => `https://${w.srv.host}/${at(SHIPPED)}/${path}`;
  entries.forEach((e, i) => writeFileSync(join(dir, `LICENSE-${i}.txt`), e.text));
  writeFileSync(join(dir, 'pack.json'), `${JSON.stringify({
    id: SHIPPED, name: SHIPPED.split('/')[1], version: VERSION, license: 'MIT', description: 'Pack with its license files in its folder.', requires: { core: '>=0.0.0', modules: {} },
    assets: entries.map((e, i) => ({ path: e.path, url: url(e.path), sha256: sha(e.body), size: e.body.length, license: { ...CC0, terms: `LICENSE-${i}.txt` }, upstream: { url: url(e.path), version: VERSION, modified: '2026-01-01T00:00:00Z' } })),
  }, null, 2)}\n`);
  return dir;
}

beforeAll(async () => {
  w = await scopedWorld();
  const served = [...servedCases.map((c) => ({ ...c, text: fileText(c) })), { ...servedControl, text: LICENSE_TEXT.cc0 }];
  served.forEach((e, i) => addAsset(w.srv, SERVED, VERSION, { path: e.path, body: e.body, license: CC0, licenseText: e.text }, `file-${i}`));
  await installOrBlock(w, writePack(join(w.tmp, 'foley'), w.srv, SERVED, VERSION, served.map((e, i) => ({ a: { path: e.path, body: e.body, license: CC0, licenseText: e.text }, tag: `file-${i}` }))));
  const shipped = [...shippedCases.map((c) => ({ ...c, text: fileText(c) })), { ...shippedControl, text: LICENSE_TEXT.cc0 }];
  for (const e of shipped) w.srv.routes.set(`/${at(SHIPPED)}/${e.path}`, { body: e.body });
  await installOrBlock(w, writePackWithLicenseFiles(join(w.tmp, 'ambience'), shipped));
}, 600_000);

async function expectRefusedBeforeUse(pack: string, c: Case): Promise<void> {
  const scene = `${c.path} of ${at(pack)}, listed CC0 but whose license file reads ${c.license}`;
  const outcome = await fetchAfterOneYes(w, { op: 'fetch', pack: at(pack), asset: c.path });
  const words = refusal(outcome);
  expect(words, `${scene}, was not refused: ${outcome.text.slice(0, 800)}`).toBeDefined();
  expect(words, `${scene}, was refused without naming ${c.license}`).toMatch(c.names);
  expect(await stored(w, sha(c.body)), `${scene}, is in the store`).toBeUndefined();
  const used = await show(w, doc('take', sha(c.body), at(pack)));
  const said = JSON.stringify(used.reply ?? used.ran.stdout).slice(0, 1200);
  expect(refusedItem(used.reply, 'take'), `a document naming ${scene}, was not refused: ${said}`).toBe(true);
  expect(said, `a document naming ${scene}, was refused without naming ${c.license}`).toMatch(c.names);
}

async function expectFetched(pack: string, path: string, body: Buffer): Promise<void> {
  const outcome = await fetchAfterOneYes(w, { op: 'fetch', pack: at(pack), asset: path });
  expect(outcome.value.status, `${path} of ${at(pack)}, whose license file reads CC0: ${outcome.text.slice(0, 800)}`).toBe('fetched');
  expect(outcome.value.asset?.sha256).toBe(sha(body));
}

describe('#1820.a489b5cd An asset whose license file reads CC BY-SA, NC or GPL is refused before use, naming its license', () => {
  it('license files served at their terms url read CC BY-SA, NC and GPL under a CC0 listing: each fetch is refused naming the license, nothing is stored, and a document naming the asset is refused naming it; a CC0 file is fetched', async () => {
    for (const c of servedCases) await expectRefusedBeforeUse(SERVED, c);
    await expectFetched(SERVED, servedControl.path, servedControl.body);
  }, 600_000);

  it('license files shipped in the pack folder read CC BY-SA, NC and GPL under a CC0 listing: each fetch is refused naming the license, nothing is stored, and a document naming the asset is refused naming it; a CC0 file is fetched', async () => {
    for (const c of shippedCases) await expectRefusedBeforeUse(SHIPPED, c);
    await expectFetched(SHIPPED, shippedControl.path, shippedControl.body);
  }, 600_000);
});
