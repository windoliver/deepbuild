export function answersOf(drive) {
  let buffer = '';
  const waiting = [];
  drive.stdout.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      waiting.shift()?.(JSON.parse(line));
    }
  });
  return () => new Promise((resolve) => waiting.push(resolve));
}
