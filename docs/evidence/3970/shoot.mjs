import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { MOVE_ENTRY, ROUND_TRIP, SEEK_TO, bakeCall, worldOf, writeCellDisk } from '../../../tests/acceptance/3970/fixtures.mjs';

const [bin, out] = process.argv.slice(2);
if (!bin || !out) {
  console.error('use: node docs/evidence/3970/shoot.mjs <deep-logic> <out folder>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), 'deep-3970-shoot-'));
const world = worldOf();
const disk = writeCellDisk(join(scratch, 'disk'), world);

function bake(planted) {
  const call = bakeCall(ROUND_TRIP, world, disk, { track: [MOVE_ENTRY], seeks: [{ to: SEEK_TO }] });
  const ran = spawnSync(bin, planted ? ['--planted', planted] : [], { input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 2 ** 31 });
  const reply = JSON.parse(ran.stdout.trim().split('\n')[0]);
  if (!reply.ok) throw new Error(`${planted ?? 'shipped'}: ${ran.stdout.slice(0, 400)}`);
  return reply;
}

const runs = [
  ['shipped', bake()],
  ['planted: cells_unload_keeps_colliders', bake('cells_unload_keeps_colliders')],
  ['planted: cells_unload_discards_props', bake('cells_unload_discards_props')],
];
const lanes = runs.map(([name, reply]) => ({
  name,
  meters: reply.meters?.cells ?? {},
  seek: reply.seeks?.[0]?.resident?.cells,
  rows: reply.steps.map((s) => ({ row: s.items.cells, pos: s.arrays['walk.pos'][0] })),
}));
writeFileSync(join(out, 'rows.json'), JSON.stringify(lanes.map(({ name, meters, seek, rows }) => ({ name, meters, seek_400: seek, at: Object.fromEntries([49, 60, 400, 900, 1200].map((k) => [k, rows[k]])) })), null, 1));

const page = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#11151c;color:#dde3ea;font:14px -apple-system,Helvetica,sans-serif">
<canvas id=c width=1280 height=820></canvas><script>
const lanes = ${JSON.stringify(lanes)};
const c = document.getElementById('c'), g = c.getContext('2d');
const S = 9, X0 = 60, laneH = 245, TOP = 70;
const key = (cell) => cell.join(',');
window.draw = (k, caption) => {
  g.fillStyle = '#11151c'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#dde3ea'; g.font = 'bold 20px sans-serif';
  g.fillText('#3970 world.cells@1: step ' + k + ' of 1200' + (caption ? '  ·  ' + caption : ''), X0, 34);
  g.font = '12px sans-serif'; g.fillStyle = '#8b96a5';
  g.fillText('Drawn from the real deep-logic bake reply (steps[k].items.cells and walk.pos); top-down x/z, 20 m cells. Not the app.', X0, 54);
  lanes.forEach((lane, li) => {
    const y0 = TOP + li * laneH, { row, pos } = lane.rows[k];
    const resident = new Set(row.active.map((a) => key(a.cell)));
    g.fillStyle = '#dde3ea'; g.font = 'bold 14px sans-serif'; g.fillText(lane.name, X0, y0 + 14);
    for (let cx = 0; cx < 6; cx++) {
      const on = resident.has(cx + ',0');
      g.fillStyle = on ? '#1d3b2a' : '#1a1e26'; g.fillRect(X0 + cx * 20 * S, y0 + 24, 20 * S - 2, 20 * S - 2);
      g.fillStyle = on ? '#7fd69a' : '#5a6372'; g.font = '12px sans-serif';
      g.fillText('[' + cx + ',0] ' + (on ? 'resident' : 'unloaded'), X0 + cx * 20 * S + 6, y0 + 40);
    }
    const px = (x) => X0 + x * S, pz = (z) => y0 + 24 + z * S;
    for (const col of row.colliders) {
      const leaked = !resident.has(key(col.cell));
      g.strokeStyle = leaked ? '#ff4d4d' : '#c9b37a'; g.lineWidth = leaked ? 3 : 1.5;
      g.strokeRect(px(col.pos[0] - col.size[0] / 2), pz(col.pos[2] - col.size[2] / 2), col.size[0] * S, Math.max(col.size[2] * S, 3));
    }
    for (const p of row.probes) { g.strokeStyle = '#6fb6ff'; g.lineWidth = 1; g.beginPath(); g.arc(px(p.pos[0]), pz(p.pos[2]), 4, 0, 7); g.stroke(); }
    for (const e of row.emitters) { g.fillStyle = '#c38bff'; g.beginPath(); g.moveTo(px(e.pos[0]), pz(e.pos[2]) - 5); g.lineTo(px(e.pos[0]) + 5, pz(e.pos[2]) + 4); g.lineTo(px(e.pos[0]) - 5, pz(e.pos[2]) + 4); g.fill(); }
    for (const p of row.props) {
      g.fillStyle = '#ff9f43'; g.fillRect(px(p.pos[0]) - 6, pz(p.pos[2]) - 6, 12, 12);
      g.font = '11px monospace'; g.fillText(p.id + ' (' + p.pos.join(', ') + ')', px(p.pos[0]) + 9, pz(p.pos[2]) + 4);
    }
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px(pos[0]), pz(pos[2]), 5, 0, 7); g.fill();
    const leaked = row.colliders.filter((col) => !resident.has(key(col.cell))).length;
    g.font = '12px monospace'; g.fillStyle = leaked ? '#ff4d4d' : '#dde3ea';
    g.fillText('active ' + row.active.length + '  colliders ' + row.colliders.length + (leaked ? ' (' + leaked + ' of unloaded cells)' : '') + '  probes ' + row.probes.length + '  emitters ' + row.emitters.length + '  props ' + row.props.length + '  deep_hash ' + row.deep_hash, X0, y0 + 24 + 20 * S + 18);
  });
  g.font = '12px sans-serif';
  [['#c9b37a', 'collider'], ['#ff4d4d', 'collider of an unloaded cell'], ['#6fb6ff', 'light probe'], ['#c38bff', 'audio emitter'], ['#ff9f43', 'prop'], ['#ffffff', 'walker (anchor)']].forEach(([col, t], i) => {
    g.fillStyle = col; g.fillRect(X0 + i * 190, 800, 12, 12); g.fillStyle = '#8b96a5'; g.fillText(t, X0 + i * 190 + 18, 810);
  });
};
</script>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1280, height: 820 } });
await tab.setContent(page);
const stills = [[49, 'crate at the document pose', 'a-step-49-before-move'], [60, 'after the prop entry', 'b-step-60-moved'], [400, '[0,0] unloaded', 'c-step-400-unloaded'], [900, '[0,0] reloaded', 'd-step-900-reloaded'], [1200, 'last step', 'e-step-1200-last']];
for (const [k, caption, name] of stills) {
  await tab.evaluate(([k, caption]) => window.draw(k, caption), [k, caption]);
  await tab.screenshot({ path: join(out, `${name}.png`) });
}
const frames = join(scratch, 'frames');
mkdirSync(frames);
let n = 0;
for (let k = 0; k <= 1200; k += 6) {
  await tab.evaluate((k) => window.draw(k, ''), k);
  await tab.screenshot({ path: join(frames, `${String(n++).padStart(4, '0')}.png`) });
}
await browser.close();
const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '20', '-i', join(frames, '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', join(out, 'round-trip.mp4')], { encoding: 'utf8' });
if (ff.status !== 0) throw new Error(ff.stderr);
rmSync(scratch, { recursive: true, force: true });
console.log(JSON.stringify(lanes.map(({ name, meters }) => ({ name, meters }))));
