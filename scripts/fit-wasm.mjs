import { buildModule, place } from './wasm-build.mjs';

place(buildModule('deep-physics-rapier'), 'packages/jobs/fit/tool/physics.wasm');
