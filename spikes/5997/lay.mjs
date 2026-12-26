import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const builds = resolve(process.argv[2] ?? join(root, 'target/spike-5997'));
const dist = join(root, 'crates/deep-player/web/dist');
const swap = (file, from, to) => {
  const path = join(root, file), text = readFileSync(path, 'utf8');
  if (text.includes(to)) return;
  if (text.split(from).length !== 2) throw Error(`${file} doesn't hold ${from} once`);
  writeFileSync(path, text.replace(from, to));
};

const record = JSON.parse(readFileSync(join(dist, 'sets.json'), 'utf8'));
for (const set of ['game3d', 'full']) {
  const out = join(dist, set);
  mkdirSync(out, { recursive: true });
  const files = {};
  for (const name of ['player.js', 'player_bg.wasm']) {
    cpSync(join(builds, set, 'stripped', name), join(out, name));
    files[name] = createHash('sha256').update(readFileSync(join(out, name))).digest('hex');
  }
  const glue = await import(pathToFileURL(join(out, 'player.js')).href);
  await glue.default({ module_or_path: readFileSync(join(out, 'player_bg.wasm')) });
  const fonts = join(root, 'crates/deep-text/fonts');
  for (const f of readdirSync(fonts).filter((n) => /\.(ttf|otf)$/.test(n))) glue.provide_font(f, readFileSync(join(fonts, f)));
  const about = JSON.parse(glue.about());
  writeFileSync(join(out, 'player.json'), `${JSON.stringify({ wasm_bindgen: 'spike', set, files, ...about }, null, 2)}\n`);
  const at = (name) => ({ path: `crates/deep-player/web/dist/${set}/${name}`, sha256: files[name], commit: '0'.repeat(40) });
  record.sets[set] = { modules: about.modules, module_set_digest: about.set_digest, wasm: at('player_bg.wasm'), glue: at('player.js'), compressed: 0 };
  console.log(`${set}: player_bg.wasm sha256 ${files['player_bg.wasm']}, ${about.modules.length} modules`);
}
writeFileSync(join(dist, 'sets.json'), `${JSON.stringify(record, null, 2)}\n`);
swap('crates/deep-show/build.rs', '["figure", "game2d", "full"]', '["figure", "game2d", "game3d", "full"]');
swap('crates/deep-show/src/export/web.rs', 'static SETS: [Set; 3] = [set!("figure"), set!("game2d"), set!("full")];', 'static SETS: [Set; 4] = [set!("figure"), set!("game2d"), set!("game3d"), set!("full")];');
