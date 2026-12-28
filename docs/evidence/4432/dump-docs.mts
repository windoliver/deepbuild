import { writeFileSync } from 'node:fs';
const h = await import(process.argv[2]);
for (const k of ['cardsDoc', 'crowdDoc', 'fadeDoc', 'graph40Doc', 'gridDoc', 'routeDoc']) {
  const d = h[k](false);
  const kinds = {};
  for (const i of Object.values(d.items ?? {})) kinds[i.kind] = (kinds[i.kind] ?? 0) + 1;
  writeFileSync(`${process.argv[3]}/${k}.json`, JSON.stringify(d));
  console.log(k, h[k].length, JSON.stringify(kinds), JSON.stringify(d.size ?? d.canvas?.size ?? ''));
}
