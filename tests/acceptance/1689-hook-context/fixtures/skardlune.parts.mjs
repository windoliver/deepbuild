import { shipped } from '../../../../packages/adapters/dist/unchecked.js';

const { facts, mapHook, contextReply, ...parts } = shipped().get('claude');

export default parts;
