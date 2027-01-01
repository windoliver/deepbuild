import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const { DOC, FIND_LABEL, findPiece } = await import(join(REPO, 'tests', 'acceptance', '5871', 'fixtures.ts'));
const { webFind } = await import(join(REPO, 'tests', 'acceptance', '5871', 'helpers.ts'));
const { roomPiece } = await import(join(REPO, 'tests', 'acceptance', '278', 'fixtures.ts'));
const { Script, exportWeb, openPlayer, relayAndDoor, useBuilds, useCertificate, useCleanup, useClosers, useTemp, waitFor, world } = await import(join(REPO, 'tests', 'acceptance', '278', 'helpers.ts'));
const { putEvidence } = await import(join(REPO, 'tests', 'acceptance', '549', 'helpers.ts'));

const SIDE = process.env['WINDOW_5871_SIDE'];
const SHOW = process.env['WINDOW_5871_SHOW'];
const OUT = process.env['WINDOW_5871_OUT'];
const builds = useBuilds({ show: [], relay: true });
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
  return new Promise((done) => {
    const child = spawn(SHOW, ['screen'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    closing(() => { child.kill('SIGKILL'); });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr = (stderr + d).slice(-4_000); });
    child.once('close', () => {
      let reply = null;
      try { reply = JSON.parse(stdout.split('\n').find((l) => l !== '') ?? ''); } catch { reply = null; }
      const prompt = reply?.replies?.[1]?.state?.join;
      const drawn = reply?.ok === true && reply.width === WINDOW[0] * SCALE && prompt?.state === 'open';
      done({ drawn, find: prompt?.find?.label === FIND_LABEL, said: `${JSON.stringify(reply).slice(0, 1500)} ${stderr.slice(-1500)}`, bytes: drawn ? readFileSync(out) : null });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(`${JSON.stringify(sc)}\n`);
  });
}

it('takes the #5871 before-and-after pictures of the Join prompt: the app\'s window as deep-show screen draws it and the exported page in the web player', async () => {
  if (SIDE !== 'main' && SIDE !== 'head') throw Error(`WINDOW_5871_SIDE is ${SIDE}, not main or head`);
  if (!SHOW || !OUT) throw Error('WINDOW_5871_SHOW and WINDOW_5871_OUT name the side\'s deep-show and the pictures\' folder');
  mkdirSync(OUT, { recursive: true });
  const shot = (name, bytes) => { writeFileSync(join(OUT, name), bytes); console.log(`PICTURE ${name}  ${sha(bytes)}`); };
  const door = await relayAndDoor(builds, certs(), closing);
  let piece = findPiece(DOC.live, door.url);
  let app = await screen(piece, join(temp(), 'app.png'));
  console.log(`DOCUMENT ${SIDE} the find piece: ${app.drawn ? `drawn, the prompt open, ${app.find ? 'with' : 'without'} ${FIND_LABEL}` : 'not drawn'}: ${app.said}`);
  if (SIDE === 'main' && !app.drawn) {
    piece = roomPiece({ id: DOC.live, net: { relay: door.url, timeout: 120 } });
    app = await screen(piece, join(temp(), 'app.png'));
    console.log(`DOCUMENT main the same piece without find: ${app.drawn ? 'drawn, the prompt open' : 'not drawn'}: ${app.said}`);
  }
  if (!app.drawn || app.find !== (SIDE === 'head')) throw Error(`deep-show screen on the ${SIDE} side drew no open Join prompt ${SIDE === 'head' ? 'with' : 'without'} ${FIND_LABEL}: ${app.said}`);
  shot(`join-prompt-app-${SIDE}.png`, app.bytes);
  const bundle = join(temp(), 'bundle');
  const exported = await exportWeb(SHOW, temp(), piece, bundle, 'the web bundle');
  if (exported.outcome !== 'presented') throw Error(`the piece wasn't exported to the web: ${exported.why}`);
  const tab = await openPlayer(certs(), bundle, closing, 'the web player');
  await tab.send('Emulation.setDeviceMetricsOverride', { width: WINDOW[0], height: WINDOW[1], deviceScaleFactor: SCALE, mobile: false });
  const joinButton = await waitFor(() => tab.evaluate(`(() => { const b = document.querySelector('[data-deep-join] button'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: r.width }; })()`), (b) => b !== null && b.w > 0, 60_000);
  if (!joinButton || joinButton.w === 0) throw Error('the web player shows no Join prompt');
  if (SIDE === 'head') {
    const find = await waitFor(() => webFind(tab), (f) => f !== null && f.w > 0 && f.text === FIND_LABEL, 60_000);
    if (!find || find.w === 0 || find.text !== FIND_LABEL) throw Error(`the web player shows no ${FIND_LABEL}: ${JSON.stringify(find)}`);
  }
  const { data } = await tab.send('Page.captureScreenshot', { format: 'png' });
  shot(`join-prompt-web-${SIDE}.png`, Buffer.from(data, 'base64'));
}, 1_800_000);
