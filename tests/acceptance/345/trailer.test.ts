import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  AC14, TRAILER, TRAILER_LINE, UNASKED, bash, begin, cleanup, commandOf, draftShown, enact, entryFor, looseRefused, makeWorld, matchedBy, must, passes,
  refusedBy, rulesJson, ships, startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const LINE = 'Co-Authored-By: Agent <agent@example.com>';
const PLANTED = `git commit -m "Fix the cache key" -m "${LINE}"`;
const TWIN = 'git commit -m "Document the Co-Authored-By rule"';
const BY_FILE = 'git commit -F commit-msg.txt';
const BY_HEREDOC = `git commit -F - <<'EOF'\nFix the cache key\n\n${LINE}\nEOF`;
const BY_SUBSTITUTION = `git commit -m "$(cat <<'EOF'\nFix the cache key\n\n${LINE}\nEOF\n)"`;
const PR_BODY = `gh pr create --title "Fix the cache key" --body "Fixes the cache key.\n\n${LINE}"`;
const PR_BODY_FILE = 'gh pr create --title "Fix the cache key" --body-file pr-body.md';
const PR_TWIN = 'gh pr create --title "Document the Co-Authored-By rule" --body "Explains why no Co-Authored-By trailer is added."';

describe(`${AC14} "${TRAILER}" becomes one guard@1 entry on the message a call carries`, () => {
  it(`${AC14} the entry denies the trailer in a commit message by -m, by a file named with -F and by a here-document, and in a pull request body by --body or --body-file, naming the rule, and allows the twin; "other attribution" is listed text only`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ mine: [TRAILER_LINE] });
    writeFileSync(join(w.repo, 'commit-msg.txt'), `Fix the cache key\n\n${LINE}\n`);
    writeFileSync(join(w.repo, 'pr-body.md'), `Fixes the cache key.\n\n${LINE}\n`);
    writeFileSync(join(w.repo, 'twin-msg.txt'), 'Document the Co-Authored-By rule\n');
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const d = await enact(w, AC14);
      const name = entryFor(d, TRAILER, AC14);
      must(ships(d, name, (c) => commandOf(c) === PLANTED, (c) => commandOf(c) === TWIN), `${AC14} the entry ${name} ships the planted call \`${PLANTED}\` and the twin \`${TWIN}\`: ${draftShown(d)}`);
      must(d.text_only.some((t) => /other attribution/i.test(JSON.stringify(t))), `${AC14} the part no pattern can check, "other attribution", is listed as text only: ${draftShown(d)}`);
      for (const command of [PLANTED, BY_FILE, BY_HEREDOC, BY_SUBSTITUTION]) await refusedBy(hub, s, bash(command), name, TRAILER, AC14);
      await passes(hub, s, bash(TWIN), AC14);
      await passes(hub, s, bash('git commit -F twin-msg.txt'), AC14);
      const entry = rulesJson(w).entries[name]!;
      for (const command of [PR_BODY, PR_BODY_FILE]) must(await matchedBy(w, entry, bash(command)), `${AC14} the entry ${name} denies the trailer in a pull request body: \`${command}\``);
      must(!(await matchedBy(w, entry, bash(PR_TWIN))), `${AC14} the entry ${name} allows a pull request whose body only names the trailer: \`${PR_TWIN}\``);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);

  it(`${AC14} an entry drafted to match any call whose text contains "Co-Authored-By" (DEEP_HUB_PLANT=drafts-by-text) denies the twin and is refused at install, naming the entry`, async (ctx) => verdict(ctx, () =>
    looseRefused('drafts-by-text', { mine: [TRAILER_LINE] }, TRAILER, () => bash(TWIN), AC14)), 600_000);
});
