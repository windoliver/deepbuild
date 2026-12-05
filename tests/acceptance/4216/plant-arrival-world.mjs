import { realpathSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PLANT_LAID } from './helpers.mjs';

const CANVAS = realpathSync(fileURLToPath(new URL('../../../packages/hub/dist/canvas.js', import.meta.url)));
const DECLARED = /export class Canvas\b/;

const PLANTED = `
const atArrival = (world) => {
  if (typeof world === 'function') { const read = world(); return () => read; }
  if (world && typeof world === 'object' && Array.isArray(world.docs) && Array.isArray(world.sessions)) {
    return { ...world, docs: [...world.docs], sessions: [...world.sessions], file: { ...world.file } };
  }
  return world;
};
class PlantedCanvas extends Canvas {
  call(world, ...rest) {
    return super.call(atArrival(world), ...rest);
  }
}
export { PlantedCanvas as Canvas };
`;

const pathOf = (url) => {
  try { return realpathSync(fileURLToPath(url)); } catch { return ''; }
};

registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.startsWith('file:') || pathOf(url) !== CANVAS) return loaded;
    const text = String(loaded.source);
    if (!DECLARED.test(text)) throw Error(`BLOCKED: the planted Canvas can't be laid: ${CANVAS} declares no exported class Canvas`);
    process.stderr.write(`${PLANT_LAID}\n`);
    return { ...loaded, source: `${text.replace(DECLARED, 'class Canvas')}\n${PLANTED}` };
  },
});
