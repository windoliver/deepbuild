export const ABSENCE = {
  folder: 'tests/acceptance/1520/',
  tags: ['#1520.14eb37c8', '#1520.2a47c7e1', '#1520.3723b73b', '#1520.a3bd04e2', '#1520.9d58db06'],
};
const TAGS = ABSENCE.tags.map((tag) => tag.replace('.', '\\.')).join('|');
export const ABSENCE_MARKER = new RegExp(`//\\s*absence:\\s*(${TAGS})\\s+\\S`);

export function titledTags(code, siblings) {
  const named = new Map();
  for (const source of [code, ...siblings]) for (const m of source.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*(['"`])([^'"`\n]*)\2/g)) named.set(m[1], m[3]);
  const titled = new Set();
  for (const m of code.matchAll(/(?<![\w$.])(?:test|it)(?:\s*\.\s*\w+)*\s*\(\s*(['"`])((?:(?!\1)[^\n\\]|\\.)*)\1/g)) {
    const title = m[1] === '`' ? m[2].replace(/\$\{\s*([\w$]+)\s*\}/g, (_, name) => named.get(name) ?? '') : m[2];
    for (const tag of ABSENCE.tags) if (title.includes(tag)) titled.add(tag);
  }
  return titled;
}
