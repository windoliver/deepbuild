#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Header {
    pub profile: u8,
    pub bits: u8,
    pub color_space: u8,
    pub full_range: bool,
    pub subsampling: (u8, u8),
}

struct Bits<'a>(&'a [u8], usize);

impl Bits<'_> {
    fn bit(&mut self) -> Option<u8> {
        let b = *self.0.get(self.1 / 8)?;
        let v = (b >> (7 - self.1 % 8)) & 1;
        self.1 += 1;
        Some(v)
    }
    fn bits(&mut self, n: usize) -> Option<u32> {
        (0..n).try_fold(0u32, |v, _| Some(v << 1 | u32::from(self.bit()?)))
    }
}

pub fn key_header(frame: &[u8]) -> Option<Header> {
    let mut b = Bits(frame, 0);
    if b.bits(2)? != 2 {
        return None;
    }
    let low = b.bit()?;
    let profile = b.bit()? << 1 | low;
    if profile == 3 && b.bit()? != 0 {
        return None;
    }
    if b.bit()? == 1 || b.bit()? != 0 {
        return None;
    }
    b.bits(2)?;
    if b.bits(24)? != 0x49_8342 {
        return None;
    }
    let bits = match profile >= 2 {
        true if b.bit()? == 1 => 12,
        true => 10,
        false => 8,
    };
    let color_space = b.bits(3)? as u8;
    let odd = profile & 1 == 1;
    let (full_range, subsampling) = if color_space != 7 {
        let range = b.bit()? == 1;
        let ss = match odd {
            true => (b.bit()?, b.bit()?),
            false => (1, 1),
        };
        (range, ss)
    } else {
        (true, if odd { (0, 0) } else { (1, 1) })
    };
    Some(Header {
        profile,
        bits,
        color_space,
        full_range,
        subsampling,
    })
}

impl Header {
    pub fn code_points(&self) -> (u16, u16, u16) {
        match self.color_space {
            1 => (2, 2, 5),
            2 => (1, 1, 1),
            3 => (2, 2, 6),
            4 => (2, 2, 7),
            5 => (2, 2, 9),
            7 => (2, 2, 0),
            _ => (2, 2, 2),
        }
    }

    pub fn vpcc(&self, pixels: u64) -> Vec<u8> {
        const LEVELS: [(u64, u8); 9] = [
            (36_864, 10),
            (73_728, 11),
            (122_880, 20),
            (245_760, 21),
            (552_960, 30),
            (983_040, 31),
            (2_228_224, 40),
            (8_912_896, 50),
            (35_651_584, 60),
        ];
        let level = LEVELS.iter().find(|l| pixels <= l.0).map_or(62, |l| l.1);
        let chroma = match self.subsampling {
            (1, 1) => 1,
            (1, 0) => 2,
            _ => 3,
        };
        let (p, t, m) = self.code_points();
        vec![
            1,
            0,
            0,
            0,
            self.profile,
            level,
            self.bits << 4 | chroma << 1 | u8::from(self.full_range),
            p as u8,
            t as u8,
            m as u8,
            0,
            0,
        ]
    }
}
