import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blobsAt, git, isAncestor, judgeLinks, LIMIT_BYTES, MEDIA, mediaLists, mergeBase, pickThree, readRow, keepList, relativeLinks, removeDir, root, treeOf, workTreeEvidence } from './helpers.mjs';

const base = mergeBase();
const atBase = treeOf(base);
const baseMedia = atBase.filter((entry) => MEDIA.test(entry.path));

test('#4075.5983a305 docs/evidence in the change\'s tree is under 110 MB', () => {
  const files = workTreeEvidence();
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 5).map((f) => `${f.path} ${f.size}`);
  assert.ok(total < LIMIT_BYTES, `docs/evidence holds ${total} bytes in ${files.length} tracked files (merge base ${base.slice(0, 10)}: ${atBase.reduce((s, e) => s + e.size, 0)}); the largest: ${largest.join(', ')}`);
});

test('#4075.5983a305 every media file the merge base held under docs/evidence that the keep list doesn\'t name has a row in its folder\'s media.json whose commit holds the same bytes', () => {
  const keep = keepList(root);
  const kept = new Set(keep.text ? (keep.text.match(/docs\/evidence\/[^"\s]+/g) ?? []) : []);
  const owed = baseMedia.filter((entry) => !kept.has(entry.path));
  const rows = new Map();
  for (const list of mediaLists(root)) for (const row of list.rows) {
    const read = readRow(row);
    if (!read.name || !read.commit) continue;
    const path = read.name.startsWith('docs/evidence/') ? read.name : `docs/evidence/${list.folder}/${read.name}`;
    rows.set(path, [...(rows.get(path) ?? []), read]);
  }
  const unlisted = owed.filter((entry) => !rows.has(entry.path));
  const specs = owed.filter((entry) => rows.has(entry.path)).flatMap((entry) => rows.get(entry.path).map((row) => ({ entry, row, spec: `${row.commit}:${entry.path}` })));
  const held = blobsAt(root, specs.map((s) => s.spec));
  const matched = new Set(specs.filter((s, i) => held[i]?.oid === s.entry.oid).map((s) => s.entry.path));
  const wrong = owed.filter((entry) => rows.has(entry.path) && !matched.has(entry.path));
  assert.equal(owed.length > 0, true, `the merge base ${base} holds no media under docs/evidence`);
  assert.deepEqual({ unlisted: unlisted.length, wrong: wrong.length }, { unlisted: 0, wrong: 0 }, `of ${owed.length} media files at the merge base on no keep list (${keep.path ?? 'none found'}: ${kept.size} paths), ${unlisted.length} have no row (first: ${unlisted.slice(0, 5).map((e) => e.path).join(', ')}) and ${wrong.length} have rows whose commit holds other bytes or nothing (first: ${wrong.slice(0, 5).map((e) => `${e.path} ${JSON.stringify(rows.get(e.path))}`).join('; ')})`);
});

test('#4075.97a6721a main after the change descends from its merge base, and the commits linking the oldest, largest and newest picture still hold them', () => {
  assert.ok(isAncestor(root, base, 'HEAD'), `HEAD doesn't descend from the merge base ${base}`);
  const three = pickThree(base);
  for (const [which, entry] of Object.entries(three)) {
    assert.ok(isAncestor(root, entry.commit, 'HEAD'), `the ${which} picture's link commit ${entry.commit} (${entry.path}) is no longer in HEAD's history`);
    assert.equal(blobsAt(root, [`${entry.commit}:${entry.path}`])[0]?.oid, entry.oid, `the ${which} picture's link commit ${entry.commit} no longer holds ${entry.path} as ${entry.oid}`);
  }
});

test('#4075.97a6721a planted twin: a main rewritten without its history no longer descends from its merge base', () => {
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'blind-4075-rewrite-')));
  try {
    git(scratch, ['init', '-q', '-b', 'main']);
    writeFileSync(join(scratch, 'shot.png'), 'picture');
    git(scratch, ['add', '-A']);
    git(scratch, ['commit', '-q', '-m', 'merge base']);
    const mergeBaseCommit = git(scratch, ['rev-parse', 'HEAD']).trim();
    const tree = git(scratch, ['rev-parse', 'HEAD^{tree}']).trim();
    const rewritten = git(scratch, ['commit-tree', tree, '-m', 'rewritten main']).trim();
    assert.equal(isAncestor(scratch, mergeBaseCommit, rewritten), false, 'a parentless rewrite of main reads as descending from the merge base');
  } finally {
    removeDir(scratch);
  }
});

const blobInTree = (commit, path) => {
  if (commit) return blobsAt(root, [`${commit}:${path}`])[0]?.oid ?? null;
  const tracked = git(root, ['ls-files', '-s', '--', path]).trim();
  if (!tracked || !existsSync(join(root, path))) return null;
  return git(root, ['hash-object', '--', path]).trim();
};
const markdownNow = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null);

test('#4075.60bea399 each relative link to a picture in docs/evidence markdown at the merge base still opens its picture: by commit, or from a file the tree still holds', () => {
  const links = relativeLinks(base).filter((link) => link.base);
  assert.ok(links.length >= 60, `only ${links.length} relative links to pictures were read at the merge base, where the issue counts 63`);
  const broken = judgeLinks(links, markdownNow, blobInTree);
  assert.deepEqual(broken, [], `${broken.length} of ${links.length} links no longer open their picture`);
});

test('#4075.60bea399 planted twin: the media taken out of the tree with the relative links left as they are breaks the links', () => {
  const links = relativeLinks(base).filter((link) => link.base);
  const readAtBase = (path) => { const entry = atBase.find((e) => e.path === path); return entry ? git(root, ['cat-file', 'blob', entry.oid]) : null; };
  const twinTree = (commit, path) => (commit ? blobsAt(root, [`${commit}:${path}`])[0]?.oid ?? null : MEDIA.test(path) ? null : atBase.find((e) => e.path === path)?.oid ?? null);
  const broken = judgeLinks(links, readAtBase, twinTree);
  assert.equal(broken.length, links.length, `with every picture out of the tree and no link changed, only ${broken.length} of ${links.length} links read as broken`);
});

test('#4075.742dfa78 AGENTS.md says where a pull request\'s pictures go, and the design\'s Repo guards states the rule and the routes not taken', () => {
  const agents = readFileSync(join(root, 'AGENTS.md'), 'utf8');
  assert.match(agents, /refs\/evidence/, 'AGENTS.md has no line naming refs/evidence/<n> as where a pull request\'s pictures go');
  const design = readFileSync(join(root, 'docs/technical-design.md'), 'utf8');
  const guards = design.split('\n').find((line) => line.startsWith('- **Repo guards.**')) ?? '';
  assert.ok(guards, 'docs/technical-design.md has no Repo guards bullet');
  for (const needle of [/refs\/evidence/, /media\.json/, /\bLFS\b/]) assert.match(guards, needle, `the Repo guards bullet doesn't state ${needle}`);
});
