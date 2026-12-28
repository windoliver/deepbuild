// The per-mode endpoint bit layouts below are ported from texture2ddecoder 0.1.2 (src/bcn/bc6.rs),
// Copyright (c) the texture2ddecoder contributors, Licensed under the MIT License or the Apache
// License 2.0 at your option; unquantizing follows the BC6H format's published definition.

const R0: u8 = 0;
const R1: u8 = 1;
const R2: u8 = 2;
const R3: u8 = 3;
const G0: u8 = 4;
const G1: u8 = 5;
const G2: u8 = 6;
const G3: u8 = 7;
const B0: u8 = 8;
const B1: u8 = 9;
const B2: u8 = 10;
const B3: u8 = 11;

struct Mode {
    transformed: bool,
    regions: usize,
    bits: u32,
    deltas: [u32; 3],
    layout: &'static [(u8, u8, u8)],
}

const fn mode(
    transformed: bool,
    regions: usize,
    bits: u32,
    deltas: [u32; 3],
    layout: &'static [(u8, u8, u8)],
) -> Option<Mode> {
    Some(Mode {
        transformed,
        regions,
        bits,
        deltas,
        layout,
    })
}

fn mode_of(m: u8) -> Option<Mode> {
    match m {
        0 => mode(
            true,
            2,
            10,
            [5, 5, 5],
            &[
                (G2, 1, 4),
                (B2, 1, 4),
                (B3, 1, 4),
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 5, 0),
                (G3, 1, 4),
                (G2, 4, 0),
                (G1, 5, 0),
                (B3, 1, 0),
                (G3, 4, 0),
                (B1, 5, 0),
                (B3, 1, 1),
                (B2, 4, 0),
                (R2, 5, 0),
                (B3, 1, 2),
                (R3, 5, 0),
                (B3, 1, 3),
            ],
        ),
        1 => mode(
            true,
            2,
            7,
            [6, 6, 6],
            &[
                (G2, 1, 5),
                (G3, 1, 4),
                (G3, 1, 5),
                (R0, 7, 0),
                (B3, 1, 0),
                (B3, 1, 1),
                (B2, 1, 4),
                (G0, 7, 0),
                (B2, 1, 5),
                (B3, 1, 2),
                (G2, 1, 4),
                (B0, 7, 0),
                (B3, 1, 3),
                (B3, 1, 5),
                (B3, 1, 4),
                (R1, 6, 0),
                (G2, 4, 0),
                (G1, 6, 0),
                (G3, 4, 0),
                (B1, 6, 0),
                (B2, 4, 0),
                (R2, 6, 0),
                (R3, 6, 0),
            ],
        ),
        2 => mode(
            true,
            2,
            11,
            [5, 4, 4],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 5, 0),
                (R0, 1, 10),
                (G2, 4, 0),
                (G1, 4, 0),
                (G0, 1, 10),
                (B3, 1, 0),
                (G3, 4, 0),
                (B1, 4, 0),
                (B0, 1, 10),
                (B3, 1, 1),
                (B2, 4, 0),
                (R2, 5, 0),
                (B3, 1, 2),
                (R3, 5, 0),
                (B3, 1, 3),
            ],
        ),
        3 => mode(
            false,
            1,
            10,
            [10, 10, 10],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 10, 0),
                (G1, 10, 0),
                (B1, 10, 0),
            ],
        ),
        6 => mode(
            true,
            2,
            11,
            [4, 5, 4],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 4, 0),
                (R0, 1, 10),
                (G3, 1, 4),
                (G2, 4, 0),
                (G1, 5, 0),
                (G0, 1, 10),
                (G3, 4, 0),
                (B1, 4, 0),
                (B0, 1, 10),
                (B3, 1, 1),
                (B2, 4, 0),
                (R2, 4, 0),
                (B3, 1, 0),
                (B3, 1, 2),
                (R3, 4, 0),
                (G2, 1, 4),
                (B3, 1, 3),
            ],
        ),
        7 => mode(
            true,
            1,
            11,
            [9, 9, 9],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 9, 0),
                (R0, 1, 10),
                (G1, 9, 0),
                (G0, 1, 10),
                (B1, 9, 0),
                (B0, 1, 10),
            ],
        ),
        10 => mode(
            true,
            2,
            11,
            [4, 4, 5],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 4, 0),
                (R0, 1, 10),
                (B2, 1, 4),
                (G2, 4, 0),
                (G1, 4, 0),
                (G0, 1, 10),
                (B3, 1, 0),
                (G3, 4, 0),
                (B1, 5, 0),
                (B0, 1, 10),
                (B2, 4, 0),
                (R2, 4, 0),
                (B3, 1, 1),
                (B3, 1, 2),
                (R3, 4, 0),
                (B3, 1, 4),
                (B3, 1, 3),
            ],
        ),
        11 => mode(
            true,
            1,
            12,
            [8, 8, 8],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 8, 0),
                (R0, 1, 11),
                (R0, 1, 10),
                (G1, 8, 0),
                (G0, 1, 11),
                (G0, 1, 10),
                (B1, 8, 0),
                (B0, 1, 11),
                (B0, 1, 10),
            ],
        ),
        14 => mode(
            true,
            2,
            9,
            [5, 5, 5],
            &[
                (R0, 9, 0),
                (B2, 1, 4),
                (G0, 9, 0),
                (G2, 1, 4),
                (B0, 9, 0),
                (B3, 1, 4),
                (R1, 5, 0),
                (G3, 1, 4),
                (G2, 4, 0),
                (G1, 5, 0),
                (B3, 1, 0),
                (G3, 4, 0),
                (B1, 5, 0),
                (B3, 1, 1),
                (B2, 4, 0),
                (R2, 5, 0),
                (B3, 1, 2),
                (R3, 5, 0),
                (B3, 1, 3),
            ],
        ),
        15 => mode(
            true,
            1,
            16,
            [4, 4, 4],
            &[
                (R0, 10, 0),
                (G0, 10, 0),
                (B0, 10, 0),
                (R1, 4, 0),
                (R0, 1, 15),
                (R0, 1, 14),
                (R0, 1, 13),
                (R0, 1, 12),
                (R0, 1, 11),
                (R0, 1, 10),
                (G1, 4, 0),
                (G0, 1, 15),
                (G0, 1, 14),
                (G0, 1, 13),
                (G0, 1, 12),
                (G0, 1, 11),
                (G0, 1, 10),
                (B1, 4, 0),
                (B0, 1, 15),
                (B0, 1, 14),
                (B0, 1, 13),
                (B0, 1, 12),
                (B0, 1, 11),
                (B0, 1, 10),
            ],
        ),
        18 => mode(
            true,
            2,
            8,
            [6, 5, 5],
            &[
                (R0, 8, 0),
                (G3, 1, 4),
                (B2, 1, 4),
                (G0, 8, 0),
                (B3, 1, 2),
                (G2, 1, 4),
                (B0, 8, 0),
                (B3, 1, 3),
                (B3, 1, 4),
                (R1, 6, 0),
                (G2, 4, 0),
                (G1, 5, 0),
                (B3, 1, 0),
                (G3, 4, 0),
                (B1, 5, 0),
                (B3, 1, 1),
                (B2, 4, 0),
                (R2, 6, 0),
                (R3, 6, 0),
            ],
        ),
        22 => mode(
            true,
            2,
            8,
            [5, 6, 5],
            &[
                (R0, 8, 0),
                (B3, 1, 0),
                (B2, 1, 4),
                (G0, 8, 0),
                (G2, 1, 5),
                (G2, 1, 4),
                (B0, 8, 0),
                (G3, 1, 5),
                (B3, 1, 4),
                (R1, 5, 0),
                (G3, 1, 4),
                (G2, 4, 0),
                (G1, 6, 0),
                (G3, 4, 0),
                (B1, 5, 0),
                (B3, 1, 1),
                (B2, 4, 0),
                (R2, 5, 0),
                (B3, 1, 2),
                (R3, 5, 0),
                (B3, 1, 3),
            ],
        ),
        26 => mode(
            true,
            2,
            8,
            [5, 5, 6],
            &[
                (R0, 8, 0),
                (B3, 1, 1),
                (B2, 1, 4),
                (G0, 8, 0),
                (B2, 1, 5),
                (G2, 1, 4),
                (B0, 8, 0),
                (B3, 1, 5),
                (B3, 1, 4),
                (R1, 5, 0),
                (G3, 1, 4),
                (G2, 4, 0),
                (G1, 5, 0),
                (B3, 1, 0),
                (G3, 4, 0),
                (B1, 6, 0),
                (B2, 4, 0),
                (R2, 5, 0),
                (B3, 1, 2),
                (R3, 5, 0),
                (B3, 1, 3),
            ],
        ),
        30 => mode(
            false,
            2,
            6,
            [6, 6, 6],
            &[
                (R0, 6, 0),
                (G3, 1, 4),
                (B3, 1, 0),
                (B3, 1, 1),
                (B2, 1, 4),
                (G0, 6, 0),
                (G2, 1, 5),
                (B2, 1, 5),
                (B3, 1, 2),
                (G2, 1, 4),
                (B0, 6, 0),
                (G3, 1, 5),
                (B3, 1, 3),
                (B3, 1, 5),
                (B3, 1, 4),
                (R1, 6, 0),
                (G2, 4, 0),
                (G1, 6, 0),
                (G3, 4, 0),
                (B1, 6, 0),
                (B2, 4, 0),
                (R2, 6, 0),
                (R3, 6, 0),
            ],
        ),
        _ => None,
    }
}

