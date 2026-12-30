process.env.WRONG_KIT = 'script-throws-blocked';
await import('./builds.test.mjs');
