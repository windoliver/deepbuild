import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { tilde, type ReportChange } from './comment.js';
import { stripBeside, type Box } from './png.js';

type Evidence = ReportChange['evidence'][number];
type Check = ReportChange['checks'][number];

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shown = (text: string): string => escape(tilde(text));
const MEDIA: Record<string, string> = { screenshot: 'image/png', video: 'video/webm' };
const mediaOf = (e: Evidence, bytes: Buffer): string => {
  if (e.kind === 'video') return bytes.subarray(4, 8).toString('latin1') === 'ftyp' ? 'video/mp4' : 'video/webm';
  if (e.kind === 'screenshot') return bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : 'image/png';
  return MEDIA[e.kind] ?? 'application/octet-stream';
};
const dataUri = (type: string, bytes: Uint8Array): string => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;

export function highlightCopy(png: Uint8Array, boxes: Box[]): Uint8Array {
  return stripBeside(png, boxes, sha256(png));
}

const STYLE = `body{font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;padding:24px 32px;color:#1d1d1f;background:#fafafa}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}
.verdict{display:inline-block;padding:2px 10px;border-radius:4px;font-weight:600;color:#fff;background:#8a8a8a}
.PASS{background:#1f8a3b}.FAIL,.INVALID{background:#c4302b}
table{border-collapse:collapse;width:100%;background:#fff}td,th{border:1px solid #e2e2e2;padding:6px 8px;text-align:left;vertical-align:top}
code,pre{font:12px/1.4 ui-monospace,Menlo,monospace}pre{background:#fff;border:1px solid #e2e2e2;padding:8px;white-space:pre-wrap;word-break:break-word}
figure{display:inline-block;margin:0 16px 16px 0;vertical-align:top}figcaption{font-size:12px;color:#555}
img{border:1px solid #ccc;max-width:100%}video{max-width:100%;background:#000}button{font:inherit;cursor:pointer}[hidden]{display:none}`;
const SCRIPT = `var v=document.getElementById('video'),first=document.querySelector('[data-seek]');if(v&&first){var at=function(){v.currentTime=Number(first.dataset.seek)/1000;};if(v.readyState>=1)at();else v.addEventListener('loadedmetadata',at,{once:true});}
document.querySelectorAll('[data-seek]').forEach(function(b){b.addEventListener('click',function(){if(!v)return;v.currentTime=Number(b.dataset.seek)/1000;v.scrollIntoView();v.play().catch(function(){});});});
var hl=document.getElementById('highlight');if(hl)hl.addEventListener('click',function(){document.querySelectorAll('figure.on-ask').forEach(function(f){f.hidden=false;var i=f.querySelector('img');i.setAttribute('data-original',i.dataset.asked);i.removeAttribute('data-asked');});hl.remove();});`;

function checksTable(change: ReportChange, video: boolean): string {
  const rows = change.checks.map((c: Check) => `<tr><td><code>${shown(c.id)}</code></td><td>${c.oracle}</td><td>${shown(c.outcome)}</td><td>${c.message ? `<code>${shown(c.message)}</code>` : ''}</td><td>${video && c.atMs !== null ? `<button data-seek="${c.atMs}">Video at ${(c.atMs / 1000).toFixed(1)} s</button>` : ''}</td></tr>`);
  return `<table><tr><th>Check</th><th>Oracle</th><th>Outcome</th><th>Message</th><th>Step</th></tr>${rows.join('')}</table>`;
}
function evidenceTable(change: ReportChange): string {
  const rows = change.evidence.map((e) => `<tr><td><code>${e.sha256.slice(0, 12)}</code></td><td>${e.kind}</td><td>${e.origin}</td><td>${e.redaction}</td><td>${shown(e.license.name)}${e.license.allows.length ? ` (${e.license.allows.join(', ')})` : ''}</td></tr>`);
  return `<table><tr><th>File</th><th>Kind</th><th>Origin</th><th>Redaction</th><th>License</th></tr>${rows.join('')}</table>`;
}

