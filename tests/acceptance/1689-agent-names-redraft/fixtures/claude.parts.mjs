import { shipped } from '../../../../packages/adapters/dist/unchecked.js';

const { caps, unsupported } = shipped().get('claude');

export default { caps: { ...caps }, unsupported: structuredClone(unsupported), doctor: () => [] };
