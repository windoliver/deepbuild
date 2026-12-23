import { buildModule, place } from './wasm-build.mjs';

place(buildModule('deep-bake'), 'packages/jobs/bake/tool/bake.wasm');
