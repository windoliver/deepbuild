import test from 'node:test';
import {
  NAMES_REL, NAME_KINDS, PACK_DIR, PACK_REL, TEST_MS, admittedProblems, brief, installed, isObj, listedIn, namesGivenBy, namesList, packCopy, plantable,
  printPack, refusedProblems, scene, settle, showBinary, slug, tag, withoutTheName,
} from './helpers.mjs';

const TAG = tag(2);
const UNLISTED = 'proof sheet';

const renamed = (from, name) => (looks) => {
  looks[`print.${slug(name)}`] = { ...looks[from], id: `print.${slug(name)}` };
  delete looks[from];
};
const PLANTS = [
  { kind: 'living_artists', what: 'a look named after a living artist', at: (name) => `looks/print.${slug(name)}`, change: (name) => renamed('print.litho', name) },
  { kind: 'studios', what: 'a preset named after a studio', at: (name) => `looks/print.engraving/lines/${slug(name)}`, change: (name) => (looks) => { looks['print.engraving'].lines[slug(name)] = structuredClone(Object.values(looks['print.engraving'].lines)[0]); } },
  { kind: 'trademarks', what: 'a fixture subject named after a trademark', at: () => 'looks/print.albumen/preview/subject', change: (name) => (looks) => { looks['print.albumen'].preview.subject = `${name} on a dyke at dawn`; } },
  { kind: 'trademarked_characters', what: 'a look named after a trademarked character', at: (name) => `looks/print.${slug(name)}`, change: (name) => renamed('print.instant', name) },
];

test(`${TAG} no print@1 look, preset or fixture subject is named after a living artist, a studio, a trademark or a trademarked character on the list the pack's check holds, and the pack's check admits the pack`, { timeout: TEST_MS }, async () => {
  const pack = printPack();
  const names = namesList();
  settle(TAG, [...pack.problems, ...names.problems]);
  const shared = scene();
  const problems = [];
  for (const { at, written } of namesGivenBy(pack.looks, shared)) {
    for (const name of listedIn(written, names.all)) {
      const kind = NAME_KINDS.find((k) => names.kinds[k].includes(name));
      problems.push(`${withoutTheName(at, name)} is named after a name on the list: entry ${names.kinds[kind].indexOf(name)} of ${kind} in ${NAMES_REL}`);
    }
  }
  for (const [id, look] of Object.entries(pack.looks)) {
    if (look.preview?.subject !== shared.subject) problems.push(`looks/${id}/preview/subject is ${brief(look.preview?.subject, 120)}, not the shared test scene's subject, ${JSON.stringify(shared.subject)}`);
  }
  settle(TAG, problems);
  settle(TAG, admittedProblems(await installed(showBinary(), PACK_DIR, PACK_REL)));
});

test(`${TAG} the pack's check refuses a look, a preset and a fixture subject named after a name on its list, one of each kind of name, at the name's place, and admits the look under a name the list doesn't hold`, { timeout: TEST_MS }, async () => {
  const pack = printPack();
  const names = namesList();
  settle(TAG, [...pack.problems, ...names.problems]);
  const lacking = [];
  if (!isObj(pack.looks['print.engraving'].lines) || !Object.keys(pack.looks['print.engraving'].lines).length) lacking.push('print.engraving carries no line, so no preset of its can be named');
  if (!isObj(pack.looks['print.albumen'].preview)) lacking.push('print.albumen carries no preview, so its fixture subject can\'t be named');
  if (listedIn(UNLISTED, names.all).length) lacking.push(`BLOCKED: ${NAMES_REL} lists ${JSON.stringify(UNLISTED)}, the name this test takes as one the list doesn't hold`);
  settle(TAG, lacking);
  const bin = showBinary();
  const problems = [];
  for (const plant of PLANTS) {
    const name = plantable(names.kinds, plant.kind);
    const copy = packCopy((manifest) => plant.change(name)(manifest.looks));
    try {
      const got = await installed(bin, copy.dir, plant.what);
      problems.push(...refusedProblems(got, plant.at(name), name).map((p) => withoutTheName(p, name)));
    } finally { copy.remove(); }
  }
  const control = packCopy((manifest) => renamed('print.litho', UNLISTED)(manifest.looks));
  try {
    const got = await installed(bin, control.dir, `print.litho named print.${slug(UNLISTED)}, a name the list doesn't hold`);
    problems.push(...admittedProblems(got).map((p) => `${p}; so a refusal of a renamed look is not the list's`));
  } finally { control.remove(); }
  settle(TAG, problems);
});
