import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { stripRust } from '../../../scripts/rust-source.mjs';
import { assertTheRunWasGranted, describeRun, root, runUnderBuildGrant } from './helpers.mjs';

const GOLDEN = 'crates/deep-gpu-layer/src/golden.rs';
const CORE = 'deep_canvas::color::srgb_decode';
const CALL_ON_A_CODE = /([A-Za-z_][\w:]*)\s*\(\s*f64::from\(\s*p\[\s*c\s*\]\s*\)\s*\/\s*255(?:\.0)?\s*\)/g;

function itemEnd(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

function goldenDecode() {
  const source = readFileSync(join(root, GOLDEN), 'utf8');
  const code = stripRust(source);
  const callees = [...new Set([...code.matchAll(CALL_ON_A_CODE)].map((match) => match[1]))];
  assert.equal(callees.length, 1, `${GOLDEN} decodes a pixel's code (f64::from(p[c]) / 255.0) through ${callees.length ? callees.join(', ') : 'no function'}; the test reads its one decode`);
  const [callee] = callees;
  const imports = [...code.matchAll(/^\s*use\s+(?:::)?deep_canvas\b[^;]*;/gm)].map((match) => source.slice(match.index, match.index + match[0].length).trim());
  const local = new RegExp(`\\bfn\\s+${callee}\\s*\\(\\s*\\w+\\s*:\\s*(f64|f32|u8)\\s*\\)\\s*->\\s*(f64|f32)\\s*\\{`).exec(code);
  if (!local) return { name: callee, input: 'f64', output: 'f64', item: '', imports };
  const end = itemEnd(code, local.index + local[0].length - 1);
  assert.ok(end > 0, `${GOLDEN}: fn ${callee} has no closing brace`);
  return { name: callee, input: local[1], output: local[2], item: source.slice(local.index, end), imports };
}

function harness(dir, decode) {
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'Cargo.toml'), `[package]\nname = "golden-decode-1997"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n\n[dependencies]\ndeep-canvas = { path = ${JSON.stringify(join(root, 'crates/deep-canvas'))} }\n\n[workspace]\n`);
  copyFileSync(join(root, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  copyFileSync(join(root, 'rust-toolchain.toml'), join(dir, 'rust-toolchain.toml'));
  const argument = { u8: 'code', f64: 'f64::from(code) / 255.0', f32: 'f32::from(code) / 255.0' }[decode.input];
  writeFileSync(join(dir, 'src/main.rs'), [
    '#![allow(dead_code, unused_imports, unreachable_code)]',
    ...decode.imports,
    decode.item,
    'fn main() {',
    '    for code in 0..=255u8 {',
    `        let ours = ${decode.name}(${argument});`,
    `        let core = ${CORE}(f64::from(code) / 255.0) as ${decode.output};`,
    '        println!("{code} {:x} {:x}", ours.to_bits(), core.to_bits());',
    '    }',
    '}',
    '',
  ].join('\n'));
}

test('#1997.ef6987a4 the GPU layer golden decode (crates/deep-gpu-layer/src/golden.rs) returns the core srgb_decode value for all 256 codes, bit for bit after rounding to its own return type', (t) => {
  const decode = goldenDecode();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1997-golden-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  harness(dir, decode);
  const run = runUnderBuildGrant(['cargo', 'run', '--quiet', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], { cwd: dir, env: { CARGO_TARGET_DIR: join(root, 'target', 'acceptance-1997-golden-decode') } });
  assertTheRunWasGranted(run);
  assert.equal(run.status, 0, `BLOCKED: ${decode.name} from ${GOLDEN} did not build or run beside ${CORE}\n${describeRun(run)}`);
  const rows = run.stdout.trim().split('\n').map((line) => line.split(' ')).map(([code, ours, core]) => ({ code: Number(code), ours, core }));
  assert.deepEqual(rows.map(({ code }) => code), [...Array(256).keys()], `the harness printed codes ${rows.map(({ code }) => code).join(',')}, not 0 to 255\n${describeRun(run)}`);
  const differ = rows.filter(({ ours, core }) => ours !== core);
  assert.equal(differ.length, 0, differ.length
    ? `${decode.name} in ${GOLDEN} differs from ${CORE} as ${decode.output} at code ${differ[0].code} (bits ${differ[0].ours} against ${differ[0].core}), and at ${differ.length} of 256 codes: ${differ.map(({ code }) => code).join(', ')}`
    : '');
});
