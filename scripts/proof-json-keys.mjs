export function firstKeyNamedTwice(text) {
  const objects = [];
  let key = null;
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]:,]/g)) {
    if (token === '{' || token === '[') objects.push(token === '{' ? new Set() : null);
    else if (token === '}' || token === ']') objects.pop();
    else if (token === ':' && key !== null && objects.at(-1)) {
      if (objects.at(-1).has(key)) return key;
      objects.at(-1).add(key);
    }
    key = token.startsWith('"') ? JSON.parse(token) : null;
  }
  return null;
}
