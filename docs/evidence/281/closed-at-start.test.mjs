import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const F = await import(join(REPO, 'tests', 'acceptance', '281', 'fixtures.ts'));
const H = await import(join(REPO, 'tests', 'acceptance', '281', 'helpers.ts'));
const B = await import(join(REPO, 'tests', 'acceptance', '549', 'helpers.ts'));
const builds = B.useBuilds({ show: [B.FULL] });
const bin = H.useRelayBins();
const certs = B.useCertificate();
const temp = B.useTemp();
B.useChildren();
H.useRelays();
H.useClients();

it('a copy closed for size as the match starts ends the other copy as left, naming size', async () => {
  const ca = certs().ca;
  const rows = [];
  for (let round = 0; round < 3; round++) {
    const relay = await H.startRelay(bin('deep-relay'), certs());
    const document = F.paddle(F.DOC.paddle, { relay: relay.url, timeout: 5 });
    const evidence = temp();
    for (const p of F.programs()) B.putEvidence(evidence, p.bytes);
    const seat = { bin: builds.show(), evidence, document, relayCa: ca };
    const button = await H.joinButton(seat, relay.host, 'the app copy');
    const file = join(temp(), 'link');
    const other = H.sit({ ...seat, button, steps: 100_000, linkTo: file }, 'the app copy', 600_000);
    other.catch(() => undefined);
    const link = await B.linkFrom(file, 'the app copy', other);
    const match = /[0-9a-f]{32}/.exec(link.slice(link.indexOf('#')))[0];
    const planted = await H.client(relay.host, ca);
    const taken = await H.seated(planted, match, 2, false, 'the planted copy');
    await planted.control('start', 60_000);
    planted.send(H.relayFrameOfBytes(match, taken, 0, 70_000));
    const sat = await other;
    rows.push({ end: sat.reply.end, ended: sat.reply.ended, ran: sat.reply.ran, prompt: sat.after?.text?.slice(-90) });
  }
  console.log(JSON.stringify(rows));
  const wrong = rows.filter((r) => r.end !== 'left' || r.ended?.player !== 2 || r.ended?.reason !== 'size');
  if (wrong.length) throw Error(`${wrong.length} of ${rows.length} copies didn't end as left on player 2 for size: ${JSON.stringify(wrong)}`);
}, 3_600_000);
