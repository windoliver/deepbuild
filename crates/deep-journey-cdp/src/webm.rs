fn size(n: u64) -> Vec<u8> {
    let mut len = 1;
    while len < 8 && n >= (1u64 << (7 * len)) - 1 {
        len += 1;
    }
    (n | (1u64 << (7 * len))).to_be_bytes()[8 - len..].to_vec()
}

fn id(id: u32) -> Vec<u8> {
    let b = id.to_be_bytes();
    b[b.iter().position(|&x| x != 0).unwrap_or(3)..].to_vec()
}

fn el(element: u32, body: &[u8]) -> Vec<u8> {
    [id(element), size(body.len() as u64), body.to_vec()].concat()
}

fn uint(element: u32, n: u64) -> Vec<u8> {
    let b = n.to_be_bytes();
    el(element, &b[b.iter().position(|&x| x != 0).unwrap_or(7)..])
}

pub struct Frame {
    pub at_ms: u64,
    pub key: bool,
    pub data: Vec<u8>,
}

pub fn webm(width: u32, height: u32, frames: &[Frame], duration_ms: u64) -> Vec<u8> {
    let header = [
        uint(0x4286, 1),
        uint(0x42F7, 1),
        uint(0x42F2, 4),
        uint(0x42F3, 8),
        el(0x4282, b"webm"),
        uint(0x4287, 4),
        uint(0x4285, 2),
    ]
    .concat();
    let info = [
        uint(0x2AD7B1, 1_000_000),
        el(0x4489, &(duration_ms as f64).to_be_bytes()),
        el(0x4D80, b"deep-journey-cdp"),
        el(0x5741, b"deep-journey-cdp"),
    ]
    .concat();
    let video = [uint(0xB0, u64::from(width)), uint(0xBA, u64::from(height))].concat();
    let track = [
        uint(0xD7, 1),
        uint(0x73C5, 1),
        uint(0x83, 1),
        el(0x86, b"V_VP9"),
        el(0xE0, &video),
    ]
    .concat();
    let mut segment = [el(0x1549A966, &info), el(0x1654AE6B, &el(0xAE, &track))].concat();
    let mut cluster: Option<(u64, Vec<u8>)> = None;
    for f in frames {
        if cluster
            .as_ref()
            .is_some_and(|(at, _)| f.key || f.at_ms - at >= 30_000)
        {
            let (at, body) = cluster.take().unwrap_or_default();
            segment.extend(el(0x1F43B675, &[uint(0xE7, at), body].concat()));
        }
        let (at, body) = cluster.get_or_insert_with(|| (f.at_ms, Vec::new()));
        let mut block = vec![0x81];
        block.extend(((f.at_ms - *at) as i16).to_be_bytes());
        block.push(if f.key { 0x80 } else { 0 });
        block.extend_from_slice(&f.data);
        body.extend(el(0xA3, &block));
    }
    if let Some((at, body)) = cluster {
        segment.extend(el(0x1F43B675, &[uint(0xE7, at), body].concat()));
    }
    [el(0x1A45DFA3, &header), el(0x18538067, &segment)].concat()
}
