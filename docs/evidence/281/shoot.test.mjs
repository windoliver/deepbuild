import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const { DOC, EARLY_STEPS, LATENCY_MS, OVERLAY_STEPS, paddle, programs, rally } = await import(join(REPO, 'tests', 'acceptance', '281', 'fixtures.ts'));
const { client, firstLink, freshMatch, joinButton, linkTo, seated, startRelay, useClients, useRelayBins, useRelays } = await import(join(REPO, 'tests', 'acceptance', '281', 'helpers.ts'));
const { FULL, Script, putEvidence, scenario, useBuilds, useCertificate, useChildren, useTemp } = await import(join(REPO, 'tests', 'acceptance', '549', 'helpers.ts'));

const builds = useBuilds({ show: [FULL] });
const bin = useRelayBins();
const certs = useCertificate();
const temp = useTemp();
useChildren();
useRelays();
useClients();

const WINDOW = [1512, 982];
const SCALE = 2;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

function world(document, calls, o = {}) {
  const evidence = temp();
  for (const p of programs()) putEvidence(evidence, p.bytes);
  const doc = String(document.id);
  const s = new Script();
  s.present(doc, document);
  s.scope();
  calls(s, doc);
  const sc = scenario({ evidence, docs: [{ id: doc, ...(o.link ? { link: o.link } : {}) }], relayCa: certs().ca, calls: s.calls });
  return { ...sc, window: WINDOW, panels: { main: { rect: [0, 0, ...WINDOW] } }, ...(o.out ? { out: o.out, scale: SCALE } : {}) };
}

function show(sc) {
  return new Promise((done, fail) => {
    const child = spawn(builds.show(), [sc.out ? 'screen' : 'run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    child.once('close', () => {
      try { done(JSON.parse(stdout.split('\n').find((l) => l !== '') ?? '')); } catch { fail(Error(`deep-show answered ${stdout.slice(0, 1500)} ${stderr.slice(-1500)}`)); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(`${JSON.stringify(sc)}\n`);
  });
}

async function drawn(sc) {
  const reply = await show(sc);
  if (!reply.ok || reply.width !== WINDOW[0] * SCALE || reply.height !== WINDOW[1] * SCALE) throw Error(`${sc.out}: deep-show screen answered ${JSON.stringify(reply).slice(0, 1500)}`);
  return { picture: readFileSync(sc.out), replies: reply.replies };
}

it('takes the #281 taste pictures', async () => {
  const shot = (name, bytes) => { writeFileSync(join(HERE, name), bytes); console.log(`${name}  ${sha(bytes)}`); };

  const relay = await startRelay(bin('deep-relay'), certs());
  const ca = certs().ca;
  const document = paddle(DOC.paddle, { relay: relay.url, timeout: 120 });
  const looked = await show(world(document, () => {}));
  const b = looked.replies[1].state.join.button;
  const button = [b[0] + b[2] / 2, b[1] + b[3] / 2];
  const evidence = temp();
  for (const p of programs()) putEvidence(evidence, p.bytes);
  const opener = { bin: builds.show(), evidence, document, relayCa: ca };
  const link = await firstLink({ ...opener, button: await joinButton(opener, relay.host, 'the first player') }, join(temp(), 'link'), 'the first player');
  const match = freshMatch();
  const [one, two] = [await client(relay.host, ca), await client(relay.host, ca)];
  await seated(one, match, 2, true, 'the first seat');
  await seated(two, match, 2, false, 'the second seat');
  const refusedOut = join(temp(), 'join-refused.png');
  const refused = await drawn(world(document, (s) => { s.click(button); s.playMatch(60); s.scope(); }, { link: linkTo(link, match), out: refusedOut }));
  const prompt = refused.replies.at(-1).state.join;
  if (prompt.state !== 'refused' || prompt.refused !== 'full') throw Error(`the Join wasn't refused full: ${JSON.stringify(prompt)}`);
  console.log(`join-refused.png shows: ${prompt.text}`);
  shot('join-refused.png', refused.picture);

  const trio = paddle(DOC.trio, { players: 3 });
  const overlayOut = join(temp(), 'match-overlay.png');
  const played = await drawn(world(trio, (s, doc) => {
    s.add({ call: 'match', doc, steps: OVERLAY_STEPS, plays: rally(3, EARLY_STEPS), relay: { seed: 281, latency: [...LATENCY_MS] }, on_panel: 1 });
  }, { out: overlayOut }));
  const overlay = played.replies.at(-1).copies.find((c) => c.player === 1).overlay;
  if (overlay.length !== 2) throw Error(`copy 1's overlay doesn't show both peers: ${JSON.stringify(overlay)}`);
  console.log(`match-overlay.png shows: ${JSON.stringify(overlay)}`);
  shot('match-overlay.png', played.picture);
}, 3_600_000);
