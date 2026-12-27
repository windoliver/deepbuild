import { readFileSync } from 'node:fs';
import { connect } from 'node:net';

const beside = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const line = connect(Number(beside('port')), '127.0.0.1');
line.on('error', () => {});

export const tell = (message) => { line.write(`${JSON.stringify(message)}\n`); };
export const imported = (settings) => ({ ...JSON.parse(beside('imported.json')), applied: settings });

tell({ pid: process.pid });
