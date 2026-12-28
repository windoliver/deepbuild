const bundle = JSON.parse(document.getElementById('deep-bundle').textContent);
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
const base64 = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};

async function inflate(f, stored) {
  const { bytes: size, sha256: want } = f.inflated;
  const stop = (why) => Error(`the file ${f.path} ${why}; the player doesn't start`);
  const out = new Uint8Array(size);
  let at = 0;
  const reader = new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  for (;;) {
    const { done, value } = await reader.read().catch((e) => { throw stop(`doesn't inflate (${e?.message ?? e})`); });
    if (done) break;
    if (value.length > size - at) {
      reader.cancel().catch(() => {});
      throw stop(`inflates past the ${size} bytes the index gives it`);
    }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw stop(`inflates to ${at} bytes, not the ${size} the index gives it`);
  const got = await sha256(out);
  if (got !== want) throw stop(`inflates to bytes that don't match its SHA-256 ${want} (they hash to ${got})`);
  return out;
}
