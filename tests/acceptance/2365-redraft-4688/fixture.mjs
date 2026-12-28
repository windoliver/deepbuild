import { closeSync, openSync, writeSync } from 'node:fs';

const [mode, path, targetText, seedText] = process.argv.slice(2);
const target = Number(targetText);
const seed = Number(seedText);
if (!['write', 'append'].includes(mode) || !path || !Number.isSafeInteger(target) || target <= 0 || !Number.isSafeInteger(seed)) {
  throw Error(`usage: node fixture.mjs write|append <path> <bytes> <seed>, got ${process.argv.slice(2).join(' ')}`);
}

const SESSION = '23650000-0000-4000-8000-000000004688';
const CWD = '/tmp/dh2365/work/long-session';
const T0 = Date.UTC(2026, 10, 1, 9, 0, 0);
const TOOL_SHARE = 0.94;
const LONG = 2_000_000;
const WORDS = ['the', 'cart', 'total', 'tax', 'fix', 'test', 'run', 'build', 'page', 'item', 'price', 'user', 'step', 'list', 'order', 'value', 'return', 'error', 'check', 'case', 'const', 'import', 'export', 'function', 'await', 'render', 'state', 'props', 'index', 'count', 'label', 'style', 'button', 'field', 'table', 'row', 'column', 'query', 'fetch', 'result', 'data', 'node', 'path', 'file', 'line', 'name', 'type', 'size', 'width', 'height', 'color', 'event', 'handler', 'loop', 'array', 'map', 'filter', 'reduce', 'string', 'number', 'object', 'method', 'module'];

let state = seed >>> 0;
const rng = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(rng() * list.length)];
const sentence = (n) => Array.from({ length: n }, () => pick(WORDS)).join(' ');
const CODE = Array.from({ length: 4096 }, () => `${' '.repeat(2 * Math.floor(rng() * 4))}${sentence(4 + Math.floor(rng() * 7))};`);
const body = (bytes) => {
  const lines = [];
  let length = 0;
  while (length < bytes) {
    const line = pick(CODE);
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join('\n');
};

const base = mode === 'write' ? 0 : 10_000_000;
const uuid = (n) => `00000000-0000-4000-8000-${(base + n).toString(16).padStart(12, '0')}`;
let n = 0;
let parent = null;
const entry = (type, message) => {
  const id = uuid(n);
  const line = JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd: CWD, sessionId: SESSION, version: '2.1.304', gitBranch: 'main', type, message, uuid: id, timestamp: new Date(T0 + (base + n) * 1000).toISOString() });
  parent = id;
  n++;
  return `${line}\n`;
};
const toolUse = (call) => entry('assistant', { model: 'claude-opus-5-5', id: `msg_${base + n}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${base + call}`, name: 'Read', input: { file_path: `${CWD}/src/module-${call}.ts` } }], stop_reason: 'tool_use' });
const toolResult = (call, bytes) => entry('user', { role: 'user', content: [{ tool_use_id: `toolu_${base + call}`, type: 'tool_result', content: body(bytes) }] });
const prompt = () => entry('user', { role: 'user', content: sentence(20 + Math.floor(rng() * 60)) });
const answer = () => entry('assistant', { model: 'claude-opus-5-5', id: `msg_${base + n}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: sentence(40 + Math.floor(rng() * 120)) }], stop_reason: 'end_turn' });

const fd = openSync(path, mode === 'write' ? 'w' : 'a');
let pending = [];
let pendingBytes = 0;
const out = (line) => {
  pending.push(line);
  pendingBytes += line.length;
  if (pendingBytes >= 4_000_000) flush();
};
const flush = () => {
  if (pending.length) writeSync(fd, pending.join(''));
  pending = [];
  pendingBytes = 0;
};

let total = 0, toolBytes = 0, longest = 0, overMegabyte = 0, lines = 0, calls = 0, longDone = mode !== 'write';
const count = (line, tool) => {
  total += line.length;
  if (tool) toolBytes += line.length;
  longest = Math.max(longest, line.length);
  if (line.length >= 1_000_000) overMegabyte++;
  lines++;
  out(line);
};
try {
  while (total < target) {
    if (!longDone && total >= target / 2) {
      count(toolUse(calls), false);
      count(toolResult(calls++, LONG), true);
      longDone = true;
    } else if (toolBytes < TOOL_SHARE * total || total === 0) {
      count(toolUse(calls), false);
      count(toolResult(calls++, 4_000 + Math.floor(rng() * 12_000)), true);
    } else {
      count(prompt(), false);
      count(answer(), false);
    }
  }
  flush();
} finally {
  closeSync(fd);
}
console.log(JSON.stringify({ at: 'fixture', mode, bytes: total, toolBytes, toolShare: toolBytes / total, longest, overMegabyte, lines }));
