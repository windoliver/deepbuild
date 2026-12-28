import fc from 'fast-check';
import { expect, it } from 'vitest';
import { maskIn } from '../src/index.js';

const action = fc.constantFrom('rm -rf tmp', 'echo done', 'exit', 'exit 0', 'exit 00', 'exit 1', 'exit $rc', 'rc=$?', 'echo exit 0');
const zero = /^exit 0+$/;

it('a trap masks the run exactly when one part of its action, quoted either way and after -- or not, is exit 0', () => {
  fc.assert(fc.property(fc.array(action, { minLength: 1, maxLength: 4 }), fc.constantFrom('; ', ' && ', ' || '), fc.constantFrom("'", '"'), fc.boolean(), (parts, join, quote, dashes) => {
    const quoted = `trap ${dashes ? '-- ' : ''}${quote}${parts.join(join)}${quote}`;
    expect(maskIn(`${quoted} EXIT && npm test`)).toBe(parts.some((part) => zero.test(part)) ? quoted : null);
  }), { includeErrorInReport: true });
});
