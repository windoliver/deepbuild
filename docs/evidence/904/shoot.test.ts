import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';
import { Headless, present, scenarioOf } from '../../../tests/acceptance/169/helpers.ts';
import { SHARE, URL, Server, crawl, lampDoc, shareExport } from '../../../tests/acceptance/904/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const BIN = join(REPO, 'target', 'debug', 'deep-show');
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

it('takes the #904 taste pictures', async () => {
const work = mkdtempSync(join(tmpdir(), 'deep-904-shoot-'));
const server = new Server();
const h = await Headless.open();
try {
  const doc = lampDoc();
  const out = join(work, 'web');
  const sc = scenarioOf({ evidence: join(work, 'evidence'), docs: [doc.id], calls: [present(doc.id, doc), shareExport('web', doc.id, out, SHARE)] });
  const run = spawnSync(BIN, ['run'], { input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const reply = JSON.parse(run.stdout.trim()).replies?.[1] as { outcome?: string } | undefined;
  if (reply?.outcome !== 'exported') throw Error(`the lamp wasn't exported: ${JSON.stringify(reply).slice(0, 2000)} ${run.stderr.slice(-2000)}`);
  const origin = await server.start(out);
  const c = await crawl(`${origin}/index.html`, URL, `${origin}/`);
  console.log(c.log.join('\n'));
  if (!c.image || c.image.type !== 'image/png') throw Error('the crawler fetched no image/png');

  const card = join(work, 'card');
  mkdirSync(card, { recursive: true });
  copyFileSync(join(out, 'share.png'), join(card, 'share.png'));
  copyFileSync(join(out, 'share.png'), join(card, 'still.png'));
  writeFileSync(join(card, 'still.html'), '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}</style><img src="still.png" width="1200" height="630">');
  const host = new globalThis.URL(c.card['og:url']).host;
  writeFileSync(join(card, 'index.html'), `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:#f2f3f5;font:15px -apple-system,system-ui,sans-serif;color:#1d1d1f}
.post{margin:28px;max-width:520px}.msg{margin:0 0 10px}.msg a{color:#1264a3}
.card{border:1px solid #d5d7db;border-radius:12px;overflow:hidden;background:#fff}
.card img{display:block;width:100%;aspect-ratio:${c.card['og:image:width']}/${c.card['og:image:height']};object-fit:cover}
.meta{padding:10px 14px 12px}.host{color:#6e6e73;font-size:12px;text-transform:lowercase}.t{font-weight:600;margin:2px 0}.d{color:#3a3a3c;font-size:13px}
</style><div class="post"><p class="msg">Have a look: <a>${esc(c.card['og:url'])}</a></p><div class="card"><img src="share.png" alt="">
<div class="meta"><div class="host">${esc(host)}</div><div class="t">${esc(c.card['og:title'])}</div><div class="d">${esc(c.card['og:description'])}</div></div></div></div>`);

  const shoot = async (file: string, name: string, width: number, height: number): Promise<void> => {
    const page = await h.load(card, name, false);
    await page.navigate(`file://${join(card, file)}`);
    const raw = page as unknown as { cdp: { send(m: string, p: object, s: string): Promise<{ data: string }> }; session: string };
    const send = (method: string, params: object) => raw.cdp.send(method, params, raw.session);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(800);
    const b = Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    writeFileSync(join(HERE, name), b);
    console.log(`${name}  ${sha(b)}`);
    await page.close();
  };
  await shoot('still.html', 'share-still.png', 1200, 630);
  await shoot('index.html', 'share-card.png', 576, 460);
} finally {
  await h.close();
  await server.stop();
  rmSync(work, { recursive: true, force: true });
}
}, 1_800_000);
