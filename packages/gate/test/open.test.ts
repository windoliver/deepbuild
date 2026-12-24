import { expect, it } from 'vitest';
import { toldToRun } from '../src/index.js';

it('the last message hands the person commands only where a shell block holds them', () => {
  expect(toldToRun('```ts\nconst total = 1;\n```\nAll tests pass now.\nNext, the docs.'), 'prose after a code block').toEqual([]);
  expect(toldToRun('```\nTests  12 passed (12)\n```\nDone.'), 'pasted output').toEqual([]);
  expect(toldToRun('To see it:\n```sh\n$ npm run dev\n# then, in another terminal\nnpm run seed\n```\nThen look at the cart page.')).toEqual(['npm run dev', 'npm run seed']);
});
