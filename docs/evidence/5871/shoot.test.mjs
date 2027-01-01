import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const { DOC, FIND_LABEL, findPiece } = await import(join(REPO, 'tests', 'acceptance', '5871', 'fixtures.ts'));
const { webFind } = await import(join(REPO, 'tests', 'acceptance', '5871', 'helpers.ts'));
const { FULL, Script, exportWeb, openPlayer, relayAndDoor, useBuilds, useCertificate, useCleanup, useClosers, useTemp, waitFor, world } = await import(join(REPO, 'tests', 'acceptance', '278', 'helpers.ts'));
const { putEvidence } = await import(join(REPO, 'tests', 'acceptance', '549', 'helpers.ts'));

const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
const closing = useClosers();
const temp = useTemp();

const WINDOW = [1512, 982];
const SCALE = 2;
const sha = (b) => createHash('sha256').update(b).digest('hex');

function screen(piece, out) {
  const evidence = temp();
  putEvidence(evidence, piece.program.bytes);
  const doc = String(piece.doc.id);
  const s = new Script();
  s.present(doc, piece.doc);
  s.scope();
  const sc = { ...world(evidence, doc, s.calls, { relayCa: certs().ca }), window: WINDOW, panels: { main: { rect: [0, 0, ...WINDOW] } }, out, scale: SCALE };
  return new Promise((done, fail) => {
    const child = spawn(builds.show(), ['screen'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    closing(() => { child.kill('SIGKILL'); });
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr = (stderr + d).slice(-4_000); });
    child.once('close', () => {
      clearTimeout(timer);
      let reply = null;
      try { reply = JSON.parse(stdout.split('\n').find((l) => l !== '') ?? ''); } catch { reply = null; }
      const prompt = reply?.replies?.[1]?.state?.join;
      if (!reply?.ok || reply.width !== WINDOW[0] * SCALE || prompt?.find?.label !== FIND_LABEL) return fail(Error(`deep-show screen answered ${JSON.stringify(reply).slice(0, 1500)} ${stderr.slice(-1500)}`));
      done(readFileSync(out));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(`${JSON.stringify(sc)}\n`);
  });
}

it('takes the #5871 taste pictures: the Join prompt with Find a room, in the app and in the web player', async () => {
  const shot = (name, bytes) => { writeFileSync(join(HERE, name), bytes); console.log(`${name}  ${sha(bytes)}`); };
  const door = await relayAndDoor(builds, certs(), closing);
  const piece = findPiece(DOC.live, door.url);
  shot('join-prompt-app.png', await screen(piece, join(temp(), 'app.png')));
  const bundle = join(temp(), 'bundle');
  const exported = await exportWeb(builds.show(), temp(), piece, bundle, 'the web bundle');
  if (exported.outcome !== 'presented') throw Error(`the piece wasn't exported to the web: ${exported.why}`);
  const tab = await openPlayer(certs(), bundle, closing, 'the web player');
  await tab.send('Emulation.setDeviceMetricsOverride', { width: WINDOW[0], height: WINDOW[1], deviceScaleFactor: SCALE, mobile: false });
  const find = await waitFor(() => webFind(tab), (f) => f !== null && f.w > 0 && f.text === FIND_LABEL, 60_000);
  if (!find || find.w === 0 || find.text !== FIND_LABEL) throw Error(`the web player shows no ${FIND_LABEL}: ${JSON.stringify(find)}`);
  const { data } = await tab.send('Page.captureScreenshot', { format: 'png' });
  shot('join-prompt-web.png', Buffer.from(data, 'base64'));
}, 1_800_000);
