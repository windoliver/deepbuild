import { createHash } from 'node:crypto';
import { decodePng } from './png.mjs';

const PLANT = process.env.DEEP_2376_PLANT;
const MOST = 256;
const FORMS = ['.gpl', '.hex', '.pal', '.act', '.png'];

class Refused extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const unreadable = (message) => new Refused('palette.unreadable', message);
const hexOf = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

function linesOf(file) {
  return file.toString('utf8').split(/\r?\n/).map((text, i) => ({ text, line: i + 1 }));
}

function channel(text, where) {
  if (!/^\d{1,3}$/.test(text) || Number(text) > 255) throw unreadable(`${where} isn't a color: ${JSON.stringify(text)} is no channel value from 0 to 255`);
  return Number(text);
}

function entryOf(values, where, label) {
  const [r, g, b, a = 255] = values.map((v) => channel(v, where));
  if (a !== 0 && a !== 255) throw unreadable(`${where} has alpha ${a}: a palette holds opaque colors, and only alpha 0 marks an entry transparent`);
  return { color: hexOf(r, g, b), where, transparent: a === 0, ...(label !== undefined && { label }) };
}

function gpl(file) {
  const lines = linesOf(file);
  const rgba = lines.some(({ text }) => /^Channels:\s*RGBA\s*$/i.test(text.trim()));
  const entries = [];
  let name;
  for (const { text, line } of lines) {
    const t = text.trim();
    if (!t || t.startsWith('#') || (line === 1 && t === 'GIMP Palette') || /^(Columns|Channels):/i.test(t)) continue;
    if (/^Name:/i.test(t)) { name = t.slice(5).trim(); continue; }
    const words = t.split(/\s+/);
    const count = rgba ? 4 : 3;
    if (words.length < count) throw unreadable(`line ${line} isn't a color: ${JSON.stringify(text)} holds ${words.length} of the ${count} channel values${rgba ? ' its Channels: RGBA header asks for' : ''}`);
    const label = t.replace(new RegExp(`^(\\S+\\s+){${count - 1}}\\S+\\s*`), '');
    entries.push(entryOf(words.slice(0, count), `line ${line}`, label));
  }
  return { entries, name };
}

function hex(file) {
  const entries = [];
  for (const { text, line } of linesOf(file)) {
    const t = text.trim();
    if (!t) continue;
    if (!/^#?[0-9a-fA-F]{6}$/.test(t)) throw unreadable(`line ${line} isn't a color: ${JSON.stringify(text)} is not six hex digits, with or without a leading #`);
    const v = parseInt(t.replace('#', ''), 16);
    entries.push({ color: hexOf(v >> 16, (v >> 8) & 255, v & 255), where: `line ${line}`, transparent: false });
  }
  return { entries };
}

function pal(file) {
  const lines = linesOf(file).filter(({ text }) => text.trim());
  if (lines[0]?.text.trim() !== 'JASC-PAL') throw unreadable(`line 1 isn't the header JASC-PAL that starts a .pal file`);
  const said = lines[2]?.text.trim() ?? '';
  if (!/^\d+$/.test(said)) throw unreadable(`line ${lines[2]?.line ?? 3} isn't a count of colors: ${JSON.stringify(said)}`);
  const colors = lines.slice(3);
  if (Number(said) !== colors.length) throw unreadable(`the count line says ${Number(said)} over ${colors.length} colors`);
  return {
    entries: colors.map(({ text, line }) => {
      const words = text.trim().split(/\s+/);
      if (words.length !== 3 && words.length !== 4) throw unreadable(`line ${line} isn't a color: ${JSON.stringify(text)} holds ${words.length} values, not red, green, blue and an optional alpha`);
      return entryOf(words, `line ${line}`);
    }),
  };
}

function act(file) {
  if (file.length !== 768 && file.length !== 772) throw unreadable(`the .act file is ${file.length} bytes, not 768 (256 colors) or 772 (256 colors, a count and a transparent index)`);
  const count = file.length === 772 ? file.readUInt16BE(768) : 256;
  const clear = file.length === 772 ? file.readUInt16BE(770) : 0xffff;
  if (count > 256) throw unreadable(`the .act file's count is ${count}, past its 256 entries`);
  const [r, g, b] = PLANT === 'act_reads_bgr' ? [2, 1, 0] : [0, 1, 2];
  return { entries: Array.from({ length: count }, (_, i) => ({ color: hexOf(file[3 * i + r], file[3 * i + g], file[3 * i + b]), where: `entry ${i}`, transparent: i === clear })) };
}

function picture(file, framed) {
  let img;
  try { img = decodePng(file); } catch (e) { throw unreadable(`the picture can't be read: ${e.message}`); }
  const [count, side] = framed && img.width % img.height === 0 ? [img.width / img.height, img.height] : [1, img.width];
  const entries = [];
  for (let f = 0; f < count; f++) {
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < side; x++) {
        const at = (y * img.width + f * side + x) * 4;
        const a = img.data[at + 3];
        const where = framed ? `frame ${f + 1}'s pixel (${x}, ${y})` : `pixel (${x}, ${y})`;
        if (a === 0) continue;
        if (a !== 255) throw unreadable(`${where} has alpha ${a}: a palette holds opaque colors`);
        entries.push({ color: hexOf(img.data[at], img.data[at + 1], img.data[at + 2]), where, transparent: false, pixel: true });
      }
    }
  }
  return { entries };
}

