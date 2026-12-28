export const WRONG = {
  'dead-holder': ["if (!state || state.startsWith('Z') || began !== start) return false;", "if (!state) return true;\n  if (state.startsWith('Z') || began !== start) return false;"],
  'any-start': ["|| began !== start) return false;", ') return false;'],
  'any-script': ["if (basename(program) !== 'node' || !/(^|\\/)scripts\\/proof\\.mjs$/.test(script ?? '')) return false;", ''],
  'own-unit': ['unit !== own && ', ''],
  'torn-record': ['filter(({ bay, broken }) => broken || !held.has(Number(bay)))', 'filter(({ bay }) => !held.has(Number(bay)))'],
  'any-bay': ['!held.has(Number(bay)))', '!held.size)'],
};
