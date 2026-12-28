import { buildModule, place } from './wasm-build.mjs';

place(buildModule('deep-game-check', 'release'), 'packages/jobs/game/check/game.wasm');
