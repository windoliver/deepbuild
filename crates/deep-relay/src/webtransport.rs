pub const APPLICATION: &[u8] = b"h3";
pub const HEAD_BYTES: usize = 16 * 1024;

const CONTROL_STREAM: u64 = 0x00;
const HEADERS: u64 = 0x01;
const SETTINGS: u64 = 0x04;
const SESSION_STREAM: u64 = 0x41;
const SESSIONS_ON: [(u64, u64); 5] = [
    (0x08, 1),
    (0x33, 1),
    (0xff_d277, 1),
    (0x2b60_3742, 1),
    (0xc671_706a, 1),
];
const METHOD_CONNECT: u64 = 15;
const STATUS_200: u8 = 0xc0 | 25;
const PROTOCOL: [&[u8]; 2] = [b":protocol", b"\xb9\x5d\x87\x49\xc8\x7a\x3f"];
const SESSION: [&[u8]; 4] = [
    b"webtransport",
    b"\xf0\x58\xd3\x60\xea\x45\x67\xb1\x3f",
    b"webtransport-h3",
    b"\xf0\x58\xd3\x60\xea\x45\x67\xb1\x2b\x4e\xcf",
];

pub fn varint(bytes: &[u8]) -> Option<(u64, &[u8])> {
    let (first, rest) = bytes.split_first()?;
    let more = (1usize << (first >> 6)) - 1;
    let (tail, rest) = rest.split_at_checked(more)?;
    let start = u64::from(first & 0x3f);
    Some((tail.iter().fold(start, |n, b| n << 8 | u64::from(*b)), rest))
}

pub fn put(n: u64, out: &mut Vec<u8>) {
    let whole = n.to_be_bytes();
    let (tag, bytes) = match n {
        0..0x40 => (0x00, &whole[7..]),
        0x40..0x4000 => (0x40, &whole[6..]),
        0x4000..0x4000_0000 => (0x80, &whole[4..]),
        _ => (0xc0, &whole[..]),
    };
    let at = out.len();
    out.extend_from_slice(bytes);
    out[at] |= tag;
}

fn framed(kind: u64, body: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    put(kind, &mut out);
    put(body.len() as u64, &mut out);
    out.extend_from_slice(body);
    out
}

pub fn control_stream() -> Vec<u8> {
    let mut settings = Vec::new();
    for (id, value) in SESSIONS_ON {
        put(id, &mut settings);
        put(value, &mut settings);
    }
    let mut out = Vec::new();
    put(CONTROL_STREAM, &mut out);
    out.extend(framed(SETTINGS, &settings));
    out
}

pub fn accepted() -> Vec<u8> {
    framed(HEADERS, &[0, 0, STATUS_200])
}

pub fn datagram_prefix(session: u64) -> Vec<u8> {
    let mut out = Vec::new();
    put(session / 4, &mut out);
    out
}

pub fn asks_a_session(mut bytes: &[u8]) -> Option<bool> {
    loop {
        let (kind, rest) = varint(bytes)?;
        let (size, rest) = varint(rest)?;
        let (body, rest) = rest.split_at_checked(size as usize)?;
        if kind == HEADERS {
            return Some(names_a_session(body).unwrap_or(false));
        }
        bytes = rest;
    }
}

pub fn in_session(bytes: &[u8], session: u64) -> Option<&[u8]> {
    let (kind, rest) = varint(bytes)?;
    let (of, rest) = varint(rest)?;
    (kind == SESSION_STREAM && of == session).then_some(rest)
}

fn prefixed(bytes: &[u8], bits: u32) -> Option<(u64, &[u8])> {
    let (first, mut rest) = bytes.split_first()?;
    let most = (1u64 << bits) - 1;
    let mut n = u64::from(*first) & most;
    if n < most {
        return Some((n, rest));
    }
    for shift in (0..56).step_by(7) {
        let (next, after) = rest.split_first()?;
        rest = after;
        n += u64::from(next & 0x7f) << shift;
        if next & 0x80 == 0 {
            return Some((n, rest));
        }
    }
    None
}

fn string(bytes: &[u8], bits: u32) -> Option<(&[u8], &[u8])> {
    let (size, rest) = prefixed(bytes, bits)?;
    rest.split_at_checked(size as usize)
}

fn names_a_session(section: &[u8]) -> Option<bool> {
    let (_, rest) = prefixed(section, 8)?;
    let (_, mut rest) = prefixed(rest, 7)?;
    let (mut connects, mut session) = (false, false);
    while let Some(first) = rest.first() {
        rest = match first >> 5 {
            0b110 | 0b111 => {
                let (index, rest) = prefixed(rest, 6)?;
                connects |= index == METHOD_CONNECT;
                rest
            }
            0b010 | 0b011 => string(prefixed(rest, 4)?.1, 7)?.1,
            0b001 => {
                let (name, rest) = string(rest, 3)?;
                let (value, rest) = string(rest, 7)?;
                session |= PROTOCOL.contains(&name) && SESSION.contains(&value);
                rest
            }
            _ => return None,
        };
    }
    Some(connects && session)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn literal(name: &[u8], value: &[u8], coded: bool) -> Vec<u8> {
        let mut out = vec![0x20 | if coded { 0x08 } else { 0 } | name.len().min(7) as u8];
        if name.len() >= 7 {
            out.push((name.len() - 7) as u8);
        }
        out.extend_from_slice(name);
        out.push(if coded { 0x80 } else { 0 } | value.len() as u8);
        out.extend_from_slice(value);
        out
    }

    fn request(method: u8, protocol: &[u8]) -> Vec<u8> {
        let path = [0xc1];
        let authority = [&[0x50, 9][..], b"127.0.0.1"].concat();
        let section = [&[0, 0, 0xc0 | method][..], &path, &authority, protocol].concat();
        [framed(0x21, b"grease"), framed(HEADERS, &section)].concat()
    }

    #[test]
    fn a_number_reads_back_as_written() {
        for n in [
            0,
            63,
            64,
            16_383,
            16_384,
            (1 << 30) - 1,
            1 << 30,
            (1 << 62) - 1,
        ] {
            let mut bytes = Vec::new();
            put(n, &mut bytes);
            assert_eq!(varint(&bytes), Some((n, &[][..])));
            assert_eq!(varint(&bytes[..bytes.len() - 1]), None);
        }
    }

    #[test]
    fn a_connect_for_webtransport_alone_opens_a_session() {
        let coded = literal(PROTOCOL[1], SESSION[1], true);
        let plain = literal(PROTOCOL[0], SESSION[0], false);
        let newer = literal(PROTOCOL[1], SESSION[3], true);
        for protocol in [&coded, &plain, &newer] {
            assert_eq!(asks_a_session(&request(15, protocol)), Some(true));
            assert_eq!(asks_a_session(&request(17, protocol)), Some(false));
        }
        let other = literal(PROTOCOL[0], b"websocket", false);
        assert_eq!(asks_a_session(&request(15, &other)), Some(false));
        let whole = request(15, &coded);
        for cut in 0..whole.len() {
            assert_eq!(asks_a_session(&whole[..cut]), None, "cut at {cut}");
        }
    }

    #[test]
    fn a_sessions_stream_names_its_session() {
        let stream = [0x40, 0x41, 0x00, 7, 8];
        assert_eq!(in_session(&stream, 0), Some(&[7, 8][..]));
        assert_eq!(in_session(&stream, 4), None);
        assert_eq!(in_session(&stream[..2], 0), None);
    }
}
