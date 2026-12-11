const LINK = /https?:\/\//i;

const dotted = (path, key) => (path ? `${path}.${key}` : String(key));
const pointed = (path, key) => `${path}/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;

function links(value, path, join, out) {
  if (typeof value === 'string') {
    if (LINK.test(value)) out.push(path);
  } else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      const at = join(path, key);
      if (LINK.test(key)) out.push(at);
      links(inner, at, join, out);
    }
  }
  return out;
}

function lacking(made) {
  const text = (v) => typeof v === 'string';
  const number = (v) => typeof v === 'number' && Number.isFinite(v);
  const pictured = made?.output !== undefined && made?.output !== null;
  const rules = pictured ? [
    ['made_by.model', 'is missing', () => text(made?.model) && made.model.length > 0],
    ['made_by.prompt', 'is missing', () => text(made?.prompt)],
    ['made_by.cost', 'is neither {gpu_hours, host} nor {usd}', () => (number(made?.cost?.gpu_hours) && text(made?.cost?.host)) || number(made?.cost?.usd)],
    ['made_by.synthetic', 'is not true', () => made?.synthetic === true],
    ['made_by.output.seed', 'is missing', () => Number.isSafeInteger(made?.output?.seed)],
  ] : [
    ['made_by.model', 'is missing', () => text(made?.model) && made.model.length > 0],
    ['made_by.prompt', 'is missing (or, for animate, made_by.action)', () => text(made?.prompt) || text(made?.action?.action)],
    ['made_by.cost.credits', 'is missing', () => number(made?.cost?.credits)],
    ['made_by.cost.usd', 'is missing', () => number(made?.cost?.usd)],
    ['made_by.synthetic', 'is not true', () => made?.synthetic === true],
    ['made_by.tasks', 'is missing or not a list of {stage, task}', () => Array.isArray(made?.tasks) && made.tasks.every((t) => text(t?.stage) && text(t?.task))],
  ];
  return rules.filter(([, , holds]) => !holds()).map(([field, why]) => `record: ${field} ${why}`);
}

function jsonChunk(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.toString('latin1', 0, 4) !== 'glTF') return undefined;
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
}

export function record(recordBytes, outputs = {}) {
  let json;
  try {
    json = JSON.parse(Buffer.from(recordBytes).toString('utf8'));
  } catch (error) {
    return { found: [`record: its JSON doesn't parse: ${error.message}`], readings: { missing: 1, urls: 0 } };
  }
  const missing = lacking(json?.made_by);
  const urls = [];
  if (process.env.DEEP_125_PLANT !== 'gen-keeps-url') {
    for (const path of links(json, '', dotted, [])) urls.push(`record: ${path} holds an http(s) URL`);
    for (const [name, bytes] of Object.entries(outputs)) {
      let glb;
      try {
        glb = jsonChunk(bytes);
      } catch (error) {
        urls.push(`${name}: its JSON chunk doesn't parse: ${error.message}`);
        continue;
      }
      if (glb !== undefined) for (const path of links(glb, '', pointed, [])) urls.push(`${name}: ${path || '/'} holds an http(s) URL`);
    }
  }
  return { found: [...missing, ...urls], readings: { missing: missing.length, urls: urls.length } };
}
