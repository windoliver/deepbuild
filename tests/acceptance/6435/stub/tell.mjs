import { connect } from 'node:net';

const line = connect(Number(process.env.STUB_TELLS_PORT), '127.0.0.1');
line.on('error', () => {});

export const tell = (message) => { line.write(`${JSON.stringify(message)}\n`); };
