import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { asks, blocked, refusedItem, show, stored, yes, type Line, type Outcome } from '../1731/helpers.ts';
import { exportStill, pictureDoc, said } from '../1820/export-redraft/world.ts';
import { BLUE, isRed, mean, RED } from '../1820/export-redraft/png.ts';
import { CC0 } from '../1820/pack.ts';
import { addAsset, installOrBlock, LICENSE_TEXT, scopedWorld, sha, writePack, type Scoped } from '../1820/scope/world.ts';
import { doc, job, until } from '../1820-redraft-3525/helpers.ts';

type Twin = 'fetch-ignores-version' | 'store-keeps-nothing' | undefined;
const TWIN = process.env.PLANT_4723 as Twin;
if (TWIN !== undefined && TWIN !== 'fetch-ignores-version' && TWIN !== 'store-keeps-nothing') throw Error(`PLANT_4723=${String(TWIN)} names no twin`);

const PACK = 'acme/tiles';
const V1 = '1.0.0';
const V2 = '2.0.0';
const NEVER = '9.9.9';
const PATH = 't/tile.png';
const ONE = RED(8);
const TWO = BLUE(8);
const listed = (body: Buffer) => ({ path: PATH, body, license: CC0, licenseText: LICENSE_TEXT.cc0 });
const at = (version: string) => `${PACK}@${version}`;
const routeOf = (version: string) => `/${at(version)}/${PATH}`;

let w: Scoped;
let firstExport: Buffer | undefined;

beforeAll(async () => {
  w = await scopedWorld();
  addAsset(w.srv, PACK, V1, listed(ONE), 'tiles1');
  addAsset(w.srv, PACK, V2, listed(TWO), 'tiles2');
  await installOrBlock(w, writePack(join(w.tmp, 'tiles1'), w.srv, PACK, V1, [{ a: listed(ONE), tag: 'tiles1' }]));
  await installOrBlock(w, writePack(join(w.tmp, 'tiles2'), w.srv, PACK, V2, [{ a: listed(TWO), tag: 'tiles2' }]));
}, 600_000);

function fetchArgsFor(version: string): Line {
  return { op: 'fetch', pack: at(TWIN === 'fetch-ignores-version' ? V1 : version), asset: PATH };
}

async function fetchAfterOneYes(version: string): Promise<{ outcome: Outcome; asked: string[] }> {
  const before = (await asks(w)).length;
  const first = await job(w, fetchArgsFor(version));
  const raised = (await asks(w)).slice(before);
  const authority = raised.filter((a) => a.kind === 'authority');
  if (first.value.status === 'held' && authority.length === 1) expect((await yes(w, authority[0]!)).code).toBe(0);
  const outcome = first.value.status === 'held' ? await until(w, fetchArgsFor(version)) : first;
  return { outcome, asked: raised.map((a) => a.kind) };
}

function forgetStoredBytes(digest: string): void {
  const file = join(w.home, '.deepbuild', 'evidence', digest.slice(0, 2), digest.slice(2));
  if (!existsSync(file)) throw Error(`twin store-keeps-nothing found no kept file for ${digest}`);
  rmSync(file);
}

const assetsOf = (reply: Line | undefined): Line[] => (Array.isArray(reply?.assets) ? (reply!.assets as Line[]) : []);
const colorOf = (png: Buffer | undefined) => (png ? mean(png) : 'no PNG written');

