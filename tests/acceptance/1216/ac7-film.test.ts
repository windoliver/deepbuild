import { describe, it } from 'vitest';
import { AC, AUDIT, FULL, LINE, MURAL_JOB, PLANTED, TIMEOUT, docId, failsNaming, hall, judge, look, mentions, names, none, rowLine, show, useShow, useTemp, type Row } from './helpers.ts';

const ID = AC.ac7;
const bin = useShow([FULL]);
const temp = useTemp();
const FILM = docId(71);

function lineFailures(row: Row | undefined): string[] {
  if (!row) return ['the verdict holds no film.audit row'];
  const failures = row.result === 'PASS' || row.result === 'FAIL' ? [] : [`the film audit didn't run to a result: ${rowLine(row)}`];
  const blocked = Array.isArray(row.raw['blocked']) ? row.raw['blocked'] : [];
  for (const i of [...row.issues, ...blocked]) if (typeof i === 'object' && i !== null && !Array.isArray(i) && mentions(i, LINE)) failures.push(`the film audit names the line ${LINE}: ${show(i)}`);
  return failures;
}

describe(`${ID} the disclosure line passes the film audit's readable text and reading holds`, () => {
  it(`${ID} in a 1920 × 1080 film of the fixture the line shows and the film audit raises nothing on it`, () => {
    const document = hall(FILM, { film: true });
    const seen = look(bin(FULL), temp(), FILM, document, [60, 300, 540]);
    none(seen.flatMap((s, i) => names(s.line, 'Generated') ? [] : [`at ${[1, 5, 9][i]} s the film draws no line naming Generated: ${JSON.stringify(s.line)}`]), 'the line shows in the film');
    const [film] = judge(bin(FULL), temp(), [{ doc: FILM, document, checks: [AUDIT] }], { jobs: [MURAL_JOB] });
    none(lineFailures(film!.rows[0]), 'the line is readable and held');
  }, TIMEOUT);

  it(`${ID} a planted line at 30% opacity fails readable text, naming the line`, () => {
    const [film] = judge(bin(FULL), temp(), [{ doc: FILM, document: hall(FILM, { film: true }), checks: [AUDIT] }], { jobs: [MURAL_JOB], planted: PLANTED.faintLine });
    failsNaming(lineFailures(film!.rows[0]), LINE, `the planted faint line (${PLANTED.faintLine})`);
  }, TIMEOUT);
});