export async function writeReport(change: ReportChange, o: { out?: string; highlight?: boolean } = {}): Promise<string> {
  const out = o.out ?? join(homedir(), '.deepbuild', 'reports', `${change.change.replace(/[^\w.-]/g, '-')}.html`);
  const bytes = new Map<string, Buffer>(change.evidence.map((e) => [e.sha256, readFileSync(e.path)]));
  const shots = change.evidence.filter((e) => e.kind === 'screenshot');
  const video = change.evidence.find((e) => e.kind === 'video');
  const figures = shots.map((e) => {
    const looked = change.checks.filter((c) => c.screenshot === e.sha256).map((c) => c.id);
    return `<figure><img alt="screenshot ${e.sha256.slice(0, 12)}" src="${dataUri(mediaOf(e, bytes.get(e.sha256)!), bytes.get(e.sha256)!)}"><figcaption><code>${e.sha256.slice(0, 12)}</code>${looked.length ? ` · ${looked.map(shown).join(', ')}` : ''}</figcaption></figure>`;
  });
  const highlights = change.checks.flatMap((c) => {
    const png = c.screenshot ? bytes.get(c.screenshot) : undefined;
    if (!png || !c.box) return [];
    const shownAtOnce = o.highlight || c.oracle === 'person' || c.visual === true;
    return [`<figure${shownAtOnce ? '' : ' class="on-ask" hidden'}><img alt="highlight of ${shown(c.id)}" ${shownAtOnce ? 'data-original' : 'data-asked'}="${c.screenshot}" src="${dataUri('image/png', highlightCopy(png, [c.box]))}"><figcaption><code>${shown(c.id)}</code> · original <code>${c.screenshot!.slice(0, 12)}</code></figcaption></figure>`];
  });
  const asked = highlights.some((h) => h.startsWith('<figure class="on-ask"'));
  const logs = change.evidence.filter((e) => e.kind === 'log' || e.kind === 'receipt')
    .map((e) => `<h3>${e.kind} <code>${e.sha256.slice(0, 12)}</code></h3><pre>${shown(bytes.get(e.sha256)!.toString('utf8'))}</pre>`);
  const list = (items: string[]): string => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '<p>None.</p>');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; connect-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${shown(change.change)}: ${change.verdict}</title><style>${STYLE}</style></head><body>
<h1>${shown(change.change)} <span class="verdict ${change.verdict}">${change.verdict}</span></h1>
<p><code>${shown(change.repo)}</code> at <code>${escape(change.commit)}</code></p>
<h2>Open items</h2>${list(change.openItems.map((i) => shown(i)))}
<h2>What each change maps to</h2>${list(change.maps.map((m) => `<code>${shown(m.change)}</code>: ${shown(m.sentence)}`))}
<h2>Checks</h2>${checksTable(change, Boolean(video))}
${figures.length ? `<h2>Screenshots</h2>${figures.join('')}` : ''}
${highlights.length ? `<h2>Highlights</h2><p>What each check looked at, marked in a strip beside the frame.</p>${asked ? '<p><button id="highlight">Highlight</button></p>' : ''}${highlights.join('')}` : ''}
${video ? `<h2>Video</h2><video id="video" controls preload="auto" src="${dataUri(mediaOf(video, bytes.get(video.sha256)!), bytes.get(video.sha256)!)}"></video>` : ''}
${change.pageText.length ? `<h2>Page text</h2><pre>${shown(change.pageText.join('\n'))}</pre>` : ''}
${logs.length ? `<h2>Logs</h2>${logs.join('')}` : ''}
<h2>Receipt</h2><pre>${shown(change.receipt.join('\n'))}</pre>
<h2>Evidence</h2>${evidenceTable(change)}
<script>${SCRIPT}</script></body></html>
`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(`${out}.tmp`, html);
  renameSync(`${out}.tmp`, out);
  return out;
}
