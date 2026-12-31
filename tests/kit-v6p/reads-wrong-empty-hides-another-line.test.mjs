process.env.WRONG_KIT = 'empty-hides-another-line';
await import('./reads.test.mjs');
