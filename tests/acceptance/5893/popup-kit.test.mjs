import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const COMMITTED_LEDGER = join(REPO, 'crates', 'deep-show', 'kit-ledger.json');
const KIT_SEED = 138;
const REPLAYED_PATCH_SEED = 6757756991705043;
const REPLAYED_PATCH_DIGEST = 'a7a5abae586228e32a4403976c32e45d6a1b364bd44a6740a8cb8eba7b57e351';
const SECOND_FAILING_PATCH_SEED = 2222552297067757;

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5893-')));
after(() => rmSync(scratch, { recursive: true, force: true }));

function childEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  return { ...env, NO_COLOR: '1', CARGO_TARGET_DIR: TARGET, DEEP_LEASE_WAIT: process.env.DEEP_LEASE_WAIT ?? '5' };
}

function buildDeepShowUnderLease() {
  const build = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '--bin', 'deep-show'], {
    cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28,
  });
  const said = `${build.stdout ?? ''}\n${build.stderr ?? ''}`;
  if (/^(?:INCONCLUSIVE no grant|INCONCLUSIVE throttle|BLOCKED throttle)\b/m.test(said)) {
    throw Error(`INCONCLUSIVE: the throttle gave the deep-show build no grant, so the kit never ran:\n${said.slice(-2000)}`);
  }
  assert.equal(build.status, 0, `scripts/lease cargo build --locked --bin deep-show failed:\n${said.slice(-3000)}`);
  const binary = join(scratch, 'deep-show');
  copyFileSync(join(TARGET, 'debug', 'deep-show'), binary);
  return binary;
}

let kitReplies;
function popupKitAtSeed138WithReplays() {
  if (kitReplies) return kitReplies;
  const binary = buildDeepShowUnderLease();
  const evidence = join(scratch, 'evidence');
  mkdirSync(evidence);
  const ledger = join(scratch, 'ledger', 'kit-ledger.json');
  const scenario = {
    evidence,
    calls: [
      { call: 'kit', modules: ['popup'], seed: KIT_SEED, ledger },
      { call: 'kit', modules: ['popup'], parts: ['patch_fuzz'], patch_seed: REPLAYED_PATCH_SEED },
      { call: 'kit', modules: ['popup'], parts: ['patch_fuzz'], patch_seed: SECOND_FAILING_PATCH_SEED },
    ],
  };
  const run = spawnSync(binary, ['run'], {
    cwd: REPO, env: childEnv(), input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30,
  });
  assert.equal(run.status, 0, `deep-show run exited ${run.status}: ${(run.stdout ?? '').slice(0, 2000)} ${(run.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse(run.stdout.trim().split('\n')[0]);
  assert.equal(answer.ok, true, `deep-show refused the kit calls: ${JSON.stringify(answer).slice(0, 2000)}`);
  const [whole, replay, secondReplay] = answer.replies;
  kitReplies = { whole, replay, secondReplay, ledger };
  return kitReplies;
}

function popupPatchFuzz(reply) {
  const popup = reply.modules.find((m) => m.module === 'popup');
  assert.ok(popup, `the kit reply holds no popup module: ${JSON.stringify(reply.modules.map((m) => m.module))}`);
  const part = popup.parts.find((p) => p.part === 'patch_fuzz');
  assert.ok(part, `popup's reply holds no patch_fuzz part: ${JSON.stringify(popup.parts.map((p) => p.part))}`);
  return part;
}

test('#5893.2d1acba5 popup passes patch_fuzz in the kit at seed 138, and the replays of patch seeds 6757756991705043 and 2222552297067757 hold law 5', () => {
  const { whole, replay, secondReplay } = popupKitAtSeed138WithReplays();
  assert.equal(whole.seed, KIT_SEED);
  const fuzz = popupPatchFuzz(whole);
  assert.equal(fuzz.verdict, 'PASS', `popup's patch_fuzz at seed 138: ${JSON.stringify(fuzz.failures).slice(0, 2000)} laws ${JSON.stringify(fuzz.stats?.laws)}`);
  assert.equal(fuzz.ran, fuzz.declared);
  assert.ok(fuzz.stats.laws['5'].checked > 0, `law 5 was never checked at seed 138: ${JSON.stringify(fuzz.stats.laws)}`);
  assert.equal(fuzz.stats.laws['5'].failed, 0);

  const replayed = popupPatchFuzz(replay);
  assert.equal(replayed.stats.digest, REPLAYED_PATCH_DIGEST, 'the replay drew another patch than the issue names');
  assert.equal(replayed.stats.accepted, 1);
  assert.deepEqual(replayed.stats.laws['5'], { checked: 1, failed: 0 });

  const second = popupPatchFuzz(secondReplay);
  assert.deepEqual(second.stats.laws['5'], { checked: 1, failed: 0 });
});

test("#5893.66a85955 the committed kit ledger's popup record is the one popup's whole kit run at seed 138 writes", () => {
  const { whole, ledger } = popupKitAtSeed138WithReplays();
  const popup = whole.modules.find((m) => m.module === 'popup');
  const written = JSON.parse(readFileSync(ledger, 'utf8')).popup;
  assert.equal(written.verdict, popup.verdict);
  assert.equal(written.digest, popup.digest);
  const committed = JSON.parse(readFileSync(COMMITTED_LEDGER, 'utf8')).popup;
  assert.deepEqual(committed, written);
});
