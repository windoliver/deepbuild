import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { stripRust } from '../../../scripts/rust-source.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SRC = join(ROOT, 'crates/deep-shell/src');
const ID = '#3626.7649bf51';
const LEDGER = /^ui\/gpu_ledger(?:\.rs|\/[^:]+\.rs):\d+$/;
const SUBMIT = /\.\s*submit\s*\(|\bQueue\s*::\s*submit\s*\(/g;
const TEST_ONLY = /#\s*\[\s*cfg\s*\(\s*test\s*\)\s*\]/g;

function rustFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? rustFiles(path) : name.endsWith('.rs') ? [path] : [];
  });
}

function itemEnd(code, from) {
  let depth = 0;
  for (let at = from; at < code.length; at++) {
    if (code[at] === ';' && depth === 0) return { end: at + 1, braced: false };
    if (code[at] === '{') depth++;
    if (code[at] === '}' && --depth === 0) return { end: at + 1, braced: true };
  }
  return { end: code.length, braced: true };
}

function testOnlyParts(file, code) {
  const ranges = [];
  const files = [];
  for (const attribute of code.matchAll(TEST_ONLY)) {
    const from = attribute.index + attribute[0].length;
    const { end, braced } = itemEnd(code, from);
    ranges.push([attribute.index, end]);
    const outlined = !braced && /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;$/.exec(code.slice(from, end));
    if (outlined) {
      const own = ['mod.rs', 'lib.rs', 'main.rs'].includes(basename(file)) ? dirname(file) : file.slice(0, -'.rs'.length);
      files.push(join(own, `${outlined[1]}.rs`), join(own, outlined[1]));
    }
  }
  return { ranges, files };
}

function queueSubmits(src) {
  const sources = rustFiles(src).map((file) => ({ file, code: stripRust(readFileSync(file, 'utf8')) }));
  const parts = sources.map(({ file, code }) => testOnlyParts(file, code));
  const testFiles = parts.flatMap((part) => part.files);
  const inTestFile = (file) => testFiles.some((held) => file === held || file.startsWith(`${held}/`));
  return sources.flatMap(({ file, code }, index) => {
    if (inTestFile(file)) return [];
    const ranges = parts[index].ranges;
    return [...code.matchAll(SUBMIT)]
      .filter((call) => !ranges.some(([from, to]) => call.index >= from && call.index < to))
      .map((call) => `${relative(src, file)}:${code.slice(0, call.index).split('\n').length}`);
  });
}

function submitsOutsideTheLedger(src) {
  return queueSubmits(src).filter((site) => !LEDGER.test(site));
}

function assertEverySubmitGoesThroughTheLedger(src) {
  const sites = queueSubmits(src);
  assert.deepEqual(submitsOutsideTheLedger(src), [], `queue.submit calls that bypass deep_shell::ui::gpu_ledger: ${submitsOutsideTheLedger(src).join(', ')}`);
  assert.ok(sites.some((site) => LEDGER.test(site)), 'deep_shell::ui::gpu_ledger makes no queue.submit, so no submission goes through it');
}

function copyOfTheSource(t) {
  const copy = mkdtempSync(join(tmpdir(), 'a3626-src-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  cpSync(SRC, copy, { recursive: true });
  return copy;
}

test(`${ID} every queue.submit in deep-shell's src outside #[cfg(test)] is made inside deep_shell::ui::gpu_ledger`, () => {
  assertEverySubmitGoesThroughTheLedger(SRC);
});

test(`${ID} right program: a tree whose every queue.submit is moved into ui/gpu_ledger.rs passes the source check`, (t) => {
  const copy = copyOfTheSource(t);
  for (const file of rustFiles(copy).filter((path) => !LEDGER.test(`${relative(copy, path)}:1`))) {
    const text = readFileSync(file, 'utf8');
    writeFileSync(file, text.replace(/^(\s*)(.+)\.submit\((.*)\);[ \t]*$/gm, '$1super::gpu_ledger::submit($2, $3);'));
  }
  appendFileSync(join(copy, 'ui/gpu_ledger.rs'), '\npub(crate) fn submit(queue: &wgpu::Queue, buffers: [wgpu::CommandBuffer; 1]) {\n    queue.submit(buffers);\n}\n');
  assertEverySubmitGoesThroughTheLedger(copy);
});

test(`${ID} planted: a queue.submit added to platform.rs outside the ledger is named by the source check`, (t) => {
  const copy = copyOfTheSource(t);
  const platform = join(copy, 'ui/platform.rs');
  appendFileSync(platform, '\nfn planted_submit(queue: &wgpu::Queue, encoder: wgpu::CommandEncoder) {\n    queue.submit([encoder.finish()]);\n}\n');
  const planted = readFileSync(platform, 'utf8');
  const line = planted.slice(0, planted.lastIndexOf('queue.submit')).split('\n').length;
  assert.ok(submitsOutsideTheLedger(copy).includes(`ui/platform.rs:${line}`), `the planted submit at ui/platform.rs:${line} went unnamed: ${submitsOutsideTheLedger(copy).join(', ')}`);
});
