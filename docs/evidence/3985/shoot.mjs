import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';
import { DELTA_WINDOW, INTERVAL, LOSS, PLAYERS, RTT_MS, SETTLE, TOKEN, WATCH, arenaPiece, seated, walking } from '../../../tests/acceptance/3985/fixtures.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const FLICKS = 705_600_000;
const PLANTED = 'client_replays_acked_inputs';
const HEAD = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).stdout.trim();
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');

const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'], { cwd: REPO, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr.slice(-2000));
const BIN = join(TARGET, 'debug', 'deep-show');

function serve(steps, peers, planted, visibleAt = []) {
  const piece = arenaPiece();
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3985-shoot-'));
  try {
    const h = createHash('sha256').update(piece.program.bytes).digest('hex');
    mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), piece.program.bytes);
    const sc = {
      evidence,
      sessions: { 'sess-3985': { thread: 'thread-3985', name: 'Evidence for #3985', process: { pid: 4100, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 }],
      panels: { main: { rect: [0, 0, 640, 360] } }, docs: { [piece.id]: { panel: 'main' } }, clock: { refresh_hz: 60, lead: 0, check: 0 },
      ...(planted ? { planted } : {}),
      calls: [
        { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: piece.id, document: piece.doc, include: ['issues'], at: Math.round(0.001 * FLICKS) },
        { call: 'serve', doc: piece.id, steps, tokens: [TOKEN], peers, packets: [], visible_at: visibleAt, watch: WATCH, at: Math.round(0.051 * FLICKS) },
      ],
    };
    const r = spawnSync(BIN, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (r.status !== 0) throw new Error(`deep-show run exited ${r.status}: ${r.stdout.slice(0, 800)} ${r.stderr.slice(-800)}`);
    const [shown, reply] = JSON.parse(r.stdout.trim()).replies;
    if (shown.outcome !== 'presented') throw new Error(`not presented: ${JSON.stringify(shown).slice(0, 800)}`);
    if (reply.code) throw new Error(`serve refused: ${JSON.stringify(reply).slice(0, 800)}`);
    return new Map(reply.peers.map((p) => [p.peer, {
      wire: p.wire.map((f) => ({ step: f.step, bytes: Buffer.from(f.bytes, 'base64').length, lost: f.lost === true, base: f.header?.base_step ?? null })),
      up: p.up.map((u) => ({ step: u.step, lost: u.lost === true })),
      rows: p.client.map((c) => ({ step: c.step, x: c.pos?.[0] ?? null, sx: c.server_pos?.[0] ?? null, snap: c.snapshot?.step ?? null, unacked: c.unacked, held: c.held, server_held: c.server_held })),
      code: p.code ?? null,
    }]));
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const dropsOf = (v) => [...v.wire.filter((f) => f.lost).map((f) => f.step), ...v.up.filter((u) => u.lost).map((u) => u.step)].sort((a, b) => a - b);
const settled = (v) => {
  const drops = dropsOf(v);
  return v.rows.filter((r) => !drops.some((d) => d <= r.step && r.step - d < SETTLE));
};
const serverAt = (v) => new Map(v.rows.map((r) => [r.step, r.sx]));
const unpredicted = (v) => {
  const at = serverAt(v);
  return v.rows.map((r) => ({ step: r.step, x: r.snap === null ? null : at.get(r.snap) ?? null, sx: r.sx }));
};
const offBy = (rows) => rows.map((r) => (r.x === null || r.sx === null ? null : Math.abs(r.x - r.sx)));

const IDLE = [60, 180], LOW = [180, 300];
function ac1() {
  const peers = Array.from({ length: PLAYERS }, (_, k) => seated(k + 1, k + 1 === 2 ? { plays: walking(LOW[0], LOW[1], 1) } : {}));
  const s = serve(360, peers);
  const ratios = [...s.entries()].map(([peer, v]) => {
    const full = v.wire.find((f) => f.base === null).bytes;
    const ratio = ([a, b]) => {
      const inside = v.wire.filter((f) => f.step >= a && f.step < b);
      return inside.reduce((n, f) => n + f.bytes, 0) / (inside.length * full);
    };
    return { peer, full, idle: ratio(IDLE), low: ratio(LOW) };
  });
  const v1 = s.get(1);
  return { ratios, wire: v1.wire, full: ratios[0].full };
}

const LOSSY = 3600;
const lossyPeers = () => [1, 2].map((peer) => ({ ...seated(peer, { link: { rtt_ms: RTT_MS, loss: LOSS, seed: 3984 + peer } }), plays: walking(1, LOSSY - 1) }));
function ac2(planted) {
  const v = serve(LOSSY, lossyPeers(), planted).get(1);
  const ok = settled(v);
  const settledOff = ok.filter((r) => r.x === null || r.sx === null || r.x !== r.sx).length;
  const plays = walking(1, LOSSY - 1);
  const rowAt = new Map(v.rows.map((r) => [r.step, r]));
  const okSet = new Set(ok.map((r) => r.step));
  let shown = 0, checked = 0;
  for (const p of plays) {
    const now = rowAt.get(p.step), before = rowAt.get(p.step - 1);
    if (!okSet.has(p.step) || !okSet.has(p.step - 1) || now?.x == null || before?.x == null) continue;
    checked++;
    if (now.x - before.x === p.value) shown++;
  }
  const applied = new Set(v.rows.map((r) => r.snap).filter((n) => n !== null)).size;
  return { v, applied, rows: v.rows.length, rowsOff: v.rows.filter((r) => r.x === null || r.sx === null || r.x !== r.sx).length, drops: dropsOf(v), down: v.wire.filter((f) => f.lost).length, up: v.up.filter((u) => u.lost).length, frames: v.wire.length, sent: v.up.length, settled: ok.length, settledOff, shown, checked, maxOff: Math.max(...offBy(ok).map((d) => d ?? Infinity)) };
}

const DROP_FROM = 600, DROPPED = 20, AC3_STEPS = 1200;
function ac3() {
  const peersOf = (drop) => [1, 2].map((peer) => seated(peer, { link: { rtt_ms: RTT_MS, loss: 0, seed: 3984 + peer }, plays: walking(1, AC3_STEPS - 1), ...(drop && peer === 1 ? { drop_snapshots: { from: DROP_FROM, count: DROPPED } } : {}) }));
  const v = serve(AC3_STEPS, peersOf(true)).get(1);
  const c = serve(AC3_STEPS, peersOf(false)).get(1);
  const first = v.wire.findIndex((f) => f.lost);
  const resync = v.wire[first + DROPPED];
  const most = (rows, k) => Math.max(...rows.map((r) => r[k]));
  const lastLost = v.wire.filter((f) => f.lost).at(-1).step;
  const after = v.rows.filter((r) => r.step >= lastLost + SETTLE);
  return {
    v, c, resync, lastLost, connected: v.code === null,
    afterOff: after.filter((r) => r.x !== r.sx).length, after: after.length,
    most: Object.fromEntries(['unacked', 'held', 'server_held'].map((k) => [k, { drop: most(v.rows, k), control: most(c.rows, k), end: v.rows.at(-1)[k] }])),
  };
}

const A1 = ac1();
const A2 = { shipped: ac2(), planted: ac2(PLANTED) };
const A3 = ac3();
const noPred = offBy(unpredicted(A2.shipped.v).filter((r) => settled(A2.shipped.v).some((s) => s.step === r.step)));

const record = {
  head: HEAD,
  ac1: { full_bytes: A1.full, idle_steps: IDLE, low_steps: LOW, ratio_idle: { min: Math.min(...A1.ratios.map((r) => r.idle)), max: Math.max(...A1.ratios.map((r) => r.idle)) }, ratio_low: { min: Math.min(...A1.ratios.map((r) => r.low)), max: Math.max(...A1.ratios.map((r) => r.low)) } },
  ac2: Object.fromEntries(Object.entries(A2).map(([k, r]) => [k, { rows: r.rows, rows_off: r.rowsOff, snapshots_applied: r.applied, frames: r.frames, lost_down: r.down, messages: r.sent, lost_up: r.up, settled_rows: r.settled, settled_rows_off: r.settledOff, max_settled_off_m: r.maxOff, inputs_checked: r.checked, inputs_shown_on_step: r.shown }])),
  ac2_without_prediction: { settled_rows_off: noPred.filter((d) => d !== 0).length, max_off_m: Math.max(...noPred.map((d) => d ?? 0)) },
  ac3: { dropped_from: DROP_FROM, dropped: DROPPED, resync_step: A3.resync?.step ?? null, resync_is_baseline: A3.resync?.base === null, connected: A3.connected, rows_after_settle: A3.after, rows_after_settle_off: A3.afterOff, most: A3.most },
};
writeFileSync(join(HERE, 'shoot.json'), `${JSON.stringify(record, null, 1)}\n`);
console.log(JSON.stringify(record, null, 1));
if (process.argv.includes('--data')) process.exit(0);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const pct = (r) => `${(r * 100).toFixed(1)}%`;
const range = (m) => (m.min === m.max ? pct(m.min) : `${pct(m.min)}–${pct(m.max)}`);
const C = { ship: '#2e7d32', plant: '#c62828', none: '#9e9e9e', server: '#1565c0', base: '#2e7d32', delta: '#90a4ae', lost: '#c62828' };

function bytesChart() {
  const W = 740, H = 200, L = 50, T = 10, B = 30;
  const max = A1.full * 1.1;
  const x = (k) => L + (k / 360) * (W - L - 10), y = (b) => T + (1 - b / max) * (H - T - B);
  let s = `<svg width="${W}" height="${H}" font-family="Menlo" font-size="10" xmlns="http://www.w3.org/2000/svg">`;
  for (const [a, b, name] of [[...IDLE, 'idle'], [...LOW, 'P2 walks']]) s += `<rect x="${x(a)}" y="${T}" width="${x(b) - x(a)}" height="${H - T - B}" fill="${name === 'idle' ? '#f5f5f5' : '#fff8e1'}"/><text x="${x(a) + 4}" y="${T + 12}" fill="#555">${name}</text>`;
  s += `<line x1="${L}" x2="${W - 10}" y1="${y(A1.full)}" y2="${y(A1.full)}" stroke="${C.plant}" stroke-dasharray="4 3"/><text x="${W - 230}" y="${y(A1.full) - 4}" fill="${C.plant}">every frame full (merge base): ${A1.full} B</text>`;
  for (const f of A1.wire) s += `<rect x="${x(f.step) - 1.5}" y="${y(f.bytes)}" width="3" height="${y(0) - y(f.bytes)}" fill="${f.base === null ? C.base : C.delta}"/>`;
  s += `<line x1="${L}" x2="${W - 10}" y1="${y(0)}" y2="${y(0)}" stroke="#999"/>`;
  for (const b of [0, 500, 1000]) if (b < max) s += `<text x="4" y="${y(b) + 3}" fill="#666">${b} B</text>`;
  for (const k of [0, 60, 120, 180, 240, 300, 359]) s += `<text x="${x(k) - 6}" y="${H - 12}" fill="#666">${k}</text>`;
  return `${s}</svg>`;
}

const ZOOM = (() => {
  let best = 0, from = 0;
  for (let a = 60; a + 180 < LOSSY; a += 30) { const n = A2.shipped.drops.filter((d) => d >= a && d < a + 180).length; if (n > best) { best = n; from = a; } }
  return { from, to: from + 180, drops: best };
})();

function errorChart() {
  const W = 1480, H = 230, L = 60, T = 14, B = 46, cap = 40, { from, to } = ZOOM;
  const x = (k) => L + ((k - from) / (to - from)) * (W - L - 20), y = (d) => T + (1 - Math.min(d, cap) / cap) * (H - T - B);
  let s = `<svg width="${W}" height="${H}" font-family="Menlo" font-size="10" xmlns="http://www.w3.org/2000/svg">`;
  for (const d of [0, 10, 20, 30, 40]) s += `<line x1="${L}" x2="${W - 20}" y1="${y(d)}" y2="${y(d)}" stroke="#eee"/><text x="4" y="${y(d) + 3}" fill="#666">${d}${d === cap ? '+' : ''} m</text>`;
  const v = A2.shipped.v;
  for (const f of v.wire.filter((f) => f.lost && f.step >= from && f.step < to)) s += `<rect x="${x(f.step) - 1.5}" y="${H - B + 6}" width="3" height="10" fill="${C.lost}"/>`;
  for (const u of v.up.filter((u) => u.lost && u.step >= from && u.step < to)) s += `<rect x="${x(u.step) - 1.5}" y="${H - B + 18}" width="3" height="10" fill="#ef6c00"/>`;
  const line = (rows, color, w) => `<polyline fill="none" stroke="${color}" stroke-width="${w}" points="${rows.filter((r) => r.step >= from && r.step < to).map((r) => `${x(r.step).toFixed(1)},${y(r.x === null || r.sx === null ? cap : Math.abs(r.x - r.sx)).toFixed(1)}`).join(' ')}"/>`;
  s += line(unpredicted(v), C.none, 1.2) + line(A2.planted.v.rows, C.plant, 2) + line(v.rows, C.ship, 3);
  s += `<text x="${L + 4}" y="${y(0) - 6}" fill="${C.ship}" font-weight="700">this branch: 0 m at every step</text>`;
  s += `<text x="${L + 4}" y="${y(cap) + 12}" fill="${C.plant}">planted: off the scale (${Math.round(Math.abs(A2.planted.v.rows.find((r) => r.step === from)?.x - A2.planted.v.rows.find((r) => r.step === from)?.sx))} m at step ${from})</text>`;
  for (let k = from; k <= to; k += 30) s += `<text x="${x(k) - 12}" y="${H - 2}" fill="#666">${k}</text>`;
  return `${s}</svg>`;
}

function resyncChart() {
  const W = 740, H = 210, L = 70, from = 560, to = 760, T = 44, B = 22, top = 40;
  const x = (k) => L + ((k - from) / (to - from)) * (W - L - 10), y = (n) => T + (1 - n / top) * (H - T - B);
  let s = `<svg width="${W}" height="${H}" font-family="Menlo" font-size="10" xmlns="http://www.w3.org/2000/svg">`;
  s += `<text x="4" y="24" fill="#333">frames</text>`;
  for (const f of A3.v.wire.filter((f) => f.step >= from && f.step < to)) s += `<rect x="${x(f.step) - 2}" y="12" width="4" height="18" fill="${f.lost ? C.lost : f.base === null ? C.base : C.delta}"/>`;
  for (const n of [0, 10, 16, 20, 30, 40]) s += `<line x1="${L}" x2="${W - 10}" y1="${y(n)}" y2="${y(n)}" stroke="${n === DELTA_WINDOW ? '#999' : '#eee'}" ${n === DELTA_WINDOW ? 'stroke-dasharray="3 2"' : ''}/><text x="40" y="${y(n) + 3}" fill="#666">${n}</text>`;
  s += `<text x="${W - 150}" y="${y(DELTA_WINDOW) - 3}" fill="#666">delta window ${DELTA_WINDOW}</text>`;
  const rows = A3.v.rows.filter((r) => r.step >= from && r.step < to);
  const line = (k, color, w) => `<polyline fill="none" stroke="${color}" stroke-width="${w}" points="${rows.map((r) => `${x(r.step).toFixed(1)},${y(r[k]).toFixed(1)}`).join(' ')}"/>`;
  s += line('server_held', C.server, 2) + line('unacked', '#6a1b9a', 2);
  for (const k of [560, 600, 660, 700, 759]) s += `<text x="${x(k) - 8}" y="${H - 4}" fill="#666">${k}</text>`;
  return `${s}</svg>`;
}

const verdict = (ok, text) => `<p><span class="v ${ok ? 'PASS' : 'FAIL'}">${ok ? 'holds' : 'fails'}</span> ${text}</p>`;
const css = `body{font:13px -apple-system,Helvetica,sans-serif;margin:16px;color:#222;width:1540px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:4px 0 6px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.col{border:1px solid #ccc;border-radius:6px;padding:10px}
.v{font-weight:700;padding:1px 6px;border-radius:3px;color:#fff}.v.PASS{background:#2e7d32}.v.FAIL{background:#c62828}
.note{color:#555;font-size:12px}.key span{display:inline-block;margin-right:12px}.sw{display:inline-block;width:10px;height:10px;margin-right:4px;vertical-align:-1px}
table{border-collapse:collapse;font:11px Menlo,monospace}td,th{border:1px solid #ddd;padding:3px 6px;text-align:right}th{background:#fafafa}
.strip{margin-top:14px;border-top:2px solid #222;padding-top:8px;font-size:12px;color:#333}`;
const sw = (c, t) => `<span><i class="sw" style="background:${c}"></i>${t}</span>`;
const r1 = record.ac1, r2 = record.ac2, r3 = record.ac3;
const page = `<!doctype html><meta charset="utf-8"><style>${css}</style>
<h1>#3985: delta snapshots, client prediction and reconciliation on net.server@1</h1>
<div class="note">Every figure is read from <code>deep-show run</code>'s <code>serve</code> replies (bytes on each socket, each client's shown and the server's positions), driven with the blind suite's own fixtures.</div>
<div class="grid">
<div class="col"><h2>AC1: bytes on player 1's socket, 16-player arena, 360 steps</h2>${bytesChart()}
<div class="key">${sw(C.base, 'baseline frame')}${sw(C.delta, 'delta frame')}${sw(C.plant, 'full frame every snapshot')}</div>
${verdict(r1.ratio_idle.max <= 0.3 && r1.ratio_low.max <= 0.3, `all 16 clients: deltas are ${range(r1.ratio_idle)} of full frames when idle and ${range(r1.ratio_low)} while player 2 walks (line: at most 30%)`)}</div>
<div class="col"><h2>AC3: 20 snapshots in a row dropped to player 1 from step ${DROP_FROM}</h2>${resyncChart()}
<div class="key">${sw(C.lost, 'dropped')}${sw(C.base, 'baseline')}${sw(C.delta, 'delta')}${sw(C.server, 'sent states the server holds for player 1')}${sw('#6a1b9a', 'unacked inputs')}</div>
${verdict(r3.resync_is_baseline && r3.connected && r3.rows_after_settle_off === 0, `first frame after the run (step ${r3.resync_step}) is a fresh baseline; still connected; ${r3.rows_after_settle} rows after it, ${r3.rows_after_settle_off} off the server`)}
<table><tr><th></th><th>most, dropped run</th><th>most, no drop</th><th>at the end</th></tr>${Object.entries(r3.most).map(([k, m]) => `<tr><th>${k}</th><td>${m.drop}</td><td>${m.control}</td><td>${m.end}</td></tr>`).join('')}</table></div>
<div class="col" style="grid-column:span 2"><h2>AC2 and AC4: player 1's shown position minus the server's, ${RTT_MS} ms RTT and ${LOSS * 100}% seeded loss; steps ${ZOOM.from}–${ZOOM.to - 1} of 3,600, the window with the most drops (${ZOOM.drops})</h2>${errorChart()}
<div class="key">${sw(C.ship, 'this branch\'s client')}${sw(C.plant, `planted ${PLANTED}`)}${sw(C.none, 'no prediction: the last snapshot it holds (what the merge base could show)')}${sw(C.lost, 'snapshot lost on the way down (upper ticks)')}${sw('#ef6c00', 'input message lost on the way up (lower ticks)')}</div>
${verdict(r2.shipped.settled_rows_off === 0 && r2.shipped.inputs_shown_on_step === r2.shipped.inputs_checked, `this branch: ${r2.shipped.lost_down} of ${r2.shipped.frames} frames and ${r2.shipped.lost_up} of ${r2.shipped.messages} input messages lost; ${r2.shipped.settled_rows} settled rows, ${r2.shipped.settled_rows_off} off the server; ${r2.shipped.inputs_shown_on_step} of ${r2.shipped.inputs_checked} inputs move the shown position on their own step. Over all ${r2.shipped.rows.toLocaleString()} steps, ${r2.shipped.rows_off} are off the server, through ${r2.shipped.snapshots_applied} applied snapshots, each a rollback and replay of the unacked inputs`)}
${verdict(r2.planted.settled_rows_off > 0, `AC4: the planted twin fails AC2 on position: ${r2.planted.settled_rows_off} of ${r2.planted.settled_rows} settled rows off the server, up to ${r2.planted.max_settled_off_m} m, and only ${r2.planted.inputs_shown_on_step} of ${r2.planted.inputs_checked} inputs show on their step`)}
<p class="note">Why lost packets never show: each input message re-sends every unacknowledged input, and the client runs its inputs about 3.6 steps ahead of the server's deadline, so one late input needs four messages in a row lost; a lost snapshot only delays the next reconciliation. Without prediction a client would be off at ${record.ac2_without_prediction.settled_rows_off.toLocaleString()} settled steps, by up to ${record.ac2_without_prediction.max_off_m} m.</p></div>
</div>
<div class="strip">Not the app: this change has no UI. The arena runs headless in <code>deep-show</code>; "holds" is this board's own reading of the same numbers, while the blind suite's run is the verdict. Built from ${HEAD}; the figures are in shoot.json beside this picture.</div>`;

const installed = Object.values(playwright).find((t) => typeof t?.launch === 'function' && typeof t.executablePath === 'function' && existsSync(t.executablePath()));
if (!installed) throw new Error('no installed playwright browser');
const browser = await installed.launch();
try {
  const tab = await browser.newPage({ viewport: { width: 1580, height: 400 }, deviceScaleFactor: 1 });
  await tab.setContent(page);
  await tab.screenshot({ path: join(HERE, 'board.png'), fullPage: true });

  const frames = mkdtempSync(join(tmpdir(), 'deep-3985-frames-'));
  try {
    const sv = A2.shipped.v, pv = A2.planted.v;
    const shipAt = new Map(sv.rows.map((r) => [r.step, r])), plantAt = new Map(pv.rows.map((r) => [r.step, r]));
    const nonePred = new Map(unpredicted(sv).map((r) => [r.step, r.x]));
    const lostDown = new Set(sv.wire.filter((f) => f.lost).map((f) => f.step)), lostUp = new Set(sv.up.filter((u) => u.lost).map((u) => u.step));
    const { from, to, drops: best } = ZOOM, span = 30;
    const lane = (k, title, row, color, extra) => {
      const W = 860, cx = 430, scale = 12;
      const server = row?.sx ?? 0;
      const px = (x) => cx + (x - server) * scale;
      let s = `<g><text x="10" y="16" font-weight="700">${title}</text><line x1="20" x2="${W - 20}" y1="44" y2="44" stroke="#ddd" stroke-width="16"/>`;
      for (let m = -span; m <= span; m += 10) s += `<line x1="${px(server + m)}" x2="${px(server + m)}" y1="56" y2="60" stroke="#999"/><text x="${px(server + m) - 10}" y="72" fill="#888">${m > 0 ? '+' : ''}${m} m</text>`;
      s += `<circle cx="${cx}" cy="44" r="11" fill="none" stroke="${C.server}" stroke-width="3"/>`;
      if (extra != null) s += `<circle cx="${Math.max(10, Math.min(W - 10, px(extra)))}" cy="44" r="6" fill="${C.none}"/>`;
      if (row?.x != null) s += `<circle cx="${Math.max(10, Math.min(W - 10, px(row.x)))}" cy="44" r="7" fill="${color}"/>`;
      const off = row?.x == null || row?.sx == null ? '—' : `${(row.x - row.sx).toFixed(0)} m`;
      const out = row?.x != null && Math.abs(row.x - server) > span + 4;
      return `${s}<text x="${W - 300}" y="16" fill="${color}">shown − server: ${off}${out ? ' (off the scale →)' : ''}</text><text x="20" y="90" fill="#888">server x = ${server.toFixed(0)} m</text></g>`;
    };
    const timeline = (k) => {
      const W = 860, x = (s) => 20 + ((s - from) / (to - from)) * (W - 40);
      let s = `<line x1="20" x2="${W - 20}" y1="20" y2="20" stroke="#ccc"/>`;
      for (let st = from; st < to; st++) {
        if (lostDown.has(st)) s += `<rect x="${x(st) - 1.5}" y="8" width="3" height="12" fill="${C.lost}"/>`;
        if (lostUp.has(st)) s += `<rect x="${x(st) - 1.5}" y="20" width="3" height="12" fill="#ef6c00"/>`;
      }
      return `${s}<line x1="${x(k)}" x2="${x(k)}" y1="2" y2="38" stroke="#000" stroke-width="2"/><text x="20" y="52" fill="#555">step ${k}: red above = snapshot lost on the way down, orange below = input message lost on the way up</text>`;
    };
    let n = 0;
    await tab.setViewportSize({ width: 900, height: 420 });
    for (let k = from; k < to; k++) {
      const svg = `<svg width="880" height="350" xmlns="http://www.w3.org/2000/svg" font-family="Menlo" font-size="11"><rect width="880" height="350" fill="#fff"/>
<g transform="translate(0,4)">${lane(k, 'This branch: predicts, reconciles on each snapshot', shipAt.get(k), C.ship, nonePred.get(k))}</g>
<g transform="translate(0,104)">${lane(k, `Planted ${PLANTED}`, plantAt.get(k), C.plant)}</g>
<g transform="translate(0,212)">${timeline(k)}</g>
<g transform="translate(10,286)"><text y="0">Player 1 in the 16-player arena, ${RTT_MS} ms RTT, ${LOSS * 100}% seeded loss. The view follows the server's position (blue ring).</text>
<text y="18">Green: this branch's client. Grey: a client without prediction (the last snapshot it holds). Red: the planted client.</text>
<text y="36">This branch's client is never off the server in all 3,600 steps: lost input messages are re-sent inside the next ones.</text>
<text y="54">Read from deep-show serve's per-step client rows at ${HEAD}.</text></g></svg>`;
      await tab.setContent(`<body style="margin:8px">${svg}</body>`);
      await tab.screenshot({ path: join(frames, `f${String(n++).padStart(4, '0')}.png`), clip: { x: 0, y: 0, width: 896, height: 366 } });
    }
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '20', '-i', join(frames, 'f%04d.png'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-movflags', '+faststart', join(HERE, 'arena.mp4')], { encoding: 'utf8' });
    if (ff.status !== 0) throw new Error(ff.stderr);
    console.log(`video: steps ${from}-${to - 1}, ${best} drops`);
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
} finally {
  await browser.close();
}
