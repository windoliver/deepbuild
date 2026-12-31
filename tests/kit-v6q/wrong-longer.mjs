const COUNT = "the count is of the names that the issue's suites list at the plan's head, each once a suite";
const BOUND = "a proof's bound goes by the count, and no other step's does";
const ENDS = 'the longer bound ends with January 2027';
const SPENDS = 'only the proof spends the longer seconds, by the count of the tree it runs in';
const NAMED = 'a plan may name a longer bound for its one proof, and no other step gains by it';
const RULING = 'a ruled bound holds only by a RULING of the coordinator for this run, after its ASK, with the same seconds';
const READS = 'the run reads the RULING before its proof, and only the proof spends the ruled seconds';
const TIMES = "a proof's log lines are timed beside the log, which keeps its bytes";
const EXPECTS = 'a plan says what its proof is thought to take, at most its bound, and no other step does';
const STARTS = 'a proof starts only with as much of the testing time left as it expects';
export const WRONG = {
  'counts-entries': { test: COUNT, edit: ['run.mjs', 'new Set(names).size', 'names.length'] },
  'any-json': { test: COUNT, edit: ['run.mjs', '!Array.isArray(twins) && lists.every(Array.isArray) && ', ''] },
  'any-suite': { test: COUNT, edit: ['run.mjs', '${issue}(-[^/]+)?/twins', '${issue}[^/]*/twins'] },
  'one-suite': { test: COUNT, edit: ['run.mjs', '${issue}(-[^/]+)?/twins', '${issue}/twins'] },
  'writes-in-the-checkout': { test: COUNT, edit: ['run.mjs', 'git = (...args) => inSource(env, ...args)', 'git = (...args) => inSource({}, ...args)'] },
  'another-minute': { test: BOUND, edit: ['plan.mjs', 'secondsAWrongProgram: 60', 'secondsAWrongProgram: 61'] },
  'no-end-to-it': { test: BOUND, edit: ['plan.mjs', 'proofSecondsMost: 7200', 'proofSecondsMost: 14400'] },
  'any-step': { test: BOUND, edit: ['plan.mjs', 'isProof(step) ? proofBound(listed, ruled) : LIMITS.testingHour', 'proofBound(listed, ruled)'] },
  'unit-ends-first': { test: BOUND, edit: ['plan.mjs', 'LIMITS.testingHour + longerSeconds(listed, ruledOf(plan)) + 3600', 'LIMITS.testingHour + 3600'] },
  'for-ever': { test: ENDS, edit: ['plan.mjs', "'2027-02-01'", "'2127-02-01'"] },
  'all-spend': { test: SPENDS, edit: ['run.mjs', 'listed = isProof(step) ? listedAt((...args) => this.git(args).text, this.trees[at], this.plan.issue) : 0', 'listed = listedAt((...args) => this.git(args).text, this.trees[at], this.plan.issue)'] },
  'tree-unread': { test: SPENDS, edit: ['run.mjs', 'if (past) return', 'if (false) return'] },
  'ruled-any-number': { test: NAMED, edit: ['plan.mjs', 'ok: whole(7201, 14_400) }', 'ok: whole(1, 99_999) }'] },
  'ruled-without-proof': { test: NAMED, edit: ['plan.mjs', 'if (ruledOf(plan) && proofs !== 1)', 'if (false)'] },
  'ruled-unit-ends-first': { test: NAMED, edit: ['plan.mjs', 'longerSeconds(listed, ruledOf(plan)) + 3600', 'longerSeconds(listed) + 3600'] },
  'ruling-any-seconds': { test: RULING, edit: ['run.mjs', 'one proof of at most ${seconds} s\\\\b`', 'one proof of at most \\\\d+ s\\\\b`'] },
  'ruling-seconds-begin': { test: RULING, edit: ['run.mjs', 'one proof of at most ${seconds} s\\\\b`', 'one proof of at most ${seconds}`'] },
  'ruling-any-words': { test: RULING, edit: ['run.mjs', '[^:]*: one proof', '.*one proof'] },
  'ruling-any-writer': { test: RULING, edit: ['run.mjs', 'Z coord-test-runs\\\\b[^:]*: one', 'Z [^:]*: one'] },
  'ruling-before-ask': { test: RULING, edit: ['run.mjs', 'lines.slice(asked + 1).findLast(', 'lines.findLast('] },
  'ruling-older-counts': { test: RULING, edit: ['run.mjs', '.findLast((line) => line.startsWith(`RULING ${name} `))', '.find((line) => line.startsWith(`RULING ${name} `))'] },
  'ruling-any-run': { test: RULING, edit: ['run.mjs', 'line.startsWith(`RULING ${name} `)', 'line.startsWith(\'RULING \')'] },
  'ruling-quoted': { test: RULING, edit: ['run.mjs', 'new RegExp(`^RULING \\\\S+ ', 'new RegExp(`RULING \\\\S+ '] },
  'ruling-unread-by-run': { test: READS, edit: ['run.mjs', 'return unruled(this.name, this.plan);', 'return null;'] },
  'ruled-two-proofs': { test: NAMED, edit: ['plan.mjs', 'proofs !== 1', 'proofs === 0'] },
  'ruling-unread': { test: READS, edit: ['run.mjs', ' ?? (ruled ? this.unruled() : null)', ''] },
  'ruled-all-spend': { test: READS, edit: ['run.mjs', 'const ruled = isProof(step) ? ruledOf(this.plan) : 0;', 'const ruled = ruledOf(this.plan);'] },
  'timed-at-the-end': { test: TIMES, edit: ['inside.mjs', 'times && setInterval(stamp, 250)', '0'] },
  'last-untimed': { test: TIMES, edit: ['inside.mjs', '  if (times) stamp();\n', ''] },
  'expects-unasked': { test: EXPECTS, edit: ['plan.mjs', '!(step.expects <= step.bound)', 'step.expects > step.bound'] },
  'expects-past-the-bound': { test: EXPECTS, edit: ['plan.mjs', '!(step.expects <= step.bound)', 'step.expects === undefined'] },
  'expects-any-number': { test: EXPECTS, edit: ['plan.mjs', 'ok: whole(60, 14_400) }', 'ok: () => true }'] },
  'expects-any-step': { test: EXPECTS, edit: ['plan.mjs', "if (!isProof(step) && step.expects !== undefined)", 'if (false)'] },
  'expects-unsaid': { test: EXPECTS, edit: ['plan.mjs', "${expects === undefined ? '' : ` (expects ${expects} s)`}", ''] },
  'short-starts': { test: STARTS, edit: ['run.mjs', 'isProof(step) && seconds < step.expects ?', 'false ?'] },
  'short-by-the-bound': { test: STARTS, edit: ['run.mjs', 'isProof(step) && seconds < step.expects ?', 'isProof(step) && seconds < step.bound ?'] },
  'short-by-a-second': { test: STARTS, edit: ['run.mjs', 'isProof(step) && seconds < step.expects ?', 'isProof(step) && seconds <= step.expects ?'] },
  'short-under-a-minute-unsaid': { test: STARTS, edit: ['run.mjs', '    if (short(left)) return reading;\n', ''] },
  'short-before-the-minute': { test: STARTS, edit: ['run.mjs', 'if (short(left - Math.floor((Date.now() - asked) / 1000))) {', 'if (short(left)) {'] },
  'short-minute-unspent': { test: STARTS, edit: ['run.mjs', '        this.testing += (Date.now() - asked) / 1000;\n        return reading;', '        return reading;'] },
  'short-before-the-block': { test: STARTS, edit: ['run.mjs', "    const missing = (step.needs", "    if (short(left)) return reading;\n    const missing = (step.needs"] },
  'example-expects-nothing': { test: 'the plans under examples are plans this version takes', edit: ['examples/landing.json', '"expects": 2400, ', ''] },
};
