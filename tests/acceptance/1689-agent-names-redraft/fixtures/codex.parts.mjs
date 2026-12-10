import { shipped } from '../../../../packages/adapters/dist/unchecked.js';

const { caps, unsupported } = shipped().get('codex');

export default { caps: { ...caps }, unsupported: structuredClone(unsupported), doctor: () => [] };
