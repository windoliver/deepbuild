import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import {
  ARENA_PLAYERS, ARENA_STEPS, CARD_PLAYERS, CARD_STEPS, CELLS_PER_TEAM, CROSSING_STEP, FOG_PLAYERS, FOG_STEPS, RADIUS, STATIONS, TEAM_OF_PLAYER, TOKEN,
  arenaPiece, beaconOf, cardId, cardsPiece, fogPiece, moverX, seatedPeers, seenId,
} from '../../../tests/acceptance/3984/fixtures.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const FLICKS = 705_600_000;
const PLANTED = 'server_broadcasts_full_state';

const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'], { cwd: REPO, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr.slice(-2000));
const BIN = join(REPO, 'target', 'debug', 'deep-show');

function serve(piece, steps, peers, planted) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3984-shoot-'));
  try {
    const h = createHash('sha256').update(piece.program.bytes).digest('hex');
    mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), piece.program.bytes);
    const sc = {
      evidence,
      sessions: { 'sess-3984': { thread: 'thread-3984', name: 'Evidence for #3984', process: { pid: 4100, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 }],
      panels: { main: { rect: [0, 0, 640, 360] } }, docs: { [piece.id]: { panel: 'main' } }, clock: { refresh_hz: 60, lead: 0, check: 0 },
      ...(planted ? { planted } : {}),
      calls: [
        { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: piece.id, document: piece.doc, include: ['issues'], at: Math.round(0.001 * FLICKS) },
        { call: 'serve', doc: piece.id, steps, tokens: [TOKEN], peers, packets: [], visible_at: [], check: 'net.visibility_leak', at: Math.round(0.051 * FLICKS) },
      ],
    };
    const r = spawnSync(BIN, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (r.status !== 0) throw new Error(`deep-show run exited ${r.status}: ${r.stdout.slice(0, 800)} ${r.stderr.slice(-800)}`);
    const answer = JSON.parse(r.stdout.trim());
    const [shown, reply] = answer.replies;
    if (shown.outcome !== 'presented') throw new Error(`not presented: ${JSON.stringify(shown).slice(0, 800)}`);
    if (reply.code) throw new Error(`serve refused: ${JSON.stringify(reply).slice(0, 800)}`);
    const peersOut = new Map(reply.peers.map((p) => [p.peer, p.wire.map((f) => ({ step: f.step, bytes: Buffer.from(f.bytes, 'base64') }))]));
    return { peers: peersOut, check: reply.check };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function tagged(bytes, base) {
  const out = new Set();
  const inBand = (v) => Number.isInteger(v) && v >= base && v < base + 1_000_000;
  for (let i = 0; i + 8 <= bytes.length; i++) for (const v of [bytes.readDoubleLE(i), Number(bytes.readBigInt64LE(i))]) if (inBand(v)) out.add(v);
  for (const m of bytes.toString('latin1').matchAll(/\d+/g)) if (inBand(Number(m[0]))) out.add(Number(m[0]));
  return out;
}

const stepsCarrying = (wire, base) => wire.filter((f) => tagged(f.bytes, base).size > 0).map((f) => f.step);
const bytesPerFrame = (wire) => Math.round(wire.reduce((n, f) => n + f.bytes.length, 0) / Math.max(1, wire.length));

function cards(planted) {
  const s = serve(cardsPiece(), CARD_STEPS, seatedPeers(CARD_PLAYERS), planted);
  const grid = [];
  for (let socket = 1; socket <= CARD_PLAYERS; socket++) {
    const wire = s.peers.get(socket);
    grid.push(Array.from({ length: CARD_PLAYERS }, (_, o) => new Set([...wire.flatMap((f) => [...tagged(f.bytes, cardId(o + 1, 0))])]).size));
  }
  return { grid, check: s.check, bytes: bytesPerFrame(s.peers.get(1)) };
}

function arena(planted) {
  const s = serve(arenaPiece(), ARENA_STEPS, seatedPeers(ARENA_PLAYERS), planted);
  const wire = s.peers.get(1);
  const carried = Array.from({ length: ARENA_PLAYERS }, (_, i) => stepsCarrying(wire, beaconOf(i + 1, 0)));
  return { carried, check: s.check, bytes: bytesPerFrame(wire) };
}

function fog(planted) {
  const s = serve(fogPiece(), FOG_STEPS, seatedPeers(FOG_PLAYERS), planted);
  const grid = [];
  for (let socket = 1; socket <= FOG_PLAYERS; socket++) {
    const wire = s.peers.get(socket);
    grid.push(Array.from({ length: 2 * CELLS_PER_TEAM }, (_, c) => stepsCarrying(wire, seenId(c, 0)).length));
  }
  return { grid, check: s.check, bytes: bytesPerFrame(s.peers.get(1)) };
}

const runs = {};
for (const [name, planted] of [['shipped', undefined], ['planted', PLANTED]]) {
  runs[name] = { cards: cards(planted), arena: arena(planted), fog: fog(planted) };
}

const summary = (c) => ({ kind: c.kind, verdict: c.verdict, failures: c.failures.length, first: c.failures.slice(0, 3) });
const record = Object.fromEntries(Object.entries(runs).map(([k, r]) => [k, {
  cards: { grid: r.cards.grid, bytes_per_frame: r.cards.bytes, check: summary(r.cards.check) },
  arena: { first_step_carrying: r.arena.carried.map((s) => s[0] ?? null), steps_carrying: r.arena.carried.map((s) => s.length), bytes_per_frame: r.arena.bytes, check: summary(r.arena.check) },
  fog: { grid: r.fog.grid, bytes_per_frame: r.fog.bytes, check: summary(r.fog.check) },
}]));
writeFileSync(join(HERE, 'shoot.json'), `${JSON.stringify(record, null, 1)}\n`);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const verdict = (c) => `<span class="v ${c.verdict}">${c.verdict}</span> ${c.failures.length ? `${c.failures.length.toLocaleString()} failures, first: <code>${esc(JSON.stringify(c.failures[0]))}</code>` : 'no failure'}`;
const heat = (v, max, own) => `<td class="${v === 0 ? 'zero' : own ? 'own' : 'leak'}" style="--a:${(0.25 + 0.75 * v / max).toFixed(2)}">${v.toLocaleString()}</td>`;

function cardsTable(r) {
  const head = `<tr><th>socket ↓ / owner →</th>${Array.from({ length: CARD_PLAYERS }, (_, o) => `<th>P${o + 1}'s IDs</th>`).join('')}</tr>`;
  const rows = r.grid.map((row, s) => `<tr><th>player ${s + 1}</th>${row.map((v, o) => heat(v, CARD_STEPS, o === s)).join('')}</tr>`).join('');
  return `<table>${head}${rows}</table>`;
}

function fogTable(r) {
  const head = `<tr><th>socket ↓ / cell →</th>${Array.from({ length: 2 * CELLS_PER_TEAM }, (_, c) => `<th>${c}<br><small>team ${Math.floor(c / CELLS_PER_TEAM) + 1}</small></th>`).join('')}</tr>`;
  const rows = r.grid.map((row, s) => `<tr><th>player ${s + 1}<br><small>team ${TEAM_OF_PLAYER[s]}</small></th>${row.map((v, c) => heat(v, FOG_STEPS, Math.floor(c / CELLS_PER_TEAM) + 1 === TEAM_OF_PLAYER[s])).join('')}</tr>`).join('');
  return `<table>${head}${rows}</table>`;
}

function arenaChart(r) {
  const W = 720, rowH = 14, left = 70, top = 10;
  const x = (k) => left + (k / ARENA_STEPS) * (W - left - 10);
  let svg = `<svg width="${W}" height="${top + ARENA_PLAYERS * rowH + 30}" xmlns="http://www.w3.org/2000/svg" font-family="Menlo" font-size="10">`;
  r.carried.forEach((steps, i) => {
    const y = top + i * rowH;
    svg += `<text x="4" y="${y + 10}" fill="#333">P${i + 1}${i === 0 ? ' (self)' : i === 1 ? ' (walks)' : ''}</text>`;
    svg += `<rect x="${left}" y="${y + 2}" width="${W - left - 10}" height="${rowH - 4}" fill="#f3f3f3"/>`;
    for (const k of steps) svg += `<rect x="${x(k).toFixed(1)}" y="${y + 2}" width="${(x(k + 1) - x(k) + 0.3).toFixed(2)}" height="${rowH - 4}" fill="${i === 0 ? '#2e7d32' : i === 1 && k >= CROSSING_STEP ? '#1565c0' : '#c62828'}"/>`;
  });
  const yEnd = top + ARENA_PLAYERS * rowH;
  svg += `<line x1="${x(CROSSING_STEP)}" x2="${x(CROSSING_STEP)}" y1="${top}" y2="${yEnd}" stroke="#000" stroke-dasharray="3 2"/>`;
  svg += `<text x="${x(CROSSING_STEP) + 3}" y="${yEnd + 12}">step ${CROSSING_STEP}: P2 inside ${RADIUS} m</text>`;
  for (const k of [0, 60, 120, 180, 239]) svg += `<text x="${x(k) - 6}" y="${yEnd + 24}" fill="#666">${k}</text>`;
  return `${svg}</svg>`;
}

const css = `body{font:13px -apple-system,Helvetica,sans-serif;margin:16px;color:#222;width:1560px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 6px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}.col{border:1px solid #ccc;border-radius:6px;padding:10px}.col h2:first-child{margin-top:0}
table{border-collapse:collapse;font:11px Menlo,monospace}td,th{border:1px solid #ddd;padding:3px 6px;text-align:center}th{background:#fafafa;font-weight:600}
td.zero{color:#999}td.own{background:rgba(46,125,50,var(--a));color:#fff}td.leak{background:rgba(198,40,40,var(--a));color:#fff}
.v{font-weight:700;padding:1px 6px;border-radius:3px;color:#fff}.v.PASS{background:#2e7d32}.v.FAIL{background:#c62828}code{font-size:10px;word-break:break-all}
.note{color:#555;font-size:12px}.strip{margin-top:14px;border-top:2px solid #222;padding-top:8px;font-size:12px;color:#333}`;
const column = (name, title, r) => `<div class="col"><h2>${title}</h2>
<h2>AC1 hand.cards (owner): distinct card IDs seen per socket over ${CARD_STEPS.toLocaleString()} steps</h2>${cardsTable(r.cards)}<p>${verdict(r.cards.check)}<br><span class="note">player 1's frame: ${r.cards.bytes} B on average</span></p>
<h2>AC2 player 1's socket: steps carrying each player's beacon (radius ${RADIUS} m)</h2>${arenaChart(r.arena)}<p>${verdict(r.arena.check)}<br><span class="note">player 1's frame: ${r.arena.bytes} B on average</span></p>
<h2>AC3 fog.seen (team): steps each cell reached each socket, of ${FOG_STEPS}</h2>${fogTable(r.fog)}<p>${verdict(r.fog.check)}</p></div>`;
const page = `<!doctype html><meta charset="utf-8"><style>${css}</style><h1>#3984: what crossed each player's socket</h1>
<div class="note">Every number is read from the bytes <code>deep-show run</code>'s <code>serve</code> captured per connection (<code>wire</code>), searched as the blind suite searches them (8-byte LE f64, LE i64 or decimal text). Green: the player's own (or its team's, or inside the radius); red: hidden data that crossed.</div>
<div class="cols">${column('planted', `Before: planted <code>${PLANTED}</code> (the merge base's full-state broadcast)`, runs.planted)}${column('shipped', 'After: this branch\'s server, masks applied before serialization', runs.shipped)}</div>
<div class="strip">Not the app: this change has no UI. Rows are sockets; in AC2 rows are whose beacon reached player 1. Built from this branch at ${spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).stdout.trim()}; the figures are in shoot.json beside this picture.</div>`;

const browser = await chromium.launch();
try {
  const tab = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  await tab.setContent(page);
  await tab.screenshot({ path: join(HERE, 'sockets.png'), fullPage: true });

  const frames = mkdtempSync(join(tmpdir(), 'deep-3984-frames-'));
  try {
    const seenAt = (r, k) => r.arena.carried.map((steps) => steps.includes(k));
    const scale = 2.2, cx = 210, cy = 210;
    const field = (r, k, title) => {
      const seen = seenAt(r, k);
      let s = `<svg width="420" height="460" xmlns="http://www.w3.org/2000/svg" font-family="Menlo" font-size="11"><rect width="420" height="460" fill="#fff"/>`;
      s += `<text x="10" y="18" font-size="13" font-weight="700">${title}</text>`;
      s += `<circle cx="${cx}" cy="${cy + 20}" r="${RADIUS * scale}" fill="#e3f2fd" stroke="#1565c0" stroke-dasharray="4 3"/>`;
      s += `<text x="${cx + 4}" y="${cy + 20 - RADIUS * scale - 4}" fill="#1565c0">${RADIUS} m</text>`;
      const spots = new Map();
      STATIONS.forEach((p, i) => {
        const px = i === 1 ? moverX(k) : p[0];
        const key = `${px.toFixed(2)},${p[2]}`;
        if (!spots.has(key)) spots.set(key, { px, pz: p[2], players: [] });
        spots.get(key).players.push(i);
      });
      for (const { px, pz, players } of spots.values()) {
        const x = cx + px * scale, y = cy + 20 + pz * scale;
        const any = players.some((i) => seen[i] || i === 0);
        const fill = players.includes(0) ? '#2e7d32' : players.some((i) => seen[i]) ? (Math.hypot(px, pz) < RADIUS ? '#1565c0' : '#c62828') : '#bbb';
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${any ? 8 : 6}" fill="${fill}"/><text x="${(x + 10).toFixed(1)}" y="${(y + 4).toFixed(1)}" fill="#333">${players.map((i) => i + 1).join('+')}</text>`;
      }
      const n = seen.filter((v, i) => v && i > 0).length;
      s += `<text x="10" y="432">step ${k}: P2 at ${moverX(k).toFixed(2)} m</text>`;
      s += `<text x="10" y="448">player 1's socket carries ${n} other player${n === 1 ? '' : 's'}</text></svg>`;
      return s;
    };
    const legend = `<div style="font:12px -apple-system;margin-top:6px;border-top:2px solid #222;padding-top:4px;width:860px">Player 1's socket in the 16-player arena, from serve's captured bytes. Green: player 1. Blue: a beacon that crossed, inside ${RADIUS} m. Red: one that crossed from outside. Grey: none crossed.</div>`;
    let n = 0;
    for (let k = 110; k < ARENA_STEPS; k++) {
      await tab.setViewportSize({ width: 880, height: 520 });
      await tab.setContent(`<body style="margin:8px"><div style="display:flex;gap:16px">${field(runs.planted, k, 'Before: planted full-state broadcast')}${field(runs.shipped, k, 'After: masked before serialization')}</div>${legend}</body>`);
      await tab.screenshot({ path: join(frames, `f${String(n++).padStart(4, '0')}.png`), clip: { x: 0, y: 0, width: 880, height: 510 } });
      if (k === CROSSING_STEP) await tab.screenshot({ path: join(HERE, 'arena-crossing.png'), clip: { x: 0, y: 0, width: 880, height: 510 } });
    }
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', join(frames, 'f%04d.png'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-movflags', '+faststart', join(HERE, 'arena.mp4')], { encoding: 'utf8' });
    if (ff.status !== 0) throw new Error(ff.stderr);
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(record));
