// AC2 #3083.b1a4fdf3: "No still drawn on this Mac changes its bytes, or else each one that changes is listed with the
// reason"
//
// asserts:
//   - on this Mac, the lab exported by this commit's deep-show and by the merge base's (built from `git archive` of
//     `git merge-base HEAD origin/main` as #2892's criterion 7 builds it, with the player sets sets.json names laid in
//     from the repository's objects, which the archive doesn't hold): every still the bundle carries (each still
//     its fallback page's manifest names: each state's, its sampled control's and its turntable's) has the merge base's
//     bytes, or else docs/evidence/3083/changed-stills.json lists it by both SHA-256 with a reason; each one that
//     doesn't is named with both hashes;
//   - the planted twin, made in test code: a copy of this commit's bundle with one byte of one still changed fails that
//     check unlisted, naming the still, and listed with no reason; listed with its reason it passes.
// Wrong programs: a change that moves a still this Mac draws and lists nothing, or lists it with no reason.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { FULL, REPO, TIMEOUT, copyBundle, failsNaming, none, sha256, useFileTemp, useShow, useTemp, type WebReceipt } from '../172/helpers.ts';
import { exportIn, gitEnv } from '../2892/helpers.ts';
import { AC, CHANGED_STILLS, blockedOffMacArm64, describeStills, fallbackStills, listedStills, mergeBaseShow, unlistedChanges } from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const keep = useFileTemp();
let lab: { out: string; receipt: WebReceipt } | null = null;
function labNow(): { out: string; receipt: WebReceipt } {
  if (lab) return lab;
  const out = join(keep(), 'bundle');
  lab = { out, receipt: exportIn(shows(FULL), REPO, process.env, keep(), out, 'the lab exported by this commit') };
  return lab;
}

describe(`${AC[2]} no still drawn on this Mac changes its bytes, or each that changes is listed with its reason`, () => {
  it(`${AC[2]} every still the lab's bundle carries, drawn on this Mac, has the merge base's bytes, or each that changes is listed with its reason in ${CHANGED_STILLS}`, () => {
    blockedOffMacArm64();
    const now = labNow();
    const base = mergeBaseShow(temp(), 'the merge base\'s deep-show');
    const old = { out: join(temp(), 'bundle'), evidence: temp() };
    const was = exportIn(base.bin, base.cwd, gitEnv(), old.evidence, old.out, `the lab exported by the merge base ${base.base}`);
    const then = fallbackStills(old.out, was, 'the merge base\'s bundle');
    const stills = fallbackStills(now.out, now.receipt, 'this commit\'s bundle');
    const f = unlistedChanges(then, stills, listedStills());
    console.log(`${AC[2]} the merge base ${base.base}: ${describeStills(then)}; this commit: ${describeStills(stills)}; ${f.join(' | ') || 'no still unlisted'}`);
    none(f, `every still drawn on this Mac has the merge base's bytes, or ${CHANGED_STILLS} lists it with its reason`);
  }, TIMEOUT);

  it(`${AC[2]} the planted twin: one still of the lab's bundle one byte off fails unlisted and listed with no reason, naming the still, and passes listed with its reason`, () => {
    const now = labNow();
    const stills = fallbackStills(now.out, now.receipt, 'this commit\'s bundle');
    const first = [...stills.values()][0]!;
    const twin = copyBundle(now.out, join(temp(), 'twin'));
    const bytes = readFileSync(join(twin, first.path));
    const at = bytes.length >> 1;
    bytes[at] = (bytes[at] ?? 0) ^ 1;
    writeFileSync(join(twin, first.path), bytes);
    const moved = fallbackStills(twin, now.receipt, 'the twin');
    const changed = { was: first.sha, now: sha256(bytes) };
    failsNaming(unlistedChanges(stills, moved, []), `the still ${first.key} `, 'the twin, its changed still unlisted');
    failsNaming(unlistedChanges(stills, moved, [{ ...changed, reason: ' ' }]), `the still ${first.key} `, 'the twin, its changed still listed with no reason');
    none(unlistedChanges(stills, moved, [{ ...changed, reason: 'one byte changed by the planted twin' }]), 'the twin, its changed still listed with its reason');
  }, TIMEOUT);
});
