import { describe, expect, it } from 'vitest';
import { AC, UNQUOTED, VERBS } from './helpers.ts';

const cases = VERBS.flatMap(({ verb, name, check, lead }) => UNQUOTED.map(({ form, tail }) => ({ verb, name, check, form, command: `${lead} ${tail}` })));

describe(`${AC.unquoted} an unquoted heredoc runs the substitutions in its body, so it is not one lone gh pr command`, () => {
  it.each(cases)(`${AC.unquoted} $name returns false for gh pr $verb with $form`, ({ name, check, command }) => {
    expect(check(command), `${name} must refuse ${JSON.stringify(command)}: the shell runs the substitution inside an unquoted heredoc's body`).toBe(false);
  });
});
