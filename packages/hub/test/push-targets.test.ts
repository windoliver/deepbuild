import fc from 'fast-check';
import { expect, it } from 'vitest';
import { pushTargets } from '../src/holds.js';

const remote = fc.constantFrom('upstream', 'fork', 'git@forge.test:me/repo.git', 'https://forge.test/me/repo.git');
const flag = fc.constantFrom('--force-with-lease', '-u', '--tags', '-o ci.skip', '--push-option ci.skip');
const toFile = fc.constantFrom('>/dev/null', '> out.log', '2> err.log', '>> out.log', '< /dev/null', '2>/dev/null');
const redirection = fc.oneof(toFile, fc.constant('2>&1'));
const noise = fc.array(fc.oneof(flag, toFile), { maxLength: 3 });
const gap = fc.constantFrom(' ', '  ', ' \\\n  ');

const line = fc.record({ before: noise, remote: fc.option(remote, { nil: undefined }), ref: fc.constantFrom('', 'main', 'HEAD:refs/heads/topic'), after: fc.array(redirection, { maxLength: 2 }), comment: fc.constantFrom('', '# origin is the default', '# to upstream'), gap })
  .map(({ before, remote, ref, after, comment, gap }) => ({
    text: ['git push', ...before, ...(remote ? [remote, ...(ref ? [ref] : [])] : []), ...after, ...(comment ? [comment] : [])].join(gap),
    goes: remote ?? 'origin',
  }));

it('a push goes to the remote it names, never to a redirection, its file, a comment or a carried-on line (3000 cases, seed 1098)', () => {
  fc.assert(fc.property(line, ({ text, goes }) => {
    expect(pushTargets(text)).toEqual([{ kind: 'remote', ref: goes }]);
  }), { seed: 1098, numRuns: 3000 });
});
