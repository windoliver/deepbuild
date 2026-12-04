import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export const SPREAD_SIZE = [320, 220];
const GUTTER = SPREAD_SIZE[0] / 2;
const TAB = 8;
const SESSION = 'sess-829-redraft';
export const DOCS = { spread: '01JB829R000000000000000010', book: '01JB829R000000000000000020' };
const CLAIM = 'claim:01JB829R000000000000000030';
const REQUIREMENT = 'req:01JB829R000000000000000040';

function png(wide, high) {
  const stride = wide * 3 + 1;
  const rows = Buffer.alloc(stride * high, 200);
  for (let y = 0; y < high; y++) rows[y * stride] = 0;
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(wide, 0);
  header.writeUInt32BE(high, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function store(evidence, bytes) {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function tentCard(id, pages, k, count, evidence) {
  const band = SPREAD_SIZE[1] / count;
  const top = band * k + 2;
  const bottom = top + band - 4;
  const [tabTop, tabBottom] = [top + 1, bottom - 1];
  const reach = 18 + 4 * (k % 4);
  const [left, right] = [GUTTER - reach, GUTTER + reach];
  const glue = [[[left, tabTop], [left, tabBottom]], [[right, tabTop], [right, tabBottom]]];
  const outline = [[left - TAB, tabTop], [left, tabTop], [left, top], [right, top], [right, tabTop], [right + TAB, tabTop], [right + TAB, tabBottom], [right, tabBottom], [right, bottom], [left, bottom], [left, tabBottom], [left - TAB, tabBottom]];
  const strip = (from, to) => [[from, tabTop], [to, tabTop], [to, tabBottom], [from, tabBottom]];
  const tabs = [{ path: strip(left - TAB, left), to: pages[0] }, { path: strip(right, right + TAB), to: pages[1] }];
  const folds = [{ line: glue[0], kind: 'valley' }, { line: [[GUTTER, top], [GUTTER, bottom]], kind: 'mountain' }, { line: glue[1], kind: 'valley' }];
  const px = (mm) => Math.ceil((mm / 25.4) * 300) + 2;
  const front = store(evidence, png(px(2 * (reach + TAB)), px(bottom - top)));
  return {
    item: { kind: 'card@1', params: { outline, folds, tabs, art: { front } } },
    constraint: { kind: 'glued', card: id, tabs: tabs.map((tab, n) => ({ to: tab.to, line: glue[n] })) },
  };
}

export function popupDocument(title, counts, evidence) {
  const items = {};
  const channels = {};
  const constraints = {};
  const spreads = [];
  const cards = [];
  let order = 0;
  const put = (id, item) => { items[id] = { id, name: id, order: `a${String(order++).padStart(4, '0')}`, ...item }; };
  counts.forEach((count, s) => {
    const spread = `spread${s + 1}`;
    const pages = [`${spread}-left`, `${spread}-right`];
    spreads.push(spread);
    put(spread, { kind: 'spread@1', params: { pages, size: SPREAD_SIZE, angle: 0, spine_gap: 12 } });
    channels[`${spread}-angle`] = { target: `items/${spread}/params/angle`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '18s', value: 180, interp: 'linear' } } };
    for (let k = 0; k < count; k++) {
      const id = `${spread}-card${k + 1}`;
      const { item, constraint } = tentCard(id, pages, k, count, evidence);
      put(id, item);
      constraints[`${id}-glue`] = constraint;
      cards.push(id);
    }
  });
  const document = { format: 1, profile: 'scene', title, description: `${title}: parallel-fold tent cards glued across the gutter.`, size: [640, 480], requires: { modules: { popup: '^1' } }, transport: { span: '20s' }, items, channels, constraints };
  return { document, spreads, cards, ids: Object.keys(items) };
}

function frame(evidence, docs) {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-829-redraft', name: 'budgets', process: { pid: 5100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 5100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: Object.fromEntries(docs.map((doc) => [doc, { panel: 'main' }])),
  };
}

export function foldCheckScenario(evidence, ten) {
  const check = { kind: 'geometry.audit', scope: 'scene', tolerance: { sunk: 0.0001, touch: 0.0001, land: 0.0001 }, sweeps: { [ten.spreads[0]]: 19 }, support: { floating: ten.ids } };
  return {
    ...frame(evidence, [DOCS.spread]),
    claims: { [CLAIM]: { session: SESSION, deliverables: [DOCS.spread], requirements: [{ id: REQUIREMENT, check }] } },
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOCS.spread, document: ten.document, include: ['issues'] },
      { call: 'verdict', claim: CLAIM },
    ],
  };
}

export function exportScenario(evidence, book, out) {
  return {
    ...frame(evidence, [DOCS.book]),
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOCS.book, document: book.document, include: ['issues'] },
      { call: 'export', doc: DOCS.book, out, video: { codec: 'dieline' }, dieline: {} },
    ],
  };
}
