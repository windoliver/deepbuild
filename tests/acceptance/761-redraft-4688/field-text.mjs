export const MB = 16;
export const BYTES = MB * 1_048_576;
export const FIELD_EVERY = 40;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const word = (rng, length) => Array.from({ length }, () => ALPHABET[Math.floor(rng() * ALPHABET.length)]).join('');

export const FORMS = [
  { name: 'Authorization: ', line: (v) => `Authorization: Bearer ${v}` },
  { name: 'Proxy-Authorization: ', line: (v) => `Proxy-Authorization: Basic ${v}` },
  { name: 'Cookie: ', line: (v) => `Cookie: sid=${v}; theme=dark` },
  { name: 'Set-Cookie: ', line: (v) => `Set-Cookie: sid=${v}; Path=/` },
  { name: 'access_token=', line: (v) => `access_token=Bearer ${v}` },
  { name: 'token=', line: (v) => `token=Bot ${v}.sig_part-2` },
  { name: 'password: ', line: (v) => `password: "${v} two words"` },
  { name: '{"password":', line: (v) => `{"password":"${v}"}` },
  { name: '{\\"client_secret\\":', line: (v) => `{\\"client_secret\\":\\"${v}\\"}` },
  { name: 'x-api-key: ', line: (v) => `x-api-key: ${v}` },
];

const NEAR = [(n) => `"input_tokens": ${n}`, (n) => `"max_tokens": ${n}`, () => 'tokenizer=cl100k', () => 'Authorization required for this route'];

export function fieldText(run, seed) {
  const rng = mulberry32(seed);
  const lines = [];
  const fields = [];
  let size = 0;
  for (let i = 0; size < BYTES; i++) {
    let line;
    if (i % FIELD_EVERY === 7) {
      const form = FORMS[fields.length % FORMS.length];
      const value = word(rng, 16);
      line = form.line(value);
      fields.push({ at: i, name: form.name, value });
    } else if (i % FIELD_EVERY === 23) line = NEAR[i % NEAR.length](1000 + (i % 4000));
    else line = `run ${run} step ${i}: compiled module ${word(rng, 8)} in ${i % 97} ms`;
    lines.push(line);
    size += line.length + 1;
  }
  return { bytes: new TextEncoder().encode(`${lines.join('\n')}\n`), fields, lineCount: lines.length };
}

export function chunked(bytes, size = 65_536) {
  return Array.from({ length: Math.ceil(bytes.length / size) }, (_, c) => bytes.subarray(c * size, (c + 1) * size));
}
