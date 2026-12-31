const NONE = 'a proof has no company in a guard, a fixture of a test, or its own unit';
const EACH = 'a second proof starts when memory, a warm pair and the CPUs are there, and is told each that is not';
const PAIR = 'the pair is the one the throttle gives next, after that of a proof without a bay yet';
const BUSY = 'busy is what some CPUs did between two readings, waiting for a disk not counted';
const SEEN = 'a proof is seen however it was started, and one that starts within the minute too';
const READ = "the machine's own readings are GiB and CPUs";
const HELD = 'the minute counts as testing time, and a proof without room is not run';
export const WRONG = {
  'guard-counts': { test: NONE, edit: [" || lanes.join(' ') === 'guard'", ''] },
  'fixture-counts': { test: NONE, edit: [" || /^runs\\/[^/]+\\/out(\\/|$)/.test(place)", ''] },
  'own-counts': { test: NONE, edit: ['unit === own || place', 'place'] },
  'any-memory': { test: EACH, edit: ['memory < LIMITS.secondProofGiB && ', 'false && '] },
  'any-cpus': { test: EACH, edit: ['cpus > LIMITS.secondProofBusy && ', 'false && '] },
  'seal-unread': { test: EACH, edit: ['!orElse(() => readFileSync(join(root, `${pair}`, `${role}.seal.json`)).length, 0) || ', ''] },
  'cold-is-warm': { test: EACH, edit: [" || !listed(join(root, `${pair}`, role, 'target/debug')).names.length", ''] },
  'any-pair': { test: PAIR, edit: ['[units.length - Math.min(units.length, heldBays(table, own).size)]', '[0]'] },
  'table-unread': { test: PAIR, edit: ['given && !given.has(index)', '!given?.has(index)'] },
  'a-third': { test: PAIR, edit: ['units.length > 1', 'units.length > 2'] },
  'disk-is-busy': { test: BUSY, edit: ['idle = spent[3] + spent[4]', 'idle = spent[3]'] },
  'every-cpu': { test: BUSY, edit: ['cpu >= first && cpu <= last', 'cpu >= 0'] },
  'runs-on': { test: HELD, edit: ['if (this.halted || company.missing) {', 'if (this.halted) {'] },
  'any-guard': { test: SEEN, edit: ["lanes.join(' ') === 'guard'", "lanes[0] === 'guard'"] },
  'flag-hides': { test: SEEN, edit: ["rest.findIndex((arg) => !arg.startsWith('-'))", '0'] },
  'looks-once': { test: SEEN, edit: ['units = under(), memory', 'units = first, memory'], also: ['if (!under().length) return {};', 'const first = under(); if (!first.length) return {};'] },
  'dead-grant': { test: PAIR, edit: ["cls === 'bay-pair' && startedAt(pid, start)", "cls === 'bay-pair'"] },
  'bytes': { test: READ, edit: ['freemem() / 2 ** 30', 'freemem()'] },
  'minute-free': { test: HELD, edit: ['Math.max(1, left - Math.floor((Date.now() - asked) / 1000))', 'Math.max(1, left)'] },
  'no-limit': { test: HELD, edit: ['Math.max(1, left - Math.floor((Date.now() - asked) / 1000))', 'left - Math.floor((Date.now() - asked) / 1000)'] },
};
