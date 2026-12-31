process.env.WRONG_KIT = 'short-by-a-second';
await import('./longer.test.mjs');
