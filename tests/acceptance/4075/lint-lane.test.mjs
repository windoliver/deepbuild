import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { commitAll, commitOnRef, copyWorkTree, findings, git, keepList, makeRow, mediaJson, pictureBytes, removeDir, rowShape, runLint, sha256, summary, unusedFolder, withKeepEntry, write } from './helpers.mjs';

let copy;
let folders;
let plants;
let firstRun;
let blockedRun;
let keep;
let missingCommit;

before(async () => {
  copy = copyWorkTree('blind-4075-lint-');
  const shape = rowShape(copy);
  const taken = [];
  const next = () => { const n = unusedFolder(copy, taken.length ? Number(taken[taken.length - 1]) + 1 : 90750); taken.push(n); return n; };
  folders = { added: next(), onRef: next(), wrongCommit: next(), wrongHash: next(), unfetched: next(), inBase: next(), gone: next() };
  plants = {
    png: { path: `docs/evidence/${folders.added}/shot.png`, bytes: pictureBytes('png', 517, 1) },
    apng: { path: `docs/evidence/${folders.added}/shot.apng`, bytes: pictureBytes('apng', 733, 2) },
    mp4: { path: `docs/evidence/${folders.added}/clip.mp4`, bytes: pictureBytes('mp4', 911, 3) },
    inBase: { path: `docs/evidence/${folders.inBase}/old.png`, bytes: pictureBytes('png', 541, 4) },
  };
  write(copy, plants.inBase.path, plants.inBase.bytes);
  git(copy, ['add', '-A']);
  git(copy, ['add', '-f', '--', plants.inBase.path]);
  const base = commitAll(copy, 'merge base');
  git(copy, ['update-ref', 'refs/remotes/origin/main', base]);

  for (const kind of ['png', 'apng', 'mp4']) write(copy, plants[kind].path, plants[kind].bytes);

  const shot = pictureBytes('png', 517, 1);
  const onRef = commitOnRef(copy, `refs/evidence/${folders.onRef}`, base, { [`docs/evidence/${folders.onRef}/shot.png`]: shot });
  write(copy, `docs/evidence/${folders.onRef}/media.json`, mediaJson(shape, [makeRow(shape, folders.onRef, { name: 'shot.png', bytes: shot.length, hash: sha256(shot), commit: onRef })]));

  const elsewhere = pictureBytes('png', 523, 5);
  commitOnRef(copy, `refs/evidence/${folders.wrongCommit}`, base, { [`docs/evidence/${folders.wrongCommit}/shot.png`]: elsewhere });
  write(copy, `docs/evidence/${folders.wrongCommit}/media.json`, mediaJson(shape, [makeRow(shape, folders.wrongCommit, { name: 'shot.png', bytes: elsewhere.length, hash: sha256(elsewhere), commit: base })]));

  const held = pictureBytes('png', 529, 6);
  const claimed = pictureBytes('png', 529, 7);
  const wrongHash = commitOnRef(copy, `refs/evidence/${folders.wrongHash}`, base, { [`docs/evidence/${folders.wrongHash}/shot.png`]: held });
  write(copy, `docs/evidence/${folders.wrongHash}/media.json`, mediaJson(shape, [makeRow(shape, folders.wrongHash, { name: 'shot.png', bytes: held.length, hash: sha256(claimed), commit: wrongHash })]));
  plants.wrongHash = { held: sha256(held), claimed: sha256(claimed) };

  keep = keepList(copy);
  if (keep.path) {
    const existing = keep.named.find((picture) => keep.text.includes(picture));
    write(copy, keep.path, withKeepEntry(keep.text, existing, `docs/evidence/${folders.gone}/gone.png`));
  }

  git(copy, ['add', '-A']);
  git(copy, ['add', '-f', '--', plants.png.path, plants.apng.path, plants.mp4.path]);
  commitAll(copy, 'the change');
  firstRun = await runLint(copy);

  const unfetched = pictureBytes('png', 547, 8);
  missingCommit = 'c0ffee'.padEnd(40, '7');
  write(copy, `docs/evidence/${folders.unfetched}/media.json`, mediaJson(shape, [makeRow(shape, folders.unfetched, { name: 'shot.png', bytes: unfetched.length, hash: sha256(unfetched), commit: missingCommit })]));
  commitAll(copy, 'a row whose commit this store lacks');
  blockedRun = await runLint(copy);
});

after(() => removeDir(copy));

const show = (run) => `lint commands run (cargo's left out):\n${summary(run)}`;

