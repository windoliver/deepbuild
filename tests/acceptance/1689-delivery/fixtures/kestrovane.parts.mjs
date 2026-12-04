import { shipped } from '../../../../packages/adapters/dist/unchecked.js';

const copied = shipped().get('codex');

export default { caps: { ...copied.caps }, unsupported: copied.unsupported, doctor: () => [] };
