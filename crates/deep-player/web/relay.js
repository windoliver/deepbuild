const HELLO_WITHIN_MS = 2000;
const HEAD_BYTES = 5;
const DATAGRAMS_WAITING = 256;
const CONTROL = 0;
const FRAME = 1;
const utf8 = { of: (text) => new TextEncoder().encode(text), text: (bytes) => new TextDecoder().decode(bytes) };

async function* streamed(readable) {
  const reader = readable.getReader();
  let held = new Uint8Array(0);
  for (;;) {
    while (held.length >= HEAD_BYTES) {
      const end = HEAD_BYTES + new DataView(held.buffer, held.byteOffset).getUint32(1, true);
      if (held.length < end) break;
      yield { kind: held[0], bytes: held.slice(HEAD_BYTES, end) };
      held = held.subarray(end);
    }
    const { value, done } = await reader.read();
    if (done) return;
    const more = new Uint8Array(held.length + value.length);
    more.set(held);
    more.set(value, held.length);
    held = more;
  }
}

class RelayLine extends EventTarget {
  readyState = WebSocket.CONNECTING;
  transport = null;
  #carrier = null;

  constructor(url, protocols) {
    super();
    this.#open(url, protocols);
  }

  async #open(url, protocols) {
    const ask = protocols.includes('relay.3') ? 'relay@3' : protocols.includes('relay.2') ? 'relay@2' : 'relay@1';
    if (await this.#overDatagrams(url.replace(/^wss:/, 'https:'), ask)) return;
    if (this.readyState === WebSocket.CONNECTING) this.#overWebSocket(url, protocols);
    else this.#ended();
  }

  async #overDatagrams(url, ask) {
    if (!globalThis.WebTransport) return false;
    let session;
    try {
      session = new WebTransport(url);
    } catch {
      return false;
    }
    this.#carrier = session;
    const late = setTimeout(() => session.close(), HELLO_WITHIN_MS);
    const closed = session.closed.catch(() => {});
    try {
      await session.ready;
      const stream = await session.createBidirectionalStream();
      const writer = stream.writable.getWriter();
      const { datagrams } = session;
      datagrams.incomingHighWaterMark = DATAGRAMS_WAITING;
      const sender = (datagrams.writable ?? datagrams.createWritable()).getWriter();
      const write = (kind, bytes) => {
        const message = new Uint8Array(HEAD_BYTES + bytes.length);
        message[0] = kind;
        new DataView(message.buffer).setUint32(1, bytes.length, true);
        message.set(bytes, HEAD_BYTES);
        writer.write(message).catch(() => {});
      };
      write(CONTROL, utf8.of(JSON.stringify({ ask })));
      const messages = streamed(stream.readable);
      const hello = await messages.next();
      if (hello.done || this.readyState !== WebSocket.CONNECTING) throw new Error('no hello');
      this.#carrier = {
        send: (message) => {
          if (typeof message === 'string') write(CONTROL, utf8.of(message));
          else if (message.length > datagrams.maxDatagramSize) write(FRAME, message);
          else sender.write(message).catch(() => {});
        },
        close: () => session.close(),
      };
      this.#opened('datagram');
      this.#heard(hello.value);
      this.#listen(messages, datagrams.readable.getReader(), closed);
      return true;
    } catch {
      session.close();
      return false;
    } finally {
      clearTimeout(late);
    }
  }

  async #listen(messages, reader, closed) {
    const frames = async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        this.#heard({ kind: FRAME, bytes: value });
      }
    };
    const controls = async () => {
      for await (const message of messages) this.#heard(message);
    };
    frames().catch(() => {});
    await Promise.race([closed, controls().catch(() => {})]);
    this.close();
    this.#ended();
  }

  #overWebSocket(url, protocols) {
    const ws = new WebSocket(url, protocols);
    ws.binaryType = 'arraybuffer';
    this.#carrier = ws;
    ws.addEventListener('open', () => this.#opened('websocket'));
    ws.addEventListener('message', (e) => this.dispatchEvent(new MessageEvent('message', { data: e.data })));
    ws.addEventListener('close', () => this.#ended());
  }

  #opened(transport) {
    this.transport = transport;
    this.readyState = WebSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  #heard({ kind, bytes }) {
    if (this.readyState !== WebSocket.OPEN) return;
    this.dispatchEvent(new MessageEvent('message', { data: kind === CONTROL ? utf8.text(bytes) : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }));
  }

  #ended() {
    if (this.readyState === WebSocket.CLOSED) return;
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new Event('close'));
  }

  send(message) {
    this.#carrier.send(message);
  }

  close() {
    if (this.readyState >= WebSocket.CLOSING) return;
    this.readyState = WebSocket.CLOSING;
    this.#carrier?.close();
  }
}

