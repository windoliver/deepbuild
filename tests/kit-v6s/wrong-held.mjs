export const CARRIES = 'a later proof keeps the main of the run whose record it is given, and carries the line that run passed';
export const REFUSES = "a main is not held where the record's tree, the head or a shared file rules it out";
export const CHECKS = 'check prints both mains and what main changed between them, and refuses a shared file';
export const GATE = 'the gate ends a run whose earlier tree cannot be had, and nothing starts';
export const CLONE = 'a main that moved after the gate is looked at again in the clone';

export const WRONG = {
  'newest-taken': { test: CARRIES, edit: ['run.mjs', '      main = held.main;\n', ''] },
  'origin-unmoved': { test: CARRIES, edit: ['run.mjs', "if (!this.git(['update-ref', 'refs/remotes/origin/main', main]).ok)", 'if (false)'] },
  'tree-unmade': { test: CARRIES, edit: ['run.mjs', "at === 'trial' ? git('merge-tree', '--write-tree', theirs, main)", "at === 'trial' ? wanted"] },
  'held-unsaid': { test: CARRIES, edit: ['run.mjs', '${this.held ? ` (held from', '${false ? ` (held from'] },
  'start-unsaid': { test: CARRIES, edit: ['run.mjs', 'const held = this.held ? ` main', 'const held = false ? ` main'] },
  'carry-unsaid': { test: CARRIES, edit: ['run.mjs', 'const passed = unpassed ?', 'const passed = false ?'] },
  'carry-always-said': { test: CARRIES, edit: ['run.mjs', "name === step.name && state !== 'PASS'));", 'name === step.name));'] },
  'plain-plan-held': { test: CARRIES, edit: ['run.mjs', 'if (plan.earlierRecord) {\n      const earlier = this.earlier(), held', 'if (true) {\n      const earlier = this.earlier(), held'] },
  'any-tree': { test: REFUSES, edit: ['run.mjs', 'if (!tree || tree !== wanted)', 'if (!tree)'] },
  'always-at-trial': { test: REFUSES, edit: ['run.mjs', "at === 'trial' ? git('merge-tree'", "true ? git('merge-tree'"] },
  'head-with-newer-main': { test: REFUSES, edit: ['run.mjs', 'if (!taken || !holds(main, taken))', 'if (!taken)'] },
  'not-on-main': { test: REFUSES, edit: ['run.mjs', 'if (!main || !holds(newest, main))', 'if (!main)'] },
  'plan-main-unread': { test: REFUSES, edit: ['run.mjs', 'if (!holds(main, plan.main)) return refused(', 'if (false) return refused('] },
  'shared-passes': { test: REFUSES, edit: ['run.mjs', 'return held.shared.length ? {', 'return false ? {'] },
  'planted-unread': { test: REFUSES, edit: ['run.mjs', ', ...[plan.head, main].flatMap((sha) => plantedAt(git, sha, plan.issue))]', ']'] },
  'edited-unread': { test: REFUSES, edit: ['run.mjs', "path === 'lines.json' ? Object.keys(JSON.parse(git('show', `${sha}:${file}`))) : path ?? []", 'path ?? []'] },
  'check-shared-unsaid': { test: CHECKS, edit: ['kit.mjs', 'for (const path of held.shared) console.log(', 'for (const path of []) console.log('] },
  'check-not-refused': { test: CHECKS, edit: ['kit.mjs', 'if (held?.refused) refuse(held.refused);', ''] },
  'check-newest-unsaid': { test: CHECKS, edit: ['kit.mjs', '; the newest main is ${held.newest}.', '.'] },
  'planted-on-main-unread': { test: REFUSES, edit: ['run.mjs', '...[plan.head, main].flatMap(', '...[plan.head].flatMap('] },
  'any-base': { test: REFUSES, edit: ['run.mjs', 'if (!expected || base !== expected)', 'if (!expected)'] },
  'gate-unlooked': { test: GATE, edit: ['kit.mjs', 'if (plan.earlierRecord) {\n      const record', 'if (false) {\n      const record'] },
  'clone-unlooked': { test: CLONE, edit: ['run.mjs', 'if (held.refused) return held.refused;', ''] },
};
