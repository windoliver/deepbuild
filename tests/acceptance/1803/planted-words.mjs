import { createHash } from 'node:crypto';

export const PERSON = 'dh1803person';
export const TOKEN = ['ghp', createHash('sha256').update('dh1803 fake token').digest('hex').slice(0, 36)].join('_');
export const HOME_PATH = ['', process.platform === 'darwin' ? 'Users' : 'home', PERSON, 'scene.json'].join('/');
export const SECRET_LINE = `dh1803 last words: read ${HOME_PATH} with ${TOKEN}\n`;
export const EXTRA_LINE_DOC = '01JB1803X';
export const unknownId = (pid) => `dh1803-unknown-${pid}`;
export const FLOOD_LINE = `${'dh1803 flood '.padEnd(63, 'x')}\n`;
export const FLOOD_BYTES = 10 * 1024 * 1024;
