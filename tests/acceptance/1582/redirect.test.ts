import { afterEach, describe, expect, it } from 'vitest';
import { AC, CHOICE, MINUTE, cleanup, install, listen, ofKind, plantedPackage, sleep, waitFor, world } from './world.ts';

afterEach(cleanup, 120_000);

describe(`${AC[4]} A channel call answered with a redirect is refused, naming the host. The merge base follows it`, () => {
  it(`${AC[4]} a channel whose api answers 302 to another host has its call refused and thrown, the hub's log names both hosts, and the other host gets no request`, async () => {
    const target = await listen('::', (_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ack: 'landed', answers: [], seen: [] })); });
    const targetHost = `localhost:${target.port}`;
    const api = await listen('127.0.0.1', (req, res) => { res.writeHead(302, { location: `http://${targetHost}/landed${req.url}` }); res.end(); });
    const origin = `http://127.0.0.1:${api.port}`;
    const w = await world({ channels: [], extra: { redirected: { api: origin } }, seed: [CHOICE] });
    await install(w, plantedPackage('redirected'));
    const refusal = new RegExp(`^deep hub: channel redirected: refused a redirect from ${origin.replace(/[.]/g, '\\.')} to localhost(:${target.port})?$`, 'm');
    await waitFor(async () => api.heard.length > 0 && (target.heard.length > 0 || refusal.test(w.hub.proc.stderr()) || (await ofKind(w, 'channel.conflict')).length > 0), MINUTE, `the redirected channel's first call to ${origin}`);
    await sleep(3000);
    expect(target.heard, `the hub followed the redirect from ${origin} to ${targetHost}: the redirect's target got ${target.heard.map((h) => `${h.method} ${h.url}`).join(', ')}`).toEqual([]);
    expect(w.hub.proc.stderr(), `the hub's log has a line naming the refused redirect from ${origin} to localhost`).toMatch(refusal);
    const conflicts = (await ofKind(w, 'channel.conflict')).filter((e) => e.data.channel === 'redirected');
    expect(conflicts.map((e) => String(e.data.conflict)), 'the channel\'s call threw rather than handing it the 302').toEqual([expect.stringMatching(/^threw/)]);
  });
});