test('#4075.38f20652 a change adding docs/evidence/<n>/shot.png, shot.apng and clip.mp4 to main\'s tree fails the lint lane, naming each file and its bytes', () => {
  for (const kind of ['png', 'apng', 'mp4']) {
    const { path, bytes } = plants[kind];
    const found = findings(firstRun, path);
    assert.ok(found.length, `no FAIL line of the lint lane names ${path}, added after the merge base:\n${show(firstRun)}`);
    assert.ok(found.some((f) => new RegExp(`\\b${bytes.length}\\b`).test(f.text)), `the lint lane names ${path} but not its ${bytes.length} bytes:\n${found.map((f) => f.text).join('\n---\n')}`);
  }
});

test('#4075.fc8e6e6b the same picture on refs/evidence/<n> with its row in docs/evidence/<n>/media.json passes; a row whose commit lacks the file or holds other bytes fails naming the row and both hashes', () => {
  const good = [...findings(firstRun, `docs/evidence/${folders.onRef}/shot.png`), ...findings(firstRun, `docs/evidence/${folders.onRef}/media.json`)];
  assert.deepEqual(good.map((f) => f.text), [], `a row naming refs/evidence/${folders.onRef}'s commit, which holds the file with the row's bytes and SHA-256, was failed`);
  const wrongCommit = [...findings(firstRun, `docs/evidence/${folders.wrongCommit}/shot.png`), ...findings(firstRun, `docs/evidence/${folders.wrongCommit}/media.json`)];
  assert.ok(wrongCommit.length, `a row of docs/evidence/${folders.wrongCommit}/media.json whose commit doesn't hold shot.png passed:\n${show(firstRun)}`);
  const wrongHash = [...findings(firstRun, `docs/evidence/${folders.wrongHash}/shot.png`), ...findings(firstRun, `docs/evidence/${folders.wrongHash}/media.json`)];
  assert.ok(wrongHash.length, `a row of docs/evidence/${folders.wrongHash}/media.json whose commit holds bytes with another SHA-256 passed:\n${show(firstRun)}`);
  const text = wrongHash.map((f) => f.text).join('\n');
  assert.ok(text.includes(plants.wrongHash.claimed) && text.includes(plants.wrongHash.held), `the failure doesn't name both the row's SHA-256 ${plants.wrongHash.claimed} and the commit's ${plants.wrongHash.held}:\n${text}`);
});

test('#4075.fc8e6e6b a row whose commit isn\'t in the checkout\'s object store reads BLOCKED naming the fetch, never PASS', () => {
  const path = `docs/evidence/${folders.unfetched}/`;
  const hits = blockedRun.flatMap(({ command, code, out }) => out.split('\n').map((line, i, lines) => ({ command, code, line, near: lines.slice(Math.max(0, i - 3), i + 4).join('\n') })).filter(({ line, near }) => (line.includes(path) || line.includes(missingCommit)) && /\bBLOCKED\b/.test(near)));
  assert.ok(hits.length, `no BLOCKED line names the row of ${path}media.json whose commit ${missingCommit} this store doesn't hold:\n${show(blockedRun)}`);
  assert.ok(hits.some((hit) => /fetch/i.test(hit.near)), `the BLOCKED reading doesn't name the fetch it needs:\n${hits.map((h) => h.near).join('\n---\n')}`);
  assert.ok(hits.every((hit) => hit.code !== 0), `a command read the unfetched row BLOCKED yet exited 0: ${hits.map((h) => h.command).join(', ')}`);
});

test('#4075.45f544fa a media file main\'s tree held at the merge base that the keep list doesn\'t name fails the lint lane', () => {
  const found = findings(firstRun, plants.inBase.path);
  assert.ok(found.length, `${plants.inBase.path}, in the merge base's tree and on no keep list, passed the lint lane:\n${show(firstRun)}`);
});

test('#4075.45f544fa a keep-list entry whose file is gone fails the lint lane', () => {
  assert.ok(keep.path, `no JSON file outside brand/surfaces.json names the pictures brand/surfaces.json reads (${keep.named.join(', ')}) beside that reader, so no keep list was found`);
  const found = findings(firstRun, `docs/evidence/${folders.gone}/gone.png`);
  assert.ok(found.length, `${keep.path} names docs/evidence/${folders.gone}/gone.png, a file no tree holds, and the lint lane passed it:\n${show(firstRun)}\n${keep.path}:\n${readFileSync(join(copy, keep.path), 'utf8').slice(0, 2000)}`);
});