function readFile(params, file) {
  if (params.sprite !== undefined) {
    const sha = createHash('sha256').update(file).digest('hex');
    if (sha !== params.sprite) throw unreadable(`the input file's SHA-256 is ${sha}, not the sprite ${params.sprite} the params name`);
    return picture(file, true);
  }
  if (params.file === '.gpl') return gpl(file);
  if (params.file === '.hex') return hex(file);
  if (params.file === '.pal') return pal(file);
  if (params.file === '.act') return act(file);
  if (params.file === '.png') return picture(file, false);
  throw unreadable(`file is ${JSON.stringify(params.file)}; it takes ${FORMS.join(', ')}, or sprite with a pixel asset's SHA-256`);
}

export function imported(params, file) {
  if (params?.from !== 'palette') throw unreadable(`from is ${JSON.stringify(params?.from)}, and this tool imports palette`);
  const { entries, name } = readFile(params, file);
  const kept = new Map();
  let duplicates = 0;
  let transparent = 0;
  for (const e of entries) {
    if (e.transparent) transparent++;
    else if (!kept.has(e.color) || PLANT === 'keeps_doubled_color') kept.set(kept.has(e.color) ? `${e.color} ${e.where}` : e.color, e);
    else if (!e.pixel) duplicates++;
  }
  if (kept.size > MOST && PLANT !== 'keeps_first_256') throw new Refused('palette.too_many', `the file holds ${kept.size} distinct colors, more than the ${MOST} a palette holds; nothing was stored`);
  const colors = [...kept.values()].slice(0, MOST);
  if (!colors.length) throw unreadable('the file holds no opaque color');
  const labels = colors.map((e) => e.label ?? '');
  const palette = { colors: colors.map((e) => e.color), ...(labels.some(Boolean) && { labels }) };
  return {
    palette: Buffer.from(`${JSON.stringify(palette)}\n`),
    report: Buffer.from(`${JSON.stringify({ duplicates, transparent })}\n`),
    record: Buffer.from(`${JSON.stringify({ made_by: name ? { label: name } : {} })}\n`),
  };
}

export function paletteProbe(bytes) {
  let doc;
  try { doc = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { return 'palette.unreadable: the palette asset isn\'t JSON'; }
  const colors = doc?.colors;
  if (!Array.isArray(colors) || !colors.length || colors.length > MOST || !colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c))) return `palette.unreadable: the palette asset's colors aren't 1 to ${MOST} lowercase #rrggbb colors`;
  const twice = colors.findIndex((c, i) => colors.indexOf(c) !== i);
  if (twice >= 0) return `palette.unreadable: the palette asset lists ${colors[twice]} at index ${colors.indexOf(colors[twice])} and ${twice}, so one color has two indices`;
  return undefined;
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const out = imported(params ?? {}, Buffer.from(String(inputs?.file ?? ''), 'base64'));
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'palette.unreadable'}: ${e.message}` })}\n`;
  }
}

if (import.meta.main) {
  let held = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    held += chunk;
    for (let i = held.indexOf('\n'); i >= 0; i = held.indexOf('\n')) {
      const line = held.slice(0, i);
      held = held.slice(i + 1);
      if (line.trim()) process.stdout.write(answer(line));
    }
  });
  process.stdin.on('end', () => {
    if (held.trim()) process.stdout.write(answer(held));
  });
}
