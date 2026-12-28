const GLB = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const LISTS = ['scenes', 'nodes', 'materials', 'textures', 'images', 'skins', 'cameras'];

const escaped = (name) => name.replaceAll('~', '~0').replaceAll('/', '~1');
const array = (v) => (Array.isArray(v) ? v : []);
const keys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : []);

function documentOf(bytes) {
  const b = Buffer.from(bytes);
  if (b.length >= 20 && b.readUInt32LE(0) === GLB) {
    if (b.readUInt32LE(16) !== JSON_CHUNK) throw Error('its first chunk isn\'t JSON');
    return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  }
  return JSON.parse(b.toString('utf8'));
}

export function pointers(doc) {
  const out = [];
  const extensions = (object, at) => keys(object?.extensions).forEach((name) => out.push(`${at}/extensions/${escaped(name)}`));
  extensions(doc, '');
  for (const list of LISTS) {
    array(doc[list]).forEach((object, i) => {
      out.push(`/${list}/${i}`);
      extensions(object, `/${list}/${i}`);
    });
  }
  array(doc.meshes).forEach((mesh, m) => array(mesh?.primitives).forEach((primitive, p) => {
    const at = `/meshes/${m}/primitives/${p}`;
    out.push(at);
    extensions(primitive, at);
    keys(primitive?.attributes).forEach((name) => out.push(`${at}/attributes/${escaped(name)}`));
  }));
  array(doc.animations).forEach((animation, a) => array(animation?.channels).forEach((channel, c) => {
    out.push(`/animations/${a}/channels/${c}`);
    extensions(channel, `/animations/${a}/channels/${c}`);
  }));
  array(doc.extensions?.KHR_lights_punctual?.lights).forEach((_, i) => out.push(`/extensions/KHR_lights_punctual/lights/${i}`));
  return out;
}

export function inventory(file, report) {
  const held = pointers(documentOf(file));
  let rows;
  try { rows = JSON.parse(Buffer.from(report).toString('utf8'))?.contents; } catch { rows = undefined; }
  if (!Array.isArray(rows)) return { found: ['the import receipt holds no contents: one row {path, kind, state, why} for each JSON pointer of the file'], readings: { pointers: held.length, rows: 0 } };
  const counted = new Map();
  for (const row of rows) counted.set(row?.path, (counted.get(row?.path) ?? 0) + 1);
  const found = [];
  for (const at of held) {
    const n = counted.get(at) ?? 0;
    if (n === 0) found.push(`the file's ${at} has no row in the import receipt's contents`);
    else if (n > 1) found.push(`the file's ${at} has ${n} rows in the import receipt's contents, not one`);
  }
  const known = new Set(held);
  for (const [at] of counted) if (!known.has(at)) found.push(`the import receipt's contents name ${at}, which the file doesn't hold`);
  return { found, readings: { pointers: held.length, rows: rows.length } };
}
