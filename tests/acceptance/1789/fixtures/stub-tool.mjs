import { readFileSync, writeSync } from 'node:fs';

const [stateFile, command] = process.argv.slice(2);
const state = JSON.parse(readFileSync(stateFile, 'utf8'));
if (command === 'features') writeSync(1, `${JSON.stringify({ features: state.features })}\n`);
else if (command === 'registries') writeSync(1, `${JSON.stringify({ registries: state.registries })}\n`);
else process.exit(2);
