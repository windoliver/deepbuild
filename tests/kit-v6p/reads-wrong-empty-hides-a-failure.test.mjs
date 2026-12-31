process.env.WRONG_KIT = 'empty-hides-a-failure';
await import('./reads.test.mjs');
