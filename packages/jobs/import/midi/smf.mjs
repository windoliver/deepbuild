export const refusal = (code, message, extra = {}) => Object.assign(Error(message), { refusal: { code, ...extra } });

function chunks(b) {
  const out = [];
  for (let at = 0; at + 8 <= b.length;) {
    const type = b.toString('latin1', at, at + 4);
    const length = b.readUInt32BE(at + 4);
    if (at + 8 + length > b.length) throw refusal('midi_unreadable', `the file's ${type} chunk at byte ${at} runs past its end`);
    out.push({ type, at, body: b.subarray(at + 8, at + 8 + length) });
    at += 8 + length;
  }
  return out;
}

const DATA_BYTES = { 0x80: 2, 0x90: 2, 0xa0: 2, 0xb0: 2, 0xc0: 1, 0xd0: 1, 0xe0: 2 };

function eventsOf(body, track) {
  const events = [];
  let at = 0;
  let tick = 0;
  let status = 0;
  const cut = () => refusal('midi_unreadable', `track ${track} is cut short at its byte ${at}`);
  const vlq = () => {
    let v = 0;
    for (let n = 0; n < 4; n += 1) {
      if (at >= body.length) throw cut();
      const byte = body[at++];
      v = v * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return v;
    }
    throw refusal('midi_unreadable', `track ${track} has a variable-length number longer than 4 bytes at its byte ${at}`);
  };
  while (at < body.length) {
    tick += vlq();
    if (at >= body.length) throw cut();
    let s = body[at];
    if (s & 0x80) at += 1;
    else if (status) s = status;
    else throw refusal('midi_unreadable', `track ${track}'s byte ${at} is data with no status before it`);
    if (s === 0xff) {
      const type = body[at++];
      const length = vlq();
      if (at + length > body.length) throw cut();
      events.push({ tick, meta: type, data: body.subarray(at, at + length) });
      at += length;
      if (type === 0x2f) break;
    } else if (s === 0xf0 || s === 0xf7) {
      at += vlq();
      status = 0;
    } else if (s >= 0xf0) {
      throw refusal('midi_unreadable', `track ${track} holds the system message ${s.toString(16)} at its byte ${at - 1}, which a file never stores`);
    } else {
      status = s;
      const n = DATA_BYTES[s & 0xf0];
      if (at + n > body.length) throw cut();
      events.push({ tick, kind: s & 0xf0, channel: s & 0x0f, a: body[at], b: n === 2 ? body[at + 1] : 0 });
      at += n;
    }
  }
  return { events, end: tick };
}

export function readSmf(bytes) {
  const b = Buffer.from(bytes);
  const all = chunks(b);
  const head = all[0];
  if (!head || head.type !== 'MThd' || head.body.length < 6) throw refusal('midi_unreadable', 'the file starts with no MThd header, so it is no MIDI file');
  const format = head.body.readUInt16BE(0);
  const division = head.body.readUInt16BE(4);
  if (format > 1) throw refusal('midi_format', `the file is of MIDI format ${format}, and the import reads formats 0 and 1`, { format });
  if (division & 0x8000) throw refusal('midi_timing', 'the file times its events in SMPTE frames, and the import reads ticks a quarter note', { division });
  if (division === 0) throw refusal('midi_unreadable', 'the file gives 0 ticks a quarter note');
  const tracks = all.filter((c) => c.type === 'MTrk').map((c, i) => eventsOf(c.body, i));
  return { format, division, tracks };
}