const PARTITIONS: [u16; 32] = [
    0xcccc, 0x8888, 0xeeee, 0xecc8, 0xc880, 0xfeec, 0xfec8, 0xec80, 0xc800, 0xffec, 0xfe80, 0xe800,
    0xffe8, 0xff00, 0xfff0, 0xf000, 0xf710, 0x008e, 0x7100, 0x08ce, 0x008c, 0x7310, 0x3100, 0x8cce,
    0x088c, 0x3110, 0x6666, 0x366c, 0x17e8, 0x0ff0, 0x718e, 0x399c,
];

const ANCHORS: [usize; 32] = [
    15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 2, 8, 2, 2, 8, 8, 15, 2, 8,
    2, 2, 8, 8, 2, 2,
];

const WEIGHTS_3: [i32; 8] = [0, 9, 18, 27, 37, 46, 55, 64];
const WEIGHTS_4: [i32; 16] = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];

struct Bits {
    word: u128,
    at: u32,
}

impl Bits {
    fn read(&mut self, n: u32) -> i32 {
        let v = (self.word >> self.at) & ((1u128 << n) - 1);
        self.at += n;
        v as i32
    }
}

fn sign_extend(v: i32, bits: u32) -> i32 {
    let m = 1i32 << (bits - 1);
    ((v & ((1 << bits) - 1)) ^ m) - m
}

