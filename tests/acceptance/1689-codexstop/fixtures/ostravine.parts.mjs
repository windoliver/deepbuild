import { shipped } from '../../../../packages/adapters/dist/unchecked.js';

const { facts, mapHook, ...parts } = shipped().get('codex');

export default parts;
