const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function texts(tree) {
  const found = [];
  (function walk(node) {
    if (typeof node === 'string') { found.push(node); return; }
    if (!isObject(node)) return;
    if (typeof node.text === 'string') found.push(node.text);
    (Array.isArray(node.children) ? node.children : []).forEach(walk);
  })(tree);
  return found;
}

const near = (pixels, at, [r, g, b], tolerance) => Math.abs(pixels[at] - r) <= tolerance && Math.abs(pixels[at + 1] - g) <= tolerance && Math.abs(pixels[at + 2] - b) <= tolerance;

export function region(png, [x, y, w, h], scale, margin = 0) {
  const left = Math.max(0, Math.floor((x - margin) * scale)), top = Math.max(0, Math.floor((y - margin) * scale));
  const right = Math.min(png.width, Math.ceil((x + w + margin) * scale)), bottom = Math.min(png.height, Math.ceil((y + h + margin) * scale));
  return { left, top, right, bottom, count: Math.max(0, right - left) * Math.max(0, bottom - top) };
}

export function shareNear(png, area, scale, color, tolerance = 12) {
  const box = region(png, area, scale);
  if (!box.count) return 0;
  let hits = 0;
  for (let py = box.top; py < box.bottom; py++) for (let px = box.left; px < box.right; px++) {
    if (near(png.pixels, (py * png.width + px) * png.channels, color, tolerance)) hits++;
  }
  return hits / box.count;
}

export function changedPixels(before, after, area, scale, margin) {
  if (before.width !== after.width || before.height !== after.height) return Infinity;
  const box = region(before, area, scale, margin);
  let changed = 0;
  for (let py = box.top; py < box.bottom; py++) for (let px = box.left; px < box.right; px++) {
    const a = (py * before.width + px) * before.channels, b = (py * after.width + px) * after.channels;
    const delta = Math.abs(before.pixels[a] - after.pixels[b]) + Math.abs(before.pixels[a + 1] - after.pixels[b + 1]) + Math.abs(before.pixels[a + 2] - after.pixels[b + 2]);
    if (delta > 24) changed++;
  }
  return changed;
}

export const groundOf = (png) => { const at = (10 * png.width + 10) * png.channels; return [png.pixels[at], png.pixels[at + 1], png.pixels[at + 2]]; };

export const MARK_MARGIN = 12;
export const MARK_PIXELS = 200;

export function staleProblems(want, seen) {
  const problems = [];
  const say = (kind, text) => problems.push({ kind, text: `panel ${want.id}: ${text}` });
  const { ready, updates, fourth, fifth, after, page, pngs } = seen;  if (ready?.ready !== true) { say('ran', `the served check never said it was ready: ${JSON.stringify(ready)}`); return problems; }
  updates.forEach((reply, at) => { if (!isObject(reply?.tree)) say('ran', `update ${at + 2} brought no tree: ${JSON.stringify(reply).slice(0, 300)}`); });
  if (fourth?.panel !== want.id) say('ran', `after its fourth update, \`shown\` names ${JSON.stringify(fourth?.panel ?? null)}, not the panel: ${JSON.stringify(fourth).slice(0, 300)}`);
  if (!texts(fourth?.tree).includes(want.text(4))) say('ran', `after its fourth update, the window's tree doesn't hold "${want.text(4)}": ${JSON.stringify(texts(fourth?.tree))}`);
  if (fourth?.stale !== false) say('ran', `its fourth update went through and the check marks it ${JSON.stringify(fourth?.stale ?? null)}, not stale: false`);
  if (!pngs.fourth) say('ran', 'after its fourth update, `shown` wrote no render');
  else if (shareNear(pngs.fourth, want.area, want.scale, want.fills[3]) < 0.8) say('ran', `after its fourth update, its area isn't drawn in the fourth tree's fill ${JSON.stringify(want.fills[3])}`);
  if (problems.length) return problems;

  if (!seen.threw) say('ran', 'its fifth update brought no reply at all');
  const ground = groundOf(pngs.fourth);
  for (const [name, shown, png] of [['right after its fifth update threw', fifth, pngs.fifth], ['a frame later', after, pngs.after]]) {
    if (!shown) { say('ran', `${name}, \`shown\` gave nothing`); continue; }
    if (shown.panel !== want.id) say('ran', `${name}, \`shown\` names ${JSON.stringify(shown.panel ?? null)}, not the panel`);
    const held = texts(shown.tree);
    if (!held.includes(want.text(4))) say('blank', `${name}, the window no longer shows its fourth tree: it holds ${JSON.stringify(held)}, not "${want.text(4)}"`);
    if (!png) { say('ran', `${name}, \`shown\` wrote no render`); continue; }
    const empty = shareNear(png, want.area, want.scale, ground);
    if (empty >= 0.98) say('blank', `${name}, its area is ${Math.round(empty * 100)}% the window's ground ${JSON.stringify(ground)}: the panel went blank`);
    else if (1 - empty < 0.5) say('blank', `${name}, only ${Math.round((1 - empty) * 100)}% of its area is drawn: its fourth tree isn't kept`);
    if (shown.stale !== true) say('unmarked', `${name}, the check says stale is ${JSON.stringify(shown.stale ?? null)}: the last good tree is shown as current`);
    const changed = changedPixels(pngs.fourth, png, want.area, want.scale, MARK_MARGIN);
    if (changed < MARK_PIXELS) say('unmarked', `${name}, the window draws its fourth tree as it did before (${changed} device pixels changed in and around its area): no stale mark is drawn`);
  }

  const lines = page.filter((line) => line.panel === want.id);
  if (lines.length === 0) say('page', `the error its fifth update threw never reached its author's page: the page holds ${JSON.stringify(page).slice(0, 300)}`);
  else if (lines.length > 1) say('page', `the error reached its author's page ${lines.length} times, not once: ${JSON.stringify(lines).slice(0, 300)}`);
  for (const line of lines.slice(0, 1)) {
    if (typeof line.error !== 'string' || !line.error.includes(want.error)) say('page', `its author's page reads ${JSON.stringify(line.error ?? null)}, not the error its script threw, "${want.error}"`);
  }
  if (page.length !== lines.length) say('page', `its author's page holds lines naming no panel or another one: ${JSON.stringify(page).slice(0, 300)}`);
  return problems;
}
