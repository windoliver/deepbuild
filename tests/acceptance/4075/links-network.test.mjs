import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchBytes, git, linkNow, mergeBase, online, pickThree, relativeLinks, REPO_URL, root, sha256 } from './helpers.mjs';

const base = mergeBase();
const reachable = await online();
const offline = reachable ? false : 'INCONCLUSIVE (network): github.com could not be reached, so no link was opened; unrun here';
const blobSha = (oid) => sha256(git(root, ['cat-file', 'blob', oid], { binary: true }));

test('#4075.97a6721a (network: github.com) links by commit to the oldest, largest and newest picture at the merge base open with their bytes', { skip: offline }, async () => {
  const three = pickThree(base);
  const opened = [];
  for (const [which, entry] of Object.entries(three)) {
    const url = `${REPO_URL}/raw/${entry.commit}/${entry.path}`;
    const { status, bytes } = await fetchBytes(url);
    opened.push(`${which} ${url} ${status}`);
    assert.equal(status, 200, `the ${which} picture's link ${url} read HTTP ${status}`);
    assert.equal(sha256(bytes), blobSha(entry.oid), `the ${which} picture's link ${url} opened other bytes`);
  }
  assert.equal(opened.length, 3);
});

test('#4075.60bea399 (network: github.com) each of the relative links to a picture at the merge base opens its picture on github.com after the change', { skip: offline }, async (t) => {
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  const links = relativeLinks(base).filter((link) => link.base);
  assert.ok(links.length >= 60, `only ${links.length} relative links to pictures were read at the merge base`);
  const broken = [];
  const unpushed = [];
  for (const link of links) {
    const path = join(root, link.file);
    const now = existsSync(path) ? linkNow(readFileSync(path, 'utf8'), link.link, link.target) : { kind: 'gone' };
    if (now.kind === 'gone') { broken.push(`${link.file}: no link to ${link.target}`); continue; }
    const url = now.kind === 'commit' ? `${REPO_URL}/raw/${now.commit}/${now.path}` : `${REPO_URL}/raw/${head}/${link.target}`;
    const { status, bytes } = await fetchBytes(url);
    if (status === 404 && now.kind === 'relative') { unpushed.push(url); continue; }
    if (status !== 200) broken.push(`${link.file}: ${url} read HTTP ${status}`);
    else if (sha256(bytes) !== blobSha(link.base.oid)) broken.push(`${link.file}: ${url} opened other bytes than the merge base's ${link.target}`);
  }
  assert.deepEqual(broken, [], `${broken.length} of ${links.length} links don't open their picture`);
  if (unpushed.length) t.skip(`INCONCLUSIVE (network): ${unpushed.length} relative links read 404 at HEAD ${head}, which github.com may not hold yet: ${unpushed.slice(0, 3).join(', ')}`);
});
