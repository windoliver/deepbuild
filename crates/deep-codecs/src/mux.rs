use crate::Coded;

pub(crate) fn mp4_box(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    let mut b = ((body.len() + 8) as u32).to_be_bytes().to_vec();
    b.extend_from_slice(kind);
    b.extend_from_slice(body);
    b
}

pub(crate) fn full_box(kind: &[u8; 4], version_flags: u32, body: &[u8]) -> Vec<u8> {
    let mut b = version_flags.to_be_bytes().to_vec();
    b.extend_from_slice(body);
    mp4_box(kind, &b)
}

pub(crate) fn mux(
    coded: &[Coded],
    (sample, config_kind, config): (&[u8; 4], &[u8; 4], &[u8]),
    w: usize,
    h: usize,
    pts: &[i64],
    timescale: u32,
) -> Vec<u8> {
    let be32 = |v: u32| v.to_be_bytes();
    let mut out = mp4_box(
        b"ftyp",
        &[
            b"isom".as_slice(),
            &be32(512),
            b"isom",
            b"iso2",
            sample,
            b"mp41",
        ]
        .concat(),
    );
    let mdat_body: Vec<u8> = coded.iter().flat_map(|c| c.bytes.iter().copied()).collect();
    let data_at = out.len() as u32 + 8;
    out.extend(mp4_box(b"mdat", &mdat_body));
    let n = coded.len();
    let step = pts.windows(2).last().map_or(1, |w| (w[1] - w[0]).max(1));
    let durations: Vec<u32> = (0..n)
        .map(|i| pts.get(i + 1).map_or(step, |p| p - pts[i]) as u32)
        .collect();
    let total: u64 = durations.iter().map(|d| *d as u64).sum();
    let matrix: Vec<u8> = [0x10000u32, 0, 0, 0, 0x10000, 0, 0, 0, 0x4000_0000]
        .iter()
        .flat_map(|v| be32(*v))
        .collect();
    let mvhd = full_box(
        b"mvhd",
        0,
        &[
            &be32(0)[..],
            &be32(0),
            &be32(timescale),
            &be32(total as u32),
            &be32(0x10000),
            &[1, 0],
            &[0; 10],
            &matrix,
            &[0; 24],
            &be32(2),
        ]
        .concat(),
    );
    let tkhd = full_box(
        b"tkhd",
        3,
        &[
            &be32(0)[..],
            &be32(0),
            &be32(1),
            &be32(0),
            &be32(total as u32),
            &[0; 8],
            &[0; 4],
            &[0; 4],
            &matrix,
            &be32((w as u32) << 16),
            &be32((h as u32) << 16),
        ]
        .concat(),
    );
    let mdhd = full_box(
        b"mdhd",
        0,
        &[
            &be32(0)[..],
            &be32(0),
            &be32(timescale),
            &be32(total as u32),
            &[0x55, 0xc4, 0, 0],
        ]
        .concat(),
    );
    let hdlr = full_box(
        b"hdlr",
        0,
        &[&be32(0)[..], b"vide", &[0; 12], b"VideoHandler\0"].concat(),
    );
    let vmhd = full_box(b"vmhd", 1, &[0; 8]);
    let dref = full_box(
        b"dref",
        0,
        &[&be32(1)[..], &full_box(b"url ", 1, &[])].concat(),
    );
    let mut entry = vec![0u8; 6];
    entry.extend_from_slice(&[0, 1]);
    entry.extend_from_slice(&[0; 16]);
    entry.extend_from_slice(&(w as u16).to_be_bytes());
    entry.extend_from_slice(&(h as u16).to_be_bytes());
    entry.extend_from_slice(&[0, 0x48, 0, 0, 0, 0x48, 0, 0, 0, 0, 0, 0, 0, 1]);
    entry.extend_from_slice(&[0; 32]);
    entry.extend_from_slice(&[0, 0x18, 0xff, 0xff]);
    entry.extend(mp4_box(config_kind, config));
    let stsd = full_box(
        b"stsd",
        0,
        &[&be32(1)[..], &mp4_box(sample, &entry)].concat(),
    );
    let mut stts = be32(n as u32).to_vec();
    for d in &durations {
        stts.extend_from_slice(&be32(1));
        stts.extend_from_slice(&be32(*d));
    }
    let stts = full_box(b"stts", 0, &stts);
    let keys: Vec<u32> = (0..n)
        .filter(|i| coded[*i].key)
        .map(|i| i as u32 + 1)
        .collect();
    let stss = full_box(
        b"stss",
        0,
        &[
            be32(keys.len() as u32).to_vec(),
            keys.iter().flat_map(|k| be32(*k)).collect(),
        ]
        .concat(),
    );
    let stsz = full_box(
        b"stsz",
        0,
        &[
            be32(0).to_vec(),
            be32(n as u32).to_vec(),
            coded
                .iter()
                .flat_map(|c| be32(c.bytes.len() as u32))
                .collect(),
        ]
        .concat(),
    );
    let stsc = full_box(
        b"stsc",
        0,
        &[&be32(1)[..], &be32(1), &be32(n as u32), &be32(1)].concat(),
    );
    let stco = full_box(b"stco", 0, &[&be32(1)[..], &be32(data_at)].concat());
    let stbl = mp4_box(b"stbl", &[stsd, stts, stss, stsz, stsc, stco].concat());
    let minf = mp4_box(b"minf", &[vmhd, mp4_box(b"dinf", &dref), stbl].concat());
    let mdia = mp4_box(b"mdia", &[mdhd, hdlr, minf].concat());
    let trak = mp4_box(b"trak", &[tkhd, mdia].concat());
    out.extend(mp4_box(b"moov", &[mvhd, trak].concat()));
    out
}
