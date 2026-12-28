const ENTITY = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export const unescape = (text) => text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (_m, e) => {
  if (e[0] !== '#') return ENTITY[e];
  return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
});

function attributes(text) {
  const out = {};
  for (const m of text.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1]] = unescape(m[3] ?? m[4]);
  return out;
}

export function parseXml(text) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const tag = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let at = 0;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    const top = stack[stack.length - 1];
    top.text += unescape(text.slice(at, m.index));
    at = tag.lastIndex;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) {
      if (top.name !== m[2]) throw Error(`the closing tag </${m[2]}> doesn't close <${top.name}>`);
      stack.pop();
    } else if (m[3] !== undefined) {
      const node = { name: m[3], attrs: attributes(m[4]), children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    }
  }
  if (stack.length !== 1) throw Error(`<${stack[stack.length - 1].name}> is never closed`);
  return root;
}

export const child = (node, name) => node.children.find((c) => c.name === name);
export const children = (node, name) => node.children.filter((c) => c.name === name);
