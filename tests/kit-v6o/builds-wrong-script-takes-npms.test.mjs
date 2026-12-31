process.env.WRONG_KIT = 'script-takes-npms';
await import('./builds.test.mjs');
