import { describe, expect, it } from 'vitest';
import { AC, QUOTED, VERBS } from './helpers.ts';

const cases = VERBS.flatMap(({ verb, name, check, lead }) => QUOTED.map(({ form, tail }) => ({ verb, name, check, form, command: `${lead} ${tail}` })));

describe(`${AC.quoted} a quoted heredoc keeps $() and backticks in its body literal, so it still passes`, () => {
  it.each(cases)(`${AC.quoted} $name returns true for gh pr $verb with a quoted heredoc $form holding a literal $() and backticks`, ({ name, check, command }) => {
    expect(check(command), `${name} must accept ${JSON.stringify(command)}: a quoted heredoc's body is literal text`).toBe(true);
  });
});
