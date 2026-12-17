import { expect, it } from 'vitest';
import { briefOf, type Brief } from '@deepbuild/briefs';

const words = 'Plan a trip for families';
const audience = { id: 'audience', field: 'for', text: 'Families', cites: [{ at: 'words', quote: 'families' }] };
const defaults = [
  ['holds', 'What your words ask for, and nothing more.'],
  ['leaves_out', "Anything your words don't ask for."],
  ['proves', 'Each line above holds in the finished version.'],
  ['goes', 'Kept in its own folder on this computer, where you open it.'],
].map(([field, text]) => ({ id: `default:${field}`, field, text, cites: [], default: true }));

const task = (title: string, ...blocked_by: string[]) => ({ title, serves: ['audience'], criteria: ['Families'], blocked_by });
const missing = (title: string, names: string) => ({ title, why: `it waits on a task the brief doesn't hold (${names})` });
const cycle = (title: string) => ({ title, why: 'it waits on itself through other tasks' });

function checkBrief(draft: Brief['tasks'], tasks: Brief['tasks'], left_out: Brief['left_out']) {
  const answer = structuredClone({ makes: 'plan', lines: [audience], tasks: draft });
  expect(briefOf(answer, new Map([['words', words]]), [], words)).toStrictEqual({
    makes: 'plan', software: false, lines: [audience, ...defaults],
    promises: [{ line: 'default:proves', kind: 'document' }],
    tasks, left_out, held: [], fits: null, every: null,
  });
}

it('names each missing predecessor once and keeps all 96 tasks in order when Task 0 can start', () => {
  const broken = Array.from({ length: 96 }, (_, i) => task(`Task ${i}`, `Task ${i - 1}`));
  const valid = [task('Task 0'), ...broken.slice(1)];
  checkBrief(broken, [], broken.map(({ title }, i) => missing(title, `Task ${i - 1}`)));
  checkBrief(valid, valid, []);
});

it('reports a cycle and both branches in removal order while keeping unrelated work in draft order', () => {
  const read = task('Read', 'TRIP   MAP');
  const map = task('Trip map');
  checkBrief([
    task('Join', 'Right', 'Left'), task('Right', 'A', 'Root'), read, task('Left', 'root'),
    task('A', 'B', 'Absent'), task('Root', 'Absent'), task('B', 'A'), map,
  ], [read, map], [
    cycle('A'), missing('Root', 'Absent'), cycle('B'),
    missing('Right', 'A, Root'), missing('Left', 'root'), missing('Join', 'Right, Left'),
  ]);
});
