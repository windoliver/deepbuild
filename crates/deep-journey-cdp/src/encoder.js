(() => {
  const send = (o) => globalThis.__deepChunk(JSON.stringify(o));
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  let encoder, canvas, pen, queue = Promise.resolve(), n = 0;
  const encode = async (jpeg, timestamp) => {
    if (jpeg) {
      const bytes = Uint8Array.from(atob(jpeg), (c) => c.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes]));
      const w = Math.min(picture.width, canvas.width), h = Math.min(picture.height, canvas.height);
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, w, h, 0, 0, w, h);
      picture.close();
    }
    const frame = new VideoFrame(canvas, { timestamp });
    encoder.encode(frame, { keyFrame: n++ % 150 === 0 });
    frame.close();
  };
  globalThis.__deepEncoder = {
    start(width, height) {
      canvas = new OffscreenCanvas(width, height);
      pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, width, height);
      encoder = new VideoEncoder({
        output: (chunk) => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); send({ at: chunk.timestamp, key: chunk.type === 'key', data: b64(bytes) }); },
        error: (e) => send({ error: String(e) }),
      });
      encoder.configure({ codec: 'vp09.00.10.08', width, height, bitrate: 1_000_000, framerate: 15, latencyMode: 'realtime' });
    },
    frame(jpeg, timestamp) { queue = queue.then(() => encode(jpeg, timestamp)).catch((e) => send({ error: String(e) })); },
    async stop() { await queue; await encoder.flush(); encoder.close(); return n; },
  };
})();
