const TICKS_PER_SECOND = 46186158000;
const MODE_RATES = [30, 120, 100, 60, 50, 48, 30, 30, 30000 / 1001, 30000 / 1001, 25, 24, 1000, 24000 / 1001, null, 96, 72, 60000 / 1001, 120000 / 1001];
const BINARY_MAGIC = Buffer.from('Kaydara FBX Binary  \0', 'latin1');
const KEY_TOLERANCE = 1e-4;

function asciiTimes(text) {
  const property = (name) => new RegExp(`P:\\s*"${name}"\\s*,[^\\n]*?,\\s*([-+0-9.eE]+)\\s*$`, 'm').exec(text)?.[1];
  const stacks = [];
  const stack = /AnimationStack:\s*[-0-9]+\s*,\s*"AnimStack::([^"]*)"[^{]*\{/g;
  for (let m = stack.exec(text); m; m = stack.exec(text)) {
    let depth = 1;
    let end = stack.lastIndex;
    while (depth && end < text.length) { if (text[end] === '{') depth++; else if (text[end] === '}') depth--; end++; }
    const body = text.slice(stack.lastIndex, end);
    const time = (name) => { const v = new RegExp(`P:\\s*"${name}"[^\\n]*?,\\s*([-0-9]+)\\s*$`, 'm').exec(body)?.[1]; return v === undefined ? undefined : Number(v); };
    stacks.push({ name: m[1], start: time('LocalStart'), stop: time('LocalStop') });
  }
  return { mode: property('TimeMode'), custom: property('CustomFrameRate'), stacks };
}

function binaryNodes(b) {
  const wide = b.readUInt32LE(23) >= 7500;
  const head = wide ? 25 : 13;
  const value = (at) => {
    const type = String.fromCharCode(b[at]);
    at++;
    switch (type) {
      case 'Y': return [b.readInt16LE(at), at + 2];
      case 'C': return [b[at] !== 0, at + 1];
      case 'I': return [b.readInt32LE(at), at + 4];
      case 'F': return [b.readFloatLE(at), at + 4];
      case 'D': return [b.readDoubleLE(at), at + 8];
      case 'L': return [Number(b.readBigInt64LE(at)), at + 8];
      case 'S': case 'R': { const n = b.readUInt32LE(at); return [type === 'S' ? b.toString('utf8', at + 4, at + 4 + n) : null, at + 4 + n]; }
      case 'f': case 'd': case 'l': case 'i': case 'b': {
        return [null, at + 12 + b.readUInt32LE(at + 8)];
      }
      default: throw Error(`a property of type ${type} at byte ${at - 1}`);
    }
  };
  const read = (at, end) => {
    const nodes = [];
    while (at + head <= end) {
      const close = wide ? Number(b.readBigUInt64LE(at)) : b.readUInt32LE(at);
      const count = wide ? Number(b.readBigUInt64LE(at + 8)) : b.readUInt32LE(at + 4);
      const nameLength = b[at + head - 1];
      if (close === 0) break;
      const name = b.toString('latin1', at + head, at + head + nameLength);
      let p = at + head + nameLength;
      const props = [];
      for (let k = 0; k < count; k++) { const [v, next] = value(p); props.push(v); p = next; }
      nodes.push({ name, props, children: p < close ? read(p, close) : [] });
      at = close;
    }
    return nodes;
  };
  return read(27, b.length);
}

function binaryTimes(b) {
  const top = binaryNodes(b);
  const find = (nodes, name) => nodes.find((n) => n.name === name);
  const properties = (node) => Object.fromEntries((find(node?.children ?? [], 'Properties70')?.children ?? []).filter((p) => p.name === 'P').map((p) => [p.props[0], p.props.at(-1)]));
  const settings = properties(find(top, 'GlobalSettings'));
  const stacks = (find(top, 'Objects')?.children ?? []).filter((n) => n.name === 'AnimationStack').map((n) => {
    const own = properties(n);
    return { name: String(n.props[1] ?? '').split('\0')[0], start: own.LocalStart, stop: own.LocalStop };
  });
  return { mode: settings.TimeMode, custom: settings.CustomFrameRate, stacks };
}

export function fbxTimes(bytes) {
  const b = Buffer.from(bytes);
  const read = b.subarray(0, BINARY_MAGIC.length).equals(BINARY_MAGIC) ? binaryTimes(b) : asciiTimes(b.toString('utf8'));
  const mode = read.mode === undefined ? 0 : Number(read.mode);
  const rate = mode === 14 ? Number(read.custom) : MODE_RATES[mode];
  if (!(rate > 0)) throw Error(`its TimeMode ${read.mode} names no frame rate`);
  return { rate, stacks: read.stacks };
}

export function fbxClipHolds(file, glb, readAccessor) {
  if (!(glb.json.animations ?? []).length && !(glb.json.skins ?? []).length) return [];
  let source;
  try { source = fbxTimes(file); } catch (e) { return [`the FBX source's frame rate can't be read: ${e.message}`]; }
  const { json } = glb;
  const found = [];
  for (const stack of source.stacks) {
    const clip = (json.animations ?? []).find((a) => a.name === stack.name);
    if (!clip) {
      if ((json.skins ?? []).length) found.push(`the .glb holds no clip ${stack.name}, an animation stack of the skinned FBX source`);
      continue;
    }
    const inputs = [...new Set((clip.samplers ?? []).map((s) => s.input))];
    for (const input of inputs) {
      const times = readAccessor(input);
      const off = times.findIndex((t, k) => Math.abs(t - k / source.rate) > KEY_TOLERANCE);
      if (off >= 0) { found.push(`the clip ${stack.name} is keyed at ${times[off]} s for frame ${off}, and the source runs at ${source.rate} frames a second, so frame ${off} is at ${off / source.rate} s`); break; }
      if (stack.stop !== undefined) {
        const duration = (stack.stop - (stack.start ?? 0)) / TICKS_PER_SECOND;
        const last = times.at(-1) ?? 0;
        if (Math.abs(last - duration) > 1 / source.rate) { found.push(`the clip ${stack.name} lasts ${last} s, and the source's stack ${stack.name} lasts ${duration} s`); break; }
      }
    }
  }
  return found;
}
