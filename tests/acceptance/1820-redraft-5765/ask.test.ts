import { beforeAll, describe, expect, it } from 'vitest';
import { shown, sleep, yes } from '../1731/helpers.ts';
import { sha256 } from '../1820/pack.ts';
import { scopedWorld, type Scoped } from '../1820/scope/world.ts';
import { job, until } from '../1820-redraft-3525/helpers.ts';
import { askLines, deep, listedAsset, markRecord, packArgs, raisedNaming, requestsTo, servePack, type Served } from './helpers.ts';

const SETTLE_MS = 8000;
const CHIMES: Served = { pack: 'acme/chimes', version: '1.0.0', asset: listedAsset('chimes/held.wav', 2200) };
const BELLS: Served = { pack: 'acme/bells', version: '1.0.0', asset: listedAsset('bells/ruled.wav', 2300) };
const DRUMS: Served = { pack: 'acme/drums', version: '1.0.0', asset: listedAsset('drums/other.wav', 2400) };

let w: Scoped;

beforeAll(async () => {
  w = await scopedWorld();
  for (const p of [CHIMES, BELLS, DRUMS]) await servePack(w, p);
}, 600_000);

describe("#1820.09114f60 With no network, a document that uses an unfetched asset is BLOCKED with one unblock ask, never PASS, and no fetch starts without an answered ask or a standing rule; a planted hub that fetches under another pack's standing rule fails, naming the pack", () => {
  it('no fetch starts without an answered ask: left unanswered, no request reaches the server', async () => {
    const path = CHIMES.asset.path;
    const mark = await markRecord(w, `the fetch of ${path}`);
    const first = await job(w, packArgs(CHIMES));
    await sleep(SETTLE_MS);
    const again = await job(w, packArgs(CHIMES));
    const raised = await raisedNaming(w, mark, CHIMES.pack);

    expect(requestsTo(w, mark, CHIMES).map((r) => `${r.method} ${r.path}`), `${path} of ${CHIMES.pack} was requested while its ask was unanswered (asks: ${askLines(raised)})`).toEqual([]);
    expect([first.value.status, again.value.status], `${path} with its ask unanswered: ${first.text.slice(0, 400)} / ${again.text.slice(0, 400)}`).toEqual(['held', 'held']);
    expect(raised.map((a) => a.kind), `the asks naming ${CHIMES.pack}: ${askLines(raised)}`).toEqual(['authority']);

    expect((await yes(w, raised[0]!)).code, `your yes to ${raised[0]!.handle}`).toBe(0);
    const done = await until(w, packArgs(CHIMES));
    expect(done.value.status, `${path} after your yes: ${done.text.slice(0, 600)}`).toBe('fetched');
    expect(requestsTo(w, mark, CHIMES).length, `${path} was fetched after your yes with no request to its url`).toBeGreaterThan(0);
  }, 600_000);

  it('a standing rule for one pack lets that pack fetch with no ask, and covers no other pack: the other holds on its own ask, naming it, with no request', async () => {
    const rule = await deep(w, ['pack', 'rule', BELLS.pack, 'CC0-1.0']);
    expect(rule.code, `deep pack rule ${BELLS.pack} CC0-1.0: ${shown(rule)}`).toBe(0);
    const mark = await markRecord(w, `the fetches of ${BELLS.asset.path} and ${DRUMS.asset.path}`);

    const ruled = await until(w, packArgs(BELLS));
    expect(ruled.value.status, `${BELLS.asset.path} of ${BELLS.pack}, under ${BELLS.pack}'s standing rule: ${ruled.text.slice(0, 600)}`).toBe('fetched');
    expect(ruled.value.asset?.sha256, `${BELLS.asset.path}'s stored hash`).toBe(sha256(BELLS.asset.listed));
    const bellsAsks = await raisedNaming(w, mark, BELLS.pack);
    expect(bellsAsks, `${BELLS.pack}'s fetch under its own standing rule raised asks: ${askLines(bellsAsks)}`).toEqual([]);

    const other = await job(w, packArgs(DRUMS));
    await sleep(SETTLE_MS);
    const raised = await raisedNaming(w, mark, DRUMS.pack);
    expect(requestsTo(w, mark, DRUMS).map((r) => `${r.method} ${r.path}`), `${DRUMS.pack} was fetched under ${BELLS.pack}'s standing rule with no answered ask`).toEqual([]);
    expect(other.value.status, `${DRUMS.asset.path} of ${DRUMS.pack}, which no standing rule covers: ${other.text.slice(0, 600)}`).toBe('held');
    expect(raised.map((a) => a.kind), `the asks naming ${DRUMS.pack}: ${askLines(raised)}`).toEqual(['authority']);
  }, 600_000);
});