describe('#1820 scope 4: a document names pack@version, so a re-export uses the same bytes (with #1820.34edde87 cached reuse and #1820.09114f60 offline)', () => {
  it('two versions list one path with different bytes: each fetch lands by its own sha256, and a document is bound to the version it names', async () => {
    const mark = w.srv.log.length;
    const one = await fetchAfterOneYes(V1);
    const two = await fetchAfterOneYes(V2);
    expect(one.outcome.value.status, one.outcome.text).toBe('fetched');
    expect(two.outcome.value.status, two.outcome.text).toBe('fetched');
    expect(one.outcome.value.asset?.sha256, `${at(V1)}'s fetch landed under another sha256`).toBe(sha(ONE));
    expect(two.outcome.value.asset?.sha256, `${at(V2)}'s fetch landed under another sha256 than its own listed one`).toBe(sha(TWO));
    expect(one.asked, `v1's first fetch: ${one.outcome.text}`).toEqual(['authority']);
    expect(two.asked, `v2's first fetch: ${two.outcome.text}`).toEqual(['authority']);
    expect(one.outcome.value.asset?.pack).toBe(at(V1));
    expect(two.outcome.value.asset?.pack).toBe(at(V2));
    expect(await stored(w, sha(ONE)), `the store holds no ${sha(ONE)}`).toBeDefined();
    expect(await stored(w, sha(TWO)), `the store holds no ${sha(TWO)}`).toBeDefined();
    const requested = w.srv.since(mark).map((r) => r.path);
    expect(requested.filter((p) => p === routeOf(V1)).length, JSON.stringify(requested)).toBe(1);
    expect(requested.filter((p) => p === routeOf(V2)).length, JSON.stringify(requested)).toBe(1);

    const named = await show(w, doc('tile', sha(ONE), at(V1)));
    expect(named.reply?.outcome, JSON.stringify(named.reply).slice(0, 800)).toBe('presented');
    expect(assetsOf(named.reply).map((a) => [a.item, a.asset, a.pack]), 'the document naming v1 does not use v1\'s bytes').toEqual([['tile', sha(ONE), at(V1)]]);

    const crossed = await show(w, doc('tile', sha(TWO), at(V1)));
    expect(refusedItem(crossed.reply, 'tile'), `v2's bytes were accepted as ${at(V1)}'s asset: ${JSON.stringify(crossed.reply).slice(0, 800)}`).toBe(true);
    expect(assetsOf(crossed.reply), `v2's bytes were accepted as ${at(V1)}'s asset`).toEqual([]);

    const absent = await show(w, doc('tile', sha(ONE), at(NEVER)));
    expect(refusedItem(absent.reply, 'tile'), `${at(NEVER)}, never installed, was stood in for: ${JSON.stringify(absent.reply).slice(0, 800)}`).toBe(true);
    expect(assetsOf(absent.reply), `${at(NEVER)}, never installed, was stood in for by another version`).toEqual([]);

    const still = await exportStill(w, pictureDoc(at(V1), sha(ONE)));
    expect(still.code, said(still)).toBe(0);
    const color = colorOf(still.png);
    expect(typeof color === 'string' ? color : isRed(color), `the export of ${at(V1)} did not draw v1's red: ${JSON.stringify(color)}`).toBe(true);
    firstExport = still.png;
  }, 600_000);

  it('a re-export with the network gone, and the upstream bytes changed, uses the same bytes: no request, no ask, no BLOCKED', async () => {
    expect(firstExport, 'the first test made no export of v1').toBeDefined();
    if (TWIN === 'store-keeps-nothing') forgetStoredBytes(sha(ONE));
    w.srv.routes.set(routeOf(V1), { body: TWO });
    const mark = w.srv.log.length;
    const asked = (await asks(w)).length;

    const shown = await show(w, doc('tile', sha(ONE), at(V1)));
    await w.srv.close();
    const again = await exportStill(w, pictureDoc(at(V1), sha(ONE)));
    const fetched = await job(w, fetchArgsFor(V1));

    const raised = (await asks(w)).slice(asked);
    expect(raised.map((a) => `${a.kind}: ${a.text.slice(0, 200)}`), 'a re-use of v1 raised an ask').toEqual([]);
    expect(w.srv.since(mark).map((r) => r.path), 'a re-use of v1 went to the upstream').toEqual([]);

    const shownText = JSON.stringify(shown.reply);
    expect(/\bBLOCKED\b/.test(shownText), `deep show of the v1 document read BLOCKED: ${shownText.slice(0, 800)}`).toBe(false);
    expect(shown.reply?.outcome, shownText.slice(0, 800)).toBe('presented');
    expect(assetsOf(shown.reply).map((a) => [a.item, a.asset, a.pack])).toEqual([['tile', sha(ONE), at(V1)]]);

    expect(/\bBLOCKED\b/.test(`${again.stdout}${again.stderr}`), `the re-export read BLOCKED: ${said(again)}`).toBe(false);
    expect(again.code, said(again)).toBe(0);
    expect(again.png?.equals(firstExport!), `the re-export of ${at(V1)} differs from its first export: ${said(again)}`).toBe(true);

    expect(blocked(fetched), `the fetch of ${at(V1)} again read BLOCKED: ${fetched.text}`).toBe(false);
    expect(fetched.value.status, fetched.text).toBe('fetched');
    expect(fetched.value.asset?.sha256, `${at(V1)} now names other bytes`).toBe(sha(ONE));
  }, 600_000);
});
