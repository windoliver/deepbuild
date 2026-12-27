use super::decode16;
use crate::png::{paeth, SIGNATURE};

fn chunk(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    let mut out = (body.len() as u32).to_be_bytes().to_vec();
    out.extend_from_slice(kind);
    out.extend_from_slice(body);
    out.extend_from_slice(&[0; 4]);
    out
}

fn filtered(rows: &[Vec<u8>]) -> Vec<u8> {
    let mut out = Vec::new();
    for (r, line) in rows.iter().enumerate() {
        let kind = (r % 5) as u8;
        out.push(kind);
        for (i, &x) in line.iter().enumerate() {
            let a = if i >= 2 { line[i - 2] } else { 0 };
            let b = if r > 0 { rows[r - 1][i] } else { 0 };
            let c = if r > 0 && i >= 2 {
                rows[r - 1][i - 2]
            } else {
                0
            };
            let guess = match kind {
                0 => 0,
                1 => a,
                2 => b,
                3 => ((u16::from(a) + u16::from(b)) / 2) as u8,
                _ => paeth(a, b, c),
            };
            out.push(x.wrapping_sub(guess));
        }
    }
    out
}

fn png(cols: u32, rows: u32, depth: u8, samples: &[u16]) -> Vec<u8> {
    let lines: Vec<Vec<u8>> = samples
        .chunks(cols as usize)
        .map(|row| row.iter().flat_map(|s| s.to_be_bytes()).collect())
        .collect();
    let mut head = cols.to_be_bytes().to_vec();
    head.extend_from_slice(&rows.to_be_bytes());
    head.extend_from_slice(&[depth, 0, 0, 0, 0]);
    let data = zune_inflate::DeflateEncoder::new(&filtered(&lines)).encode_zlib();
    let mut out = SIGNATURE.to_vec();
    out.extend(chunk(b"IHDR", &head));
    out.extend(chunk(b"tEXt", b"Comment\0a chunk the reader skips"));
    let half = data.len() / 2;
    out.extend(chunk(b"IDAT", &data[..half]));
    out.extend(chunk(b"IDAT", &data[half..]));
    out.extend(chunk(b"IEND", &[]));
    out
}

#[test]
fn a_sixteen_bit_greyscale_png_reads_back_every_sample_through_all_five_row_filters() {
    let (cols, rows) = (7u32, 10u32);
    let samples: Vec<u16> = (0..cols * rows)
        .map(|k| (k.wrapping_mul(40_503) ^ (k << 9)) as u16)
        .collect();
    let map = decode16(&png(cols, rows, 16, &samples)).expect("the heightmap reads");
    assert_eq!((map.cols, map.rows), (7, 10));
    assert_eq!(map.samples, samples);
}

#[test]
fn a_png_that_is_not_sixteen_bit_greyscale_or_is_cut_short_reads_as_nothing() {
    let samples = vec![1u16; 12];
    assert_eq!(decode16(&png(4, 3, 8, &samples)), None);
    let whole = png(4, 3, 16, &samples);
    assert!(decode16(&whole).is_some());
    assert_eq!(decode16(&whole[..whole.len() - 20]), None);
    assert_eq!(decode16(&whole[1..]), None);
}

#[test]
fn a_16_bit_png_that_pillow_wrote_decodes_to_the_samples_pillow_was_given() {
    let (cols, rows) = (33usize, 17usize);
    let given: Vec<u16> = (0..rows)
        .flat_map(|y| {
            (0..cols).map(move |x| ((x * 1999 + y * y * 731 + (x * y) % 97 * 311) % 65536) as u16)
        })
        .collect();
    let read = decode16(include_bytes!("../../fixtures/pillow-16-bit-33x17.png"))
        .expect("Pillow's 16-bit grey PNG decodes");
    assert_eq!((read.cols, read.rows), (cols, rows));
    assert_eq!(read.samples, given);
}
