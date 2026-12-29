const COUNT = "the count is of the names that the issue's suites list at the plan's head, each once a suite";
const BOUND = "a proof's bound goes by the count, and no other step's does";
const ENDS = 'the longer bound ends with January 2027';
const SPENDS = 'only the proof spends the longer seconds, by the count of the tree it runs in';
const TIMES = "a proof's log lines are timed beside the log, which keeps its bytes";
export const WRONG = {
  'counts-entries': { test: COUNT, edit: ['run.mjs', 'new Set(names).size', 'names.length'] },
  'any-json': { test: COUNT, edit: ['run.mjs', '!Array.isArray(twins) && lists.every(Array.isArray) && ', ''] },
  'any-suite': { test: COUNT, edit: ['run.mjs', '${issue}(-[^/]+)?/twins', '${issue}[^/]*/twins'] },
  'one-suite': { test: COUNT, edit: ['run.mjs', '${issue}(-[^/]+)?/twins', '${issue}/twins'] },
  'writes-in-the-checkout': { test: COUNT, edit: ['run.mjs', 'git = (...args) => inSource(env, ...args)', 'git = (...args) => inSource({}, ...args)'] },
  'another-minute': { test: BOUND, edit: ['plan.mjs', 'secondsAWrongProgram: 60', 'secondsAWrongProgram: 61'] },
  'no-end-to-it': { test: BOUND, edit: ['plan.mjs', 'proofSecondsMost: 7200', 'proofSecondsMost: 14400'] },
  'any-step': { test: BOUND, edit: ['plan.mjs', 'isProof(step) ? proofBound(listed) : LIMITS.testingHour', 'proofBound(listed)'] },
  'unit-ends-first': { test: BOUND, edit: ['plan.mjs', 'LIMITS.testingHour + longerSeconds(listed) + 3600', 'LIMITS.testingHour + 3600'] },
  'for-ever': { test: ENDS, edit: ['plan.mjs', "'2027-02-01'", "'2127-02-01'"] },
  'all-spend': { test: SPENDS, edit: ['run.mjs', 'listed = isProof(step) ? listedAt((...args) => this.git(args).text, this.trees[at], this.plan.issue) : 0', 'listed = listedAt((...args) => this.git(args).text, this.trees[at], this.plan.issue)'] },
  'tree-unread': { test: SPENDS, edit: ['run.mjs', 'if (past) return', 'if (false) return'] },
  'timed-at-the-end': { test: TIMES, edit: ['inside.mjs', 'times && setInterval(stamp, 250)', '0'] },
  'last-untimed': { test: TIMES, edit: ['inside.mjs', '  if (times) stamp();\n', ''] },
};
