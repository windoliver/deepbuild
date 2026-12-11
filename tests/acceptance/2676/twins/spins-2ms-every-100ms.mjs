if (process.argv.slice(2).join(' ') === 'hub run') {
  setInterval(() => { const until = performance.now() + 2; while (performance.now() < until); }, 100);
}
