import { describe, it } from 'vitest';
import { startDoor, type Door } from '../549/helpers.ts';
import { WRONG_TOKEN, arenaPiece, tokenOf } from './fixtures.ts';
import {
  AC, Chrome, FULL, TIMEOUT, appCopy, failsNaming, joinWeb, liveHost, none, pinOf, show, tokenFailures, useBuilds, useCertificate, useChildren, useClosers, useHostBuild,
  useHosts, useTemp, type ExportPlanted,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

const TOKEN = tokenOf(1);

async function behindDoor(exportPlanted?: ExportPlanted) {
  const at: { door?: Door } = {};
  const live = await liveHost({
    hostBin: hostBin(), show: builds.show(), certs: certs(), temp, closing, tokens: [TOKEN], piece: arenaPiece, ...(exportPlanted ? { exportPlanted } : {}),
    front: async (target) => (at.door = await startDoor(target, certs())),
  });
  return { live, door: at.door! };
}

describe(`${AC[2]} a copy without a held token is refused net.auth_failed before any state, and the token crosses only the host's socket`, () => {
  it(`${AC[2]} app copies with no token and with one the host doesn't hold are refused net.auth_failed with no state on their sockets and the code on the prompt; the web copy's token is in no request and only in the first message after Join on the host's socket`, async () => {
    const { live, door } = await behindDoor();
    const copies = await Promise.all([
      appCopy(builds.show(), { evidence: temp(), piece: live.piece, host: live.host, ca: certs().ca, steps: 60 }, 'the app copy with no token'),
      appCopy(builds.show(), { evidence: temp(), piece: live.piece, host: live.host, ca: certs().ca, link: `${live.origin}/index.html#token=${WRONG_TOKEN}`, steps: 60 }, "the app copy with a token the host doesn't hold"),
    ]);
    const f: string[] = [];
    for (const [i, c] of copies.entries()) {
      const what = i === 0 ? 'the app copy with no token' : "the app copy with a token the host doesn't hold";
      if (c.reply['code'] !== 'refused' || c.reply['refused'] !== 'net.auth_failed') f.push(`${what}: play_match answers ${show(c.reply, 300)}, not {code: "refused", refused: "net.auth_failed"}`);
      if (!c.after || c.after.state !== 'refused' || !c.after.text.includes('net.auth_failed')) f.push(`${what}: the prompt after the refusal is ${show(c.after?.raw ?? null, 300)}, not refused with text naming net.auth_failed`);
    }
    const refused = [...door.connections];
    if (refused.length < 2) f.push(`the two refused app copies opened ${refused.length} connections to the host through the door, not one each`);
    for (const c of refused) {
      const state = c.received.filter((m) => m.kind === 'binary');
      if (state.length) f.push(`refused connection ${c.id}: the host sent ${state.length} binary messages (state) on it`);
    }
    const web = await joinWeb(live.page(TOKEN, 'the web copy'), live.host, certs(), closing, 'the web copy behind the door');
    f.push(...tokenFailures(TOKEN, { requests: live.requests }, await web.tab.everything(), door, 'the web copy behind the door'));
    none(f, `${AC[2]}: refusals and the token's path`);
  }, TIMEOUT);

  it(`${AC[2]} a bundle exported under the planted page_puts_token_in_query fails the token judgement, naming the request`, async () => {
    const { live, door } = await behindDoor('page_puts_token_in_query');
    const chrome = await Chrome.open([pinOf(certs().cert)]);
    closing(() => chrome.close());
    const tab = await chrome.open(live.page(TOKEN, 'the planted page'));
    await tab.mustBeReady('the planted page');
    const prompt = await tab.prompt();
    if (prompt?.button) await tab.click(prompt.button.x + prompt.button.w / 2, prompt.button.y + prompt.button.h / 2);
    await new Promise((done) => setTimeout(done, 5_000));
    failsNaming(tokenFailures(TOKEN, { requests: live.requests }, await tab.everything(), door, 'the planted page'), [new RegExp(`\\?\\S*${TOKEN}`), /carries the token/], `${AC[2]}: the planted page_puts_token_in_query`);
  }, TIMEOUT);
});
