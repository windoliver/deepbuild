import { describe, expect, it } from 'vitest';
import { credentialFailures, strayFailures } from '../549/helpers.ts';
import { arenaPiece, tokenOf } from './fixtures.ts';
import {
  AC, Chrome, FULL, TIMEOUT, beforeJoinFailures, failsNaming, liveHost, none, pinOf, useBuilds, useCertificate, useChildren, useClosers, useHostBuild, useHosts, useTemp,
  webUntil, type ExportPlanted,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

const TOKEN = tokenOf(1);

async function opened(exportPlanted?: ExportPlanted) {
  const live = await liveHost({ hostBin: hostBin(), show: builds.show(), certs: certs(), temp, closing, tokens: [TOKEN], piece: arenaPiece, ...(exportPlanted ? { exportPlanted } : {}) });
  const what = `a clean profile's page${exportPlanted ? ` (planted ${exportPlanted})` : ''}`;
  const chrome = await Chrome.open([pinOf(certs().cert)]);
  closing(() => chrome.close());
  const tab = await chrome.open(live.page(TOKEN, what));
  await tab.mustBeReady(what);
  await new Promise((done) => setTimeout(done, 5_000));
  return { live, tab, what, before: beforeJoinFailures(await tab.everything(), live.origin, what) };
}

describe(`${AC[7]} in a clean headless Chrome profile the web player opens nothing before Join and reaches only the host the document names`, () => {
  it(`${AC[7]} before Join the page reaches nothing but its own origin; after a person's click it reaches only the named host, with no cookie or credential, and is seated`, async () => {
    const { live, tab, what, before } = await opened();
    none(before, `${AC[7]}: before Join`);
    const prompt = await tab.prompt();
    expect(prompt?.button, `${what}: the player draws its own Join prompt with a button: ${JSON.stringify(prompt)}`).toBeTruthy();
    expect(prompt!.text, `${what}: the Join prompt names the host`).toContain(live.host);
    await tab.click(prompt!.button!.x + prompt!.button!.w / 2, prompt!.button!.y + prompt!.button!.h / 2);
    await webUntil(tab, (s) => s !== null, what);
    const after = await tab.everything();
    const reachedHost = after.some((r) => /^wss:/.test(r.url) && r.url.includes(live.host));
    none([...strayFailures(after, live.origin, [live.host], what), ...credentialFailures(after, what), ...(reachedHost ? [] : [`${what}: no wss: socket to the named host ${live.host} after Join`])], `${AC[7]}: after Join`);
  }, TIMEOUT);

  it(`${AC[7]} a bundle exported under the planted player_connects_at_load fails the before-Join judgement, naming the host`, async () => {
    const { live, before } = await opened('player_connects_at_load');
    failsNaming(before, [new RegExp(live.host.replace(/\./g, '\\.'))], `${AC[7]}: the planted player_connects_at_load`);
  }, TIMEOUT);
});
