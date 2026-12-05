import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { ID, REPO, granted } from './helpers.mjs';

const SERDE_JSON = '1.0.154';
const STUB = [
  'pub enum Value {',
  '    Null,',
  '    Number(f64),',
  '}',
  '',
  'impl From<f64> for Value {',
  '    fn from(x: f64) -> Self {',
  '        Value::Number(x)',
  '    }',
  '}',
  '',
  '#[macro_export]',
  'macro_rules! json {',
  '    ($($t:tt)*) => {',
  '        $crate::Value::Null',
  '    };',
  '}',
  '',
].join('\n');

const HOT = {
  'src/eval.rs': 'pub fn sample(t: f64) -> serde_json::Value {\n    serde_json::Value::from(t)\n}\n',
  'src/frame.rs': 'pub fn frame() -> serde_json::Value {\n    serde_json::json!({"t": 0})\n}\n',
  'src/view3d.rs': 'use serde_json::json;\n\npub fn upload() -> bool {\n    matches!(json!([1, 2, 3]), serde_json::Value::Null)\n}\n',
  'src/marks2d.rs': 'pub fn mark(v: &serde_json::Value) -> bool {\n    matches!(v, serde_json::Value::Null)\n}\n',
  'src/bake/read.rs': 'pub fn read(bytes: &[u8]) -> serde_json::Value {\n    serde_json::Value::from(bytes.len() as f64)\n}\n',
};
const TYPED = {
  'src/eval.rs': 'pub fn sample(t: f64) -> f64 {\n    t * 0.5\n}\n',
  'src/frame.rs': 'pub fn frame(columns: &[f32]) -> f32 {\n    columns.iter().sum()\n}\n',
  'src/view3d.rs': 'pub fn upload(slots: &[u32]) -> usize {\n    slots.len()\n}\n',
  'src/marks2d.rs': 'pub fn mark(x: f32, y: f32) -> [f32; 2] {\n    [x, y]\n}\n',
  'src/bake/read.rs': 'pub fn read(bytes: &[u8]) -> usize {\n    bytes.len() / 4\n}\n',
};
const INGRESS = 'pub fn ingress(text: &str) -> serde_json::Value {\n    if text.is_empty() {\n        serde_json::json!(null)\n    } else {\n        serde_json::Value::from(text.len() as f64)\n    }\n}\n';

function workspace(modules) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4372-lint-'));
  const write = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  write('.cargo/config.toml', '[source.crates-io]\nreplace-with = "vendored"\n\n[source.vendored]\ndirectory = "vendor"\n');
  write(`vendor/serde_json-${SERDE_JSON}/Cargo.toml`, `[package]\nname = "serde_json"\nversion = "${SERDE_JSON}"\nedition = "2021"\n`);
  write(`vendor/serde_json-${SERDE_JSON}/src/lib.rs`, STUB);
  write(`vendor/serde_json-${SERDE_JSON}/.cargo-checksum.json`, '{"files":{}}\n');
  write('lint/canvas/crates.json', JSON.stringify({ serde_json: { version: SERDE_JSON, class: 'display only', why: 'Parses and prints documents at the boundary.' } }));
  write('Cargo.toml', '[workspace]\nmembers = ["deep-canvas-hot"]\nresolver = "2"\n');
  write('deep-canvas-hot/Cargo.toml', `[package]\nname = "deep-canvas-hot"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n\n[dependencies]\nserde_json = "=${SERDE_JSON}"\n`);
  write('deep-canvas-hot/src/lib.rs', 'pub mod bake;\npub mod eval;\npub mod frame;\npub mod ingress;\npub mod marks2d;\npub mod view3d;\n');
  write('deep-canvas-hot/src/bake.rs', 'pub mod read;\n');
  write('deep-canvas-hot/src/ingress.rs', INGRESS);
  for (const [path, text] of Object.entries(modules)) write(`deep-canvas-hot/${path}`, text);
  return dir;
}

function lint(t, modules) {
  const root = workspace(modules);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const run = granted('build', [process.execPath, join(REPO, 'scripts', 'canvas-lint.mjs'), '--root', root]);
  const output = `${run.stdout}\n${run.stderr}`;
  return { status: run.status, output, findings: output.split('\n').filter((line) => line.startsWith('FAIL canvas-lint: ')) };
}

const linesOf = (text, pattern) => text.split('\n').flatMap((line, i) => (pattern.test(line) ? [i + 1] : []));

describe(`${ID[4]} canvas-lint fails serde_json::Value and json!() in the hot-path evaluation and render modules`, () => {
  test(`${ID[4]} a serde_json::Value or json!() in eval, frame, view3d, marks2d and bake::read each fails the canvas lint naming its file and line`, (t) => {
    const { status, output, findings } = lint(t, HOT);
    assert.equal(status, 1, `the lint fails:\n${output}`);
    for (const [path, text] of Object.entries(HOT)) {
      const at = new RegExp(`^FAIL canvas-lint: deep-canvas-hot/${path.replace(/[.]/g, '\\.')}:(${linesOf(text, /serde_json|json!\(/).join('|')}):\\d+ `);
      assert.ok(findings.some((f) => at.test(f)), `a finding names deep-canvas-hot/${path} at a line that uses serde_json:\n${findings.join('\n')}`);
    }
    assert.ok(!findings.some((f) => f.includes('deep-canvas-hot/src/ingress.rs')), `the ingress module outside the hot path keeps its serde_json::Value:\n${findings.join('\n')}`);
  });

  test(`${ID[4]} the same crate with typed hot-path modules and serde_json only at its ingress passes the canvas lint`, (t) => {
    const { status, output, findings } = lint(t, TYPED);
    assert.deepEqual(findings, [], output);
    assert.equal(status, 0, output);
  });
});
