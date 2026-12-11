#!/usr/bin/env node
// Generates skills/deepbuild-canvas/SKILL.md (#508), the one skill an outside agent learns our documents from
// (technical design: For an outside agent), from the kinds' schemas: the canvas core's own listing as
// `deep-show kinds --dump` writes it (kinds.dump@1), the document keys the core reads, the craft line
// scripts/skill.mjs gives both skills (#3519) and the gallery's figure (crates/deep-show/gallery/figure.json). Never edit the
// skill by hand. --check exits 1 when the skill on disk isn't what this writes, naming the first differing line, or
// when it names a name@major the listing doesn't hold, or when its Kinds index leaves out a kind or lists one the dump lacks.
//   node scripts/canvas-skill.mjs [--check]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CRAFT_LINE } from './skill.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'skills/deepbuild-canvas/SKILL.md';
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

/** The canvas core's listing: this checkout's deep-show, built with the full set as the hub runs it, dumped now. */
function dumpKinds() {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
  try {
    execFileSync('cargo', ['build', '--locked', '--quiet', '--bin', 'deep-show', '--no-default-features', '--features', 'full'], { cwd: ROOT, env, stdio: 'pipe', maxBuffer: 256 << 20 });
  } catch (e) {
    throw Error(`deep-show doesn't build, so the kinds can't be listed: ${String(e.stderr ?? e.message).slice(-4000)}`);
  }
  const show = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target'), 'debug', 'deep-show');
  const dir = mkdtempSync(join(tmpdir(), 'deep-kinds-'));
  try {
    execFileSync(show, ['kinds', '--dump', dir], { stdio: ['ignore', 'ignore', 'inherit'] });
    const [file, ...more] = readdirSync(dir).filter((f) => f.endsWith('.json'));
    if (!file || more.length) throw Error(`deep-show kinds --dump wrote ${more.length + Number(Boolean(file))} dumps, not one`);
    const dump = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    // The dump leaves out each structured field's form and each kind's module; deep_kinds' field lines and list carry them,
    // so an agent reads a plume's or an arc's own fields as the core's reader declares them.
    const shaped = dump.registries.flatMap((r) => r.entries).filter((e) => e.fields.some((f) => f.type === 'json'));
    const calls = shaped.map((e) => ({ call: 'deep_kinds', op: 'field', path: e.name }));
    const run = (calls) => JSON.parse(execFileSync(show, ['run'], { input: `${JSON.stringify({ evidence: dir, calls })}\n`, maxBuffer: 256 << 20 }).toString('utf8'));
    const answer = run(calls);
    if (!answer.ok) throw Error(`deep-show run refused the field listing: ${JSON.stringify(answer).slice(0, 400)}`);
    shaped.forEach((e, i) => {
      const lines = answer.replies[i]?.lines ?? [];
      for (const f of e.fields) {
        const forms = lines.find((l) => l.name === f.name)?.forms;
        if (f.type === 'json' && Array.isArray(forms) && forms.length) f.forms = forms;
      }
    });
    const kinds = dump.registries.find((r) => r.name === 'kind@1')?.entries ?? [];
    for (let cursor = null, page = 0; page < 100; page++) {
      const list = run([{ call: 'deep_kinds', op: 'list', registry: 'kind@1', cursor }]).replies?.[0];
      for (const e of list?.registries?.find((r) => r.name === 'kind@1')?.entries ?? []) {
        const kind = kinds.find((k) => k.name === e.name);
        if (kind && typeof e.module === 'string') kind.module = e.module;
      }
      if (!(cursor = list?.next ?? null)) break;
    }
    return dump;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A `const NAME: &[&str] = &[…];` list from a canvas core source file, comments left out. */
function rustList(file, name) {
  const block = new RegExp(`const ${name}: &\\[&str\\] = &\\[([\\s\\S]*?)\\];`).exec(read(file));
  if (!block) throw Error(`${file} has no ${name}`);
  return [...block[1].replace(/\/\/.*$/gm, '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** What each envelope key an agent writes first is for; every other key the core reads is listed by name. */
const ENVELOPE = {
  format: 'always 1.',
  profile: '"figure" for a figure you can play with; the profiles are listed below.',
  title: 'a short name.',
  description: 'one sentence on what it shows; it is the accessible description.',
  size: '[width, height] in px, such as [1280, 720].',
  camera: 'the ID of the camera@1 item the view looks through.',
  requires: '{"modules": {"scene3d": "^1", "motion": "^1", "input": "^1"}} for a 3D figure with controls.',
  transport: '{"span": "6s", "frame_rate": [60, 1]}: its length, at least a few seconds, and its frame rate.',
  items: 'every item by its ID; each item repeats its ID and has a kind, a name and an order (below).',
  assemblies: 'parts that move together: {"parent": null | assembly ID, "at": {"pos": [x, y, z]}, "motion": {"kind": "slide", "axis": [x, y, z], "range": [min, max]}, "value": 0, "apart": [x, y, z], "order": n}. A part joins an assembly by naming it as its parent.',
  controls: 'what a viewer sets. A slider: {"kind": "slider", "class": "document", "label": "Throttle", "role": "slider", "range": [0, 1], "default": 0, "increment": 0.01}. Stages: {"kind": "stages", "class": "document", "label": "View", "role": "group", "default": "<stage>", "stages": {"<stage>": {"label": "…", "shot": "<shot ID>"}}}.',
  drivers: 'a value computed from others every frame: {"target": "<path>", "expr": "numeric expression", "vars": {"s": "controls/<control ID>/value"}}. A target is "items/<ID>/params/<field>[/<field>…]", "assemblies/<ID>/value" or "data/<name>". Expressions are numeric and loop-free.',
  channels: 'keyed values over time at a target path.',
  shots: 'camera framings a stage names: {"camera": "<camera ID>", "move": "hold", "target": [x, y, z], "orbit": {"azimuth": deg, "elevation": deg, "distance": m}}.',
  card: 'the figure card: {"fig": "Fig. 1", "title": "…", "hint": "…", "readout": "…"}; a readout is a template whose {path} slots read values, such as "Throttle {controls/throttle/value}".',
  variants: 'named sets of patches a choice control picks between.',
  packs: 'the packs it names, such as the pack of a piece recipe.',
  audit: '{"support": {"floating": ["<item ID>"]}}: the items the geometry audit takes as held in place, such as a floor.',
};
/** Every `name@major` a text names. */
const namedKinds = (text) => [...new Set(text.match(/\b[a-z][a-z0-9_.]*[a-z0-9_]@\d+\b/g) ?? [])];

/** The kinds the index lists, with their module (the registry's owner when the dump leaves it out): every kind but a test fixture's. */
const indexed = (dump) => {
  const r = dump.registries.find((x) => x.name === 'kind@1');
  return (r?.entries ?? []).filter((e) => !e.name.startsWith('test.')).map((e) => ({ ...e, module: e.module ?? r.owner ?? 'core' }));
};
const fixtures = (dump) => (dump.registries.find((x) => x.name === 'kind@1')?.entries ?? []).map((e) => e.name).filter((n) => n.startsWith('test.'));
const effectKinds = (dump) => indexed(dump).find((e) => e.name === 'effect@1')?.fields.find((f) => f.name === 'kind')?.forms ?? [];
const indexEntries = (text) => [...(text.split(/^## Kinds\b/m)[1] ?? '').matchAll(/^- ([^\s:]+): /gm)].map((m) => m[1]);

/** The skill, from a kinds.dump@1 value. */
export function canvasSkill(dump) {
  if (dump?.format !== 'kinds.dump@1') throw Error('the kinds listing is not a kinds.dump@1 dump');
  const { version } = JSON.parse(read('packages/hub/package.json'));
  const keys = rustList('crates/deep-canvas/src/document/mod.rs', 'ENVELOPE_KEYS');
  for (const key of Object.keys(ENVELOPE)) if (!keys.includes(key)) throw Error(`the skill explains the envelope key ${key}, which the canvas core no longer reads`);
  const itemKeys = rustList('crates/deep-canvas/src/document/mod.rs', 'ITEM_KEYS').filter((k) => k !== 'layer');
  const profiles = rustList('crates/deep-canvas/src/document/check.rs', 'PROFILES');
  const roles = rustList('crates/deep-canvas/src/document/check.rs', 'ROLES');
  const figure = read('crates/deep-show/gallery/figure.json').trim();
  return [
    '---',
    'name: deepbuild-canvas',
    `description: Teaches writing DeepBuild canvas documents (figures, films, boards and pieces) as JSON, and where to read the craft rules their checks hold them to. Use it to draw in DeepBuild. Generated from DeepBuild ${version}'s kinds' schemas, module set ${dump.module_set}; never edit by hand.`,
    `version: ${version}`,
    '---',
    '',
    '# Drawing in DeepBuild',
    '',
    'You draw in DeepBuild by writing a document: JSON data that names kinds and their fields, never code that runs per frame. Every frame is a function of the time and the controls, so seeking equals playing. A figure explains and never proves: only check results are evidence, never a picture. Write only the kinds and fields this skill lists. When none does what you need, say what is missing instead of approximating it.',
    '',
    '## The working order',
    '',
    '1. Start from a piece recipe or a gallery example. The figure below is one; `deep kinds --dump <folder>` writes this core\'s whole listing.',
    '2. Write the document to a file and check it: `deep show --doc <doc ID> --document <file> --check --snap --json`, or the deep_show tool. It answers with the document\'s issues and snapshots by hash. Fix every error first.',
    '3. Fix by patch: change one item at a time, check again, and judge by the numbers and the issues, never by eye.',
    '4. Export: `deep export --document <file> --still <frame | marker> --out <file.png>`.',
    '5. Open the file you exported.',
    '',
    'With no tool that checks, copy the example below and change only what the task needs, keeping every key it writes.',
    '',
    '## The document',
    '',
    'A document is one JSON object. The keys to write first:',
    '',
    ...Object.entries(ENVELOPE).map(([k, what]) => `- ${k}: ${what}`),
    '',
    `Every key the core reads: ${keys.filter((k) => k !== 'layers').join(', ')}. Leave out layers and each item's layer: the hub stamps them from your connection.`,
    '',
    `An item is {"id": "<its key in items>", "kind": "name@major", "name": "a readable name", "order": "a0", "params": {…}, "at": {"pos": [x, y, z]}}. id, kind, name and order are required; order is a sort key, "a0", "a1" and so on, unique in the document. parent names an item or an assembly. Its keys: ${itemKeys.join(', ')}. Its role is one of ${roles.join(', ')}.`,
    '',
    `Profiles: ${profiles.join(', ')}. In 3D, units are metres with +Y up and at.pos is the item's centre; in 2D, px with y down. Times are strings such as "1.5s". A paint is {"fill": {"role": "accent"}}, a look role and never a raw color: accent, ink, muted, raised.`,
    '',
    '## Stills, formulas, simulations and web pages',
    '',
    '- A still comes in as SVG through a vector@1 item: the file goes in by its sha256 hash (src), and every SVG color maps to a look role in colors. The import runs no script and loads nothing from the network. A <text> element is refused (convert it to outlines), and filters and embedded rasters come back as issues naming the element.',
    '- A formula comes from the typeset job (deep_job): LaTeX or Typst in, an SVG with one id per term out, which a vector@1 item imports. Never set a formula as text.',
    '- An offline simulation comes in as an agent bake: per-frame rows or meshes you computed yourself, played by time. Its values count as your word, never as a reading. Reach for a bake before logic.',
    '- A web page opens in your browser, never in the canvas.',
    '',
    '## Explainer effects',
    '',
    `An effect@1 item draws an explainer effect at its anchor: {"kind": "effect@1", "params": {"kind": "<effect kind>", "anchor": "<item ID>", "axis": [x, y, z], "<effect kind>": {…its own params}}}. Each kind's params sit under its own name. The kinds: ${effectKinds(dump).join(', ')}; \`deep_kinds\` gives their params (path effect@1). A driver can set one of them from a control, such as "items/plume/params/plume/reach". An effect never feeds a check.`,
    '',
    '## Craft checks',
    '',
    CRAFT_LINE,
    '',
    '## Example: a figure that passes the checks',
    '',
    '```json',
    figure,
    '```',
    '',
    `## Kinds (module set ${dump.module_set})`,
    '',
    'Each kind as name@major and its line, grouped by the module that draws it. `deep_kinds` gives a kind\'s fields, each with its type, unit, range and default: op field, path <name@major>.',
    '',
    `deep_kinds also lists the kinds test fixtures register, which no document writes: ${fixtures(dump).join(', ')}.`,
    '',
    ...[...Map.groupBy(indexed(dump), (e) => e.module)].flatMap(([module, entries]) => [`### ${module}`, '', ...entries.map((e) => `- ${e.name}: ${e.description}`), '']),
  ].join('\n');
}

/** What drifted: the skill on disk against what this writes, and each name@major it names that the listing lacks. */
export function drift(dump, onDisk) {
  const out = [];
  const text = canvasSkill(dump);
  if (onDisk === null) out.push(`${OUT} is missing; run node scripts/canvas-skill.mjs`);
  else if (onDisk !== text) {
    const [a, b] = [onDisk.split('\n'), text.split('\n')];
    let at = 0;
    while (a[at] === b[at]) at++;
    out.push(`${OUT} differs from what scripts/canvas-skill.mjs writes at line ${at + 1}: it has ${JSON.stringify(a[at] ?? '(the end)')}, the generator writes ${JSON.stringify(b[at] ?? '(the end)')}`);
  }
  const index = indexEntries(onDisk ?? '');
  for (const e of indexed(dump)) if (!index.includes(e.name)) out.push(`${OUT}'s Kinds index leaves out ${e.name}, which the kinds listing holds`);
  for (const name of index) if (!indexed(dump).some((e) => e.name === name)) out.push(`${OUT}'s Kinds index lists ${name}, which the kinds listing doesn't hold as a kind`);
  const listed = new Set(dump.registries.flatMap((r) => [r.name, ...r.entries.map((e) => e.name)]));
  for (const name of namedKinds(onDisk ?? '')) if (!listed.has(name)) out.push(`${OUT} names ${name}, which the kinds listing doesn't hold`);
  return out;
}

if (import.meta.main) {
  const dump = dumpKinds();
  if (process.argv.includes('--check')) {
    const found = drift(dump, existsSync(join(ROOT, OUT)) ? read(OUT) : null);
    for (const line of found) process.stderr.write(`${line}\n`);
    process.exit(found.length ? 1 : 0);
  }
  mkdirSync(dirname(join(ROOT, OUT)), { recursive: true });
  writeFileSync(join(ROOT, OUT), canvasSkill(dump));
}
