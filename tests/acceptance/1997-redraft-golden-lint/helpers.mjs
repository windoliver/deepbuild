import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripRust } from '../../../scripts/rust-source.mjs';

export const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CRATES = ['deep-canvas', 'deep-canvas-scene3d', 'deep-scene3d-render', 'deep-codecs', 'deep-gpu-layer'];
export const GOLDEN = 'crates/deep-gpu-layer/src/golden.rs';

const cargoEnv = () => ({
  ...process.env,
  PATH: ['/opt/homebrew/opt/rustup/bin', process.env.PATH].join(delimiter),
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_DEV_DEBUG: '0',
  CARGO_TARGET_DIR: join(ROOT, 'target'),
});

export const tidy = (text) => text.split(homedir()).join('~');

function throttled(command, cwd) {
  const result = spawnSync(process.execPath, [join(ROOT, 'scripts/throttle.mjs'), 'build', '--wait', '30', '--', ...command], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cargoEnv() });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

export const canvasLint = (root) => throttled([process.execPath, join(ROOT, 'scripts/canvas-lint.mjs'), '--root', root], ROOT);

export const lintLines = (output) => output.split('\n').map((line) => /^(FAIL|INVALID|BLOCKED|PASS) canvas-lint: (.*)$/.exec(line)).filter(Boolean).map(([line, state, message]) => ({ line, state, message }));

export function crateOf(message) {
  const path = /(?:^|[\s(])crates\/([\w-]+)\//.exec(message);
  return path ? path[1] : /^(deep-[\w-]+) /.exec(message)?.[1] ?? null;
}

export const lintKey = (message) => `canvas-lint: ${message}`.replace(/(\.\w+):\d+(?::\d+)?/g, '$1');

function closing(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if ('([{'.includes(text[i])) depth++;
    else if (')]}'.includes(text[i]) && --depth === 0) return i;
  }
  return -1;
}

export function goldenDecodes(source) {
  const code = stripRust(source);
  const fns = [...code.matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?fn\s+([A-Za-z_]\w*)\s*[(<]/gm)].map((match) => {
    const body = code.indexOf('{', match.index);
    return { name: match[1], start: match.index, end: closing(code, body), text: source.slice(match.index, closing(code, body) + 1).replace(/^\s*\n/, '') };
  });
  const decodes = [];
  for (const match of code.matchAll(/\.map\(\s*\|c\|/g)) {
    const close = closing(code, match.index + match[0].indexOf('('));
    const expr = source.slice(match.index + match[0].length, close).trim();
    if (!/\bp\s*\[\s*c\s*\]/.test(expr)) continue;
    const within = fns.find((fn) => fn.start < match.index && match.index < fn.end)?.name ?? '?';
    const seen = decodes.find((decode) => decode.expr === expr);
    if (seen) seen.within.push(within);
    else decodes.push({ expr, within: [within] });
  }
  const helpers = new Map();
  const reach = (text) => {
    for (const [, name] of stripRust(text).matchAll(/(?<![\w:.])([A-Za-z_]\w*)\s*\(/g)) {
      const fn = fns.find((candidate) => candidate.name === name);
      if (fn && !helpers.has(name)) {
        helpers.set(name, fn.text);
        reach(fn.text);
      }
    }
  };
  for (const { expr } of decodes) reach(expr);
  const uses = source.split('\n').filter((line, index) => /^use\s+(?:::)?(?:deep_canvas|std|core)\b/.test(code.split('\n')[index]));
  return { decodes, helpers: [...helpers.values()], uses };
}

export function harness({ decodes, helpers, uses }) {
  const rows = decodes.map(({ expr }, index) => `        {
            let c = 0usize;
            let got = ${expr};
            let (same, value, core) = Rounded::against(got, core);
            println!("decode ${index} code {code} same {same} value {value} core {core}");
        }`).join('\n');
  return `#![allow(dead_code, unused_imports, unused_variables)]
${uses.join('\n')}

trait Rounded: Copy {
    fn against(self, core: f64) -> (bool, String, String);
}

impl Rounded for f64 {
    fn against(self, core: f64) -> (bool, String, String) {
        (self.to_bits() == core.to_bits(), format!("{self:?}"), format!("{core:?}"))
    }
}

impl Rounded for f32 {
    fn against(self, core: f64) -> (bool, String, String) {
        let core = core as f32;
        (self.to_bits() == core.to_bits(), format!("{self:?}"), format!("{core:?}"))
    }
}

${helpers.join('\n\n')}

fn main() {
    for code in 0u32..256 {
        let p = [code as u8; 4];
        let core = deep_canvas::color::srgb_decode(f64::from(code) / 255.0);
${rows}
    }
}
`;
}

export function runHarness(main) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1997-golden-'));
  try {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'Cargo.toml'), `[package]\nname = "golden-decode-1997"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n\n[dependencies]\ndeep-canvas = { path = ${JSON.stringify(join(ROOT, 'crates/deep-canvas'))} }\n\n[workspace]\n`);
    copyFileSync(join(ROOT, 'Cargo.lock'), join(dir, 'Cargo.lock'));
    writeFileSync(join(dir, 'src/main.rs'), main);
    return throttled(['cargo', 'run', '--offline', '--quiet', '--manifest-path', join(dir, 'Cargo.toml')], dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function copyCheckout() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1997-reach-'));
  for (const entry of readdirSync(ROOT)) {
    if (['target', '.git', 'node_modules'].includes(entry)) continue;
    const result = spawnSync('cp', [process.platform === 'darwin' ? '-cR' : '-R', join(ROOT, entry), join(dir, entry)], { encoding: 'utf8' });
    if (result.status !== 0) throw Error(`cp ${entry}: ${result.stderr.trim()}`);
  }
  return dir;
}

export const readText = (root, path) => readFileSync(join(root, path), 'utf8');