fn unquantize(v: i32, bits: u32, signed: bool) -> i32 {
    if !signed {
        return match v {
            _ if bits >= 15 => v,
            0 => 0,
            _ if v == (1 << bits) - 1 => 0xFFFF,
            _ => ((v << 15) + 0x4000) >> (bits - 1),
        };
    }
    if bits >= 16 {
        return v;
    }
    let m = v.abs();
    let u = match m {
        0 => 0,
        _ if m >= (1 << (bits - 1)) - 1 => 0x7FFF,
        _ => ((m << 15) + 0x4000) >> (bits - 1),
    };
    if v < 0 {
        -u
    } else {
        u
    }
}

fn finish(v: i32, signed: bool) -> u16 {
    match (signed, v < 0) {
        (false, _) => ((v * 31) >> 6) as u16,
        (true, false) => ((v * 31) >> 5) as u16,
        (true, true) => 0x8000 | (((-v) * 31) >> 5) as u16,
    }
}

pub fn block(data: &[u8; 16], signed: bool) -> [[u16; 3]; 16] {
    let mut bits = Bits {
        word: u128::from_le_bytes(*data),
        at: 0,
    };
    let mut m = bits.read(2) as u8;
    if m & 2 != 0 {
        m |= (bits.read(3) as u8) << 2;
    }
    let Some(mode) = mode_of(m) else {
        return [[0; 3]; 16];
    };
    let mut e = [0i32; 12];
    for &(field, n, shift) in mode.layout {
        e[usize::from(field)] |= bits.read(u32::from(n)) << shift;
    }
    let ends = mode.regions * 2;
    for c in 0..3 {
        let ch = &mut e[c * 4..c * 4 + 4];
        if signed {
            ch[0] = sign_extend(ch[0], mode.bits);
        }
        let first = ch[0];
        for v in ch.iter_mut().take(ends).skip(1) {
            if signed || mode.transformed {
                *v = sign_extend(*v, mode.deltas[c]);
            }
            if mode.transformed {
                *v = (*v + first) & ((1 << mode.bits) - 1);
                if signed {
                    *v = sign_extend(*v, mode.bits);
                }
            }
        }
    }
    let partition = if mode.regions == 2 {
        bits.read(5) as usize
    } else {
        0
    };
    let mut q = [[0i32; 4]; 3];
    for c in 0..3 {
        for i in 0..ends {
            q[c][i] = unquantize(e[c * 4 + i], mode.bits, signed);
        }
    }
    let mut out = [[0u16; 3]; 16];
    for (idx, px) in out.iter_mut().enumerate() {
        let subset = if mode.regions == 2 {
            usize::from((PARTITIONS[partition] >> idx) & 1)
        } else {
            0
        };
        let anchor = idx == 0 || (subset == 1 && idx == ANCHORS[partition]);
        let (index_bits, weights): (u32, &[i32]) = if mode.regions == 2 {
            (3, &WEIGHTS_3)
        } else {
            (4, &WEIGHTS_4)
        };
        let w = weights[bits.read(index_bits - u32::from(anchor)) as usize];
        for c in 0..3 {
            let a = q[c][subset * 2];
            let b = q[c][subset * 2 + 1];
            px[c] = finish((a * (64 - w) + b * w + 32) >> 6, signed);
        }
    }
    out
}
