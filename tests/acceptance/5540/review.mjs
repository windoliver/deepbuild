import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { snapshot } from '../1687/ac3-redraft/graph.mjs';
import { changedSnapshot, review, reviewedGraph } from '../1687/ac3-redraft/reviewed-loaders.mjs';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const BASE = 'd880e61fa92b0a8c2928d262bbe7ce3c56a5578e';
export const SUITE = 'tests/acceptance/1687/ac3-redraft';
export const PLANT = 'packages/hub/src/plant.ts';
export const SERVER = 'packages/hub/src/server.ts';

export const atBase = (path) => execFileSync('git', ['show', `${BASE}:${path}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
export const tree = () => snapshot(ROOT);
export const problemsOf = (value) => reviewedGraph(value).reviewProblems;
export const withFile = (value, file, text) => changedSnapshot(value, file, text);
export const withoutFile = (value, file) => {
  const paths = new Set(value.paths), texts = new Map(value.texts);
  paths.delete(file); texts.delete(file);
  return { paths, texts };
};
export const addedProblems = (clean, mutant) => {
  const before = new Set(problemsOf(clean));
  return problemsOf(mutant).filter((problem) => !before.has(problem));
};
export { review };
