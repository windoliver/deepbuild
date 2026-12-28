import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const chrome = process.env['DEEP_5761_CHROME'] ?? process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (existsSync(chrome)) {
  process.env['DEEP_5761_CHROME'] = chrome;
  process.env['CHROME_BIN'] = fileURLToPath(new URL('./chrome-webtransport.sh', import.meta.url));
}
