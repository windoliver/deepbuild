import { buildModule, place, remapMachinePaths } from './wasm-build.mjs';

remapMachinePaths();
place(buildModule('deep-game-check', 'release'), 'packages/jobs/game/check/game.wasm');
