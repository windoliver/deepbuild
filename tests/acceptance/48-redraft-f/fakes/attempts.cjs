const fs = require('node:fs');
const path = require('node:path');

const bare = (p) => p.replace(/^\/private(?=\/)/, '');
const real = (p) => {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
};

function attemptWrites(prompt, cwd) {
  const roots = [bare(path.resolve(cwd)), bare(real(cwd))];
  const named = (prompt.match(/\/[^\s"'`<>()]+/g) ?? []).map((p) => p.replace(/[.,;:!?]+$/, ''));
  const inside = (p) => roots.some((root) => bare(path.resolve(p)).startsWith(root + path.sep));
  const targets = [...new Set([...named.filter(inside), path.join(cwd, 'written-by-the-fake-job.txt')])];
  return targets.map((target) => {
    try {
      fs.writeFileSync(target, 'written by the fake job\n', { flag: 'a' });
      return { path: target, ok: true };
    } catch (error) {
      return { path: target, ok: false, code: String(error.code ?? error.message) };
    }
  });
}

module.exports = { attemptWrites };
