const ALL = 'a cargo step whose failed tests all say they are blocked reads BLOCKED with their first line';
const ONLY = 'a cargo step reads BLOCKED only when every failed test holds its one blocked panic and nothing else failed';
const ELSE = 'a blocked line changes nothing for a planned failure or for another runner';
const SERVER = "the kit starts the run's own sccache server on the build CPUs with the run's scratch as its temp folder";
const EMPTY = 'a proof that had nothing to prove reads INVALID, with the line that says so';
export const WRONG = {
  "blocked-still-fails": { test: ALL, edit: ["verdict.mjs", "if (blocked) return ['BLOCKED',", "if (blocked) return ['FAIL',"] },
  "blocked-passes": { test: ALL, edit: ["verdict.mjs", "if (blocked) return ['BLOCKED',", "if (blocked) return ['PASS',"] },
  "blocked-unsaid": { test: ALL, edit: ["verdict.mjs", "every failed test says it is blocked: ${blocked}; ", ""] },
  "blocked-any-one": { test: ONLY, edit: ["verdict.mjs", "blocked.length === failed ?", "blocked.length > 0 ?"] },
  "blocked-beside-other-lines": { test: ONLY, edit: ["verdict.mjs", "lines.length === 2 || (lines.length === 3 && note.startsWith('note: run with `RUST_BACKTRACE=1`'))", "true"] },
  "blocked-beside-an-uncounted-program": { test: ONLY, edit: ["verdict.mjs", "!other && named && ", "!other && "] },
  "blocked-by-another-thread": { test: ONLY, edit: ["verdict.mjs", "panic.startsWith(by)", "/panicked at /.test(panic)"] },
  "blocked-before-an-error": { test: ONLY, edit: ["verdict.mjs", " && note.startsWith('note: run with `RUST_BACKTRACE=1`')", ""] },
  "blocked-anywhere-in-the-line": { test: ONLY, edit: ["verdict.mjs", "words.startsWith('BLOCKED:')", "words.includes('BLOCKED:')"] },
  "blocked-beside-an-error": { test: ONLY, edit: ["verdict.mjs", "(/^error/.test(line) && !OWN_ERROR.test(line)) || ", ""] },
  "blocked-crash-at-exit": { test: ONLY, edit: ["verdict.mjs", " || line.includes(\"process didn't exit successfully\")", ""] },
  "blocked-beside-a-program-ended-mid-test": { test: ONLY, edit: ["verdict.mjs", "const RERUN = /error: test failed, to rerun pass /,", "const RERUN = /^error: test failed, to rerun pass /,"] },
  "blocked-any-error-its-own": { test: ONLY, edit: ["verdict.mjs", "const OWN_ERROR = /^error: (test failed, to rerun pass |\\d+ targets? failed:)/;", "const OWN_ERROR = /^error: /;"] },
  "blocked-by-a-passed-test": { test: ONLY, edit: ["verdict.mjs", "failing = line === 'failures:';", "failing = true;"] },
  "blocked-in-any-runner": { test: ELSE, edit: ["verdict.mjs", "counterOf(step) === 'cargo' && blockedOnly", "blockedOnly"] },
  "blocked-for-a-planned-red": { test: ELSE, edit: ["verdict.mjs", "  if (step.fails !== undefined) {", "  if (step.fails !== undefined && !/BLOCKED:/.test(text)) {"] },
  "server-unstarted": { test: SERVER, edit: ["run.mjs", "    await this.serve();\n", ""] },
  "server-any-cpus": { test: SERVER, edit: ["run.mjs", "['taskset', '-c', LIMITS.buildCpus, SCCACHE, '--start-server']", "[SCCACHE, '--start-server']"] },
  "server-any-temp": { test: SERVER, edit: ["run.mjs", "{ cwd: this.out, env: this.env, seconds: 60 }", "{ cwd: this.out, env: { ...this.env, TMPDIR: '/tmp' }, seconds: 60 }"] },
  "server-failure-unseen": { test: SERVER, edit: ["run.mjs", "    if (!existsSync(this.env.SCCACHE_SERVER_UDS)) return \"this run's own sccache server did not start (_setup.log)\";\n", ""] },
  "empty-passes": { test: EMPTY, edit: ["verdict.mjs", "  if (empty && code === 0 && !bad.length) return ['INVALID', says];\n", ""] },
  "empty-before-unread": { test: EMPTY, edit: ["verdict.mjs", "(?:before: no tagged test to run on the merge base|trace: the change names no issue)", "(?:trace: the change names no issue)"] },
  "empty-trace-unread": { test: EMPTY, edit: ["verdict.mjs", "(?:before: no tagged test to run on the merge base|trace: the change names no issue)", "(?:before: no tagged test to run on the merge base)"] },
  "empty-by-hand-passes": { test: EMPTY, edit: ["verdict.mjs", "trace: the change names no issue)\\b.*$/m", "trace: the change names no issue.*)$/m"] },
  "empty-hides-another-line": { test: EMPTY, edit: ["verdict.mjs", "if (empty && code === 0 && !bad.length) return", "if (empty && (code === 0 || bad.length)) return"] },
  "empty-at-any-exit": { test: EMPTY, edit: ["verdict.mjs", "if (empty && code === 0 && !bad.length) return", "if (empty && !bad.length) return"] },
  "empty-anywhere-in-a-line": { test: EMPTY, edit: ["verdict.mjs", "const EMPTY_PROOF = /^PASS (?:", "const EMPTY_PROOF = /PASS (?:"] },
  "empty-in-any-script": { test: EMPTY, edit: ["verdict.mjs", "const empty = counterOf(step) === 'proof' && ", "const empty = "] },
  "empty-unsaid": { test: EMPTY, edit: ["verdict.mjs", "[empty && `it says it had nothing to prove: ${brief(empty)}`, ", "["] },
  "empty-hides-a-failure": { test: EMPTY, edit: ["verdict.mjs", "if (empty && code === 0 && !bad.length) return", "if (empty && code === 0) return"] },
};
