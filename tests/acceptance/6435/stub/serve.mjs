import { createServer } from 'node:net';
import { leaveProcessOnOutputAndReply } from './leave.mjs';
import { tell } from './tell.mjs';

const TOOLS = JSON.stringify({ weights: [], capabilities: ['blender-import@5.3.0'] });

tell({ pid: process.pid });
const server = createServer((socket) => {
  socket.once('data', (request) => {
    tell({ asked: String(request).split(' ')[1] });
    socket.write(`HTTP/1.1 200 OK\r\ncontent-type: application/json\r\nconnection: close\r\n\r\n${TOOLS}`, () => {
      leaveProcessOnOutputAndReply(socket);
      process.exit(0);
    });
  });
});
server.listen(0, '127.0.0.1', () => process.stdout.write(`listening http://127.0.0.1:${server.address().port}\n`));
