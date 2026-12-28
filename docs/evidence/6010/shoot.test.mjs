import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const F = await import(join(REPO, 'tests', 'acceptance', '6010', 'fixtures.ts'));
const H = await import(join(REPO, 'tests', 'acceptance', '6010', 'helpers.ts'));
const B = await import(join(REPO, 'tests', 'acceptance', '549', 'helpers.ts'));

const hostBin = H.useHostBuild();
const builds = B.useBuilds({ show: [B.FULL] });
const certs = B.useCertificate();
const temp = B.useTemp();
const closing = B.useClosers();
H.useHosts();
B.useChildren();

const WINDOW = [800, 450];
const SCALE = 1;
const STEPS = 420;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

const WRITES_AT = 4096;
const LIVE_AT = WRITES_AT + 712;
const sleb = (n) => {
  const o = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const uleb = (n) => { const o = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const readUleb = (b, at) => { let n = 0; let shift = 0; let x; do { x = b[at++]; n |= (x & 0x7f) << shift; shift += 7; } while (x & 0x80); return [n, at]; };

function withLiveSlots(program) {
  const b = [...program.bytes];
  let at = 8;
  while (b[at] !== 10) { const [size, next] = readUleb(b, at + 1); at = next + size; }
  const [, countAt] = readUleb(b, at + 1);
  const [count, lenAt] = readUleb(b, countAt);
  const [len, initAt] = readUleb(b, lenAt);
  const init = b.slice(initAt, initAt + len);
  const stores = Array.from({ length: F.PLAYERS }, (_, i) => [0x41, ...sleb(LIVE_AT + 4 * i), 0x41, 0x01, 0x36, 0x02, 0x00]).flat();
  const grown = [...init.slice(0, -1), ...stores, 0x0b];
  const body = [...uleb(count), ...uleb(grown.length), ...grown, ...b.slice(initAt + len)];
  const bytes = Buffer.from([...b.slice(0, at), 10, ...uleb(body.length), ...body]);
  return { bytes, sha: sha(bytes) };
}

function shownArena(host) {
  const piece = F.arenaPiece(host);
  const program = withLiveSlots(piece.program);
  const items = piece.doc.items;
  const walk = items[F.LOGIC];
  const writes = { ...walk.params.writes, live: { type: 'bool', count: F.PLAYERS }, gen: { type: 'i32', count: F.PLAYERS } };
  items[F.LOGIC] = { ...walk, params: { ...walk.params, program: program.sha, writes } };
  const asset = `${F.LOGIC}_program`;
  piece.doc.assets = { ...piece.doc.assets, [asset]: { ...piece.doc.assets[asset], sha256: program.sha } };
  items.cam = { ...items.cam, params: { projection: 'perspective', position: [40, 150, 260], target: [40, 0, 75], fov: 45 } };
  items.block = { ...items.block, params: { size: [6, 6, 6] } };
  items.crowd = {
    id: 'crowd', name: 'crowd', order: 'a0003', kind: 'instance@1',
    params: { of: ['block'], pos: { array: F.WATCH }, live: { array: `${F.LOGIC}.live`, as: 'bool' }, gen: { array: `${F.LOGIC}.gen`, as: 'u32' } },
  };
  piece.doc.title = 'Sixteen walkers on one host';
  return { ...piece, program };
}

const stroll = (from, to) => {
  const out = [];
  for (let s = from; s < to; s += 6) out.push({ step: s, control: F.CONTROL, value: 1 });
  return out;
};

function world(piece, calls, o = {}) {
  const evidence = temp();
  B.putEvidence(evidence, piece.program.bytes);
  const s = new B.Script();
  s.present(piece.id, piece.doc);
  s.scope();
  calls(s);
  const sc = B.scenario({ evidence, docs: [{ id: piece.id, ...(o.link ? { link: o.link } : {}) }], relayCa: certs().ca, calls: s.calls });
  return { ...sc, window: WINDOW, panels: { main: { rect: [0, 0, ...WINDOW] } }, out: o.out, scale: SCALE };
}

function screen(sc) {
  return new Promise((done, fail) => {
    const child = spawn(builds.show(), ['screen'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    child.once('close', () => {
      try {
        const reply = JSON.parse(stdout.split('\n').find((l) => l !== '') ?? '');
        if (!reply.ok) throw Error(JSON.stringify(reply).slice(0, 2000));
        done({ picture: readFileSync(sc.out), replies: reply.replies });
      } catch (e) { fail(Error(`deep-show screen: ${e.message} ${stdout.slice(0, 1500)} ${stderr.slice(-1500)}`)); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(`${JSON.stringify(sc)}\n`);
  });
}

async function pageShot(tab) {
  const r = await tab.send('Page.captureScreenshot', { format: 'png' });
  return Buffer.from(String(r.data), 'base64');
}

async function sheet(chrome, dir, name, cells, columns) {
  const files = cells.map((c, i) => { const f = `${name}-${i}.png`; writeFileSync(join(dir, f), c.picture); return f; });
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#101014;font:15px -apple-system,Helvetica,sans-serif;color:#e8e8ee}
main{display:grid;grid-template-columns:repeat(${columns},${WINDOW[0]}px);gap:16px;padding:16px}figure{margin:0}figcaption{padding:0 0 6px}img{display:block;width:${WINDOW[0]}px;border:1px solid #44444c}</style>
<main>${cells.map((c, i) => `<figure><figcaption>${c.label}</figcaption><img src="./${files[i]}"></figure>`).join('')}</main>`;
  writeFileSync(join(dir, `${name}.html`), html);
  const served = await B.serve(dir);
  closing(() => served.stop());
  const rows = Math.ceil(cells.length / columns);
  const tab = await chrome.open(`${served.origin}/${name}.html`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: columns * (WINDOW[0] + 16) + 16, height: rows * (WINDOW[1] * 1.6 + 40) + 16, deviceScaleFactor: 1, mobile: false });
  await new Promise((done) => setTimeout(done, 1500));
  const box = await tab.evaluate('(() => { const r = document.querySelector("main").getBoundingClientRect(); return { width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()');
  const r = await tab.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: box.width, height: box.height, scale: 1 } });
  return Buffer.from(String(r.data), 'base64');
}

async function webCopy(chrome, page, what) {
  const tab = await chrome.open(page);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: WINDOW[0], height: WINDOW[1], deviceScaleFactor: 1, mobile: false });
  await tab.mustBeReady(what);
  return tab;
}

async function clickJoin(tab, what) {
  const prompt = await tab.prompt();
  if (!prompt?.button) throw Error(`${what}: no Join prompt: ${JSON.stringify(prompt)}`);
  await tab.click(prompt.button.x + prompt.button.w / 2, prompt.button.y + prompt.button.h / 2);
  return prompt;
}

it('takes the #6010 taste pictures', async () => {
  const out = temp();
  const keep = process.env['SHOTS'] ?? temp();
  mkdirSync(keep, { recursive: true });
  const shot = (name, bytes) => { writeFileSync(join(keep, name), bytes); console.log(`${join(keep, name)}  ${sha(bytes)}`); };
  const tokens = Array.from({ length: 8 }, (_, i) => F.tokenOf(i + 1));
  const live = await H.liveHost({ show: builds.show(), hostBin: hostBin(), certs: certs(), temp, closing, tokens, piece: shownArena });
  const chrome = await B.Chrome.open([B.pinOf(certs().cert)]);
  closing(() => chrome.close());

  const looked = await screen(world(live.piece, () => {}, { out: join(temp(), 'prompt.png') }));
  const button = B.centreOf(B.promptOf(looked.replies[1], 'the app prompt').button);
  const webPrompt = await webCopy(chrome, live.page(tokens[5], 'the prompt page'), 'the prompt page');
  const promptText = (await webPrompt.prompt()).text;
  console.log(`join-prompt.png shows: ${promptText}`);
  shot('join-prompt.png', await sheet(chrome, out, 'join-prompt', [
    { label: `The app's Join prompt for ${live.host}`, picture: looked.picture },
    { label: `The web player's Join prompt for ${live.host}`, picture: await pageShot(webPrompt) },
  ], 2));

  const wrong = `${live.origin}/index.html#token=${F.WRONG_TOKEN}`;
  const refusedApp = await screen(world(live.piece, (s) => { s.click(button); s.add({ call: 'play_match', panel: 'main', steps: 60 }); s.scope(); }, { link: wrong, out: join(temp(), 'refused.png') }));
  const after = B.promptOf(refusedApp.replies.at(-1), 'the refused app prompt');
  if (after.state !== 'refused') throw Error(`the app's Join wasn't refused: ${JSON.stringify(after.raw)}`);
  const webRefused = await webCopy(chrome, wrong, 'the refused page');
  await clickJoin(webRefused, 'the refused page');
  await new Promise((done) => setTimeout(done, 3000));
  const refusedText = (await webRefused.prompt())?.text;
  console.log(`join-refused.png shows: ${after.text} | ${refusedText}`);
  shot('join-refused.png', await sheet(chrome, out, 'join-refused', [
    { label: 'The app, refused by the host', picture: refusedApp.picture },
    { label: 'The web player, refused by the host', picture: await pageShot(webRefused) },
  ], 2));

  const walkers = H.hostClients(builds.show(), temp(), live.piece, certs().ca, STEPS + 240, tokens.slice(0, 4).map((token, i) => ({ token, plays: stroll(i * 2, 4000) })), 'four walkers');
  walkers.catch(() => undefined);
  const webs = [];
  for (const [i, token] of tokens.slice(5, 8).entries()) {
    const tab = await webCopy(chrome, live.page(token, `web copy ${i + 1}`), `web copy ${i + 1}`);
    await clickJoin(tab, `web copy ${i + 1}`);
    webs.push(tab);
  }
  const app = await screen(world(live.piece, (s) => { s.click(button); s.add({ call: 'play_match', panel: 'main', steps: STEPS, plays: stroll(0, 4000) }); s.scope(); }, { link: live.page(tokens[4], 'the app copy'), out: join(temp(), 'four.png') }));
  const played = app.replies.find((r) => r && typeof r === 'object' && 'snapshot' in r);
  const pictures = [];
  for (const tab of webs) {
    await tab.send('Page.bringToFront');
    await new Promise((done) => setTimeout(done, 2000));
    const m = await tab.match();
    pictures.push({ label: `The web player, player ${m?.player}, at step ${m?.snapshot?.step}`, picture: await pageShot(tab) });
  }
  console.log(`four-copies.png: the app's copy ${JSON.stringify(played?.snapshot)}, player ${played?.player}`);
  shot('four-copies.png', await sheet(chrome, out, 'four-copies', [
    { label: `The app, player ${played?.player}, at step ${played?.snapshot?.step}`, picture: app.picture },
    ...pictures,
  ], 2));
  for (const tab of webs) await tab.send('Page.close').catch(() => undefined);
  await walkers;
}, 3_600_000);
