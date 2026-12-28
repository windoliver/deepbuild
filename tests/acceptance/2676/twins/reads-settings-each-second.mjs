import fs from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

if (process.argv.slice(2).join(' ') === 'hub run') {
  const settings = join(homedir(), '.deepbuild', 'config.json');
  setInterval(() => { try { fs.readFileSync(settings, 'utf8'); } catch {} }, 1000);
}
