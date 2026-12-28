#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash)]
pub enum Orientation {
    NoTransforms,
    Rotate90,
    Rotate180,
    Rotate270,
    FlipHorizontal,
    FlipVertical,
    Rotate90FlipH,
    Rotate270FlipH,
}

impl Orientation {
    pub fn shown(self, [w, h]: [u32; 2]) -> [u32; 2] {
        match self {
            Self::Rotate90 | Self::Rotate270 | Self::Rotate90FlipH | Self::Rotate270FlipH => [h, w],
            _ => [w, h],
        }
    }

    pub fn from_exif(exif_orientation: u8) -> Option<Self> {
        match exif_orientation {
            1 => Some(Self::NoTransforms),
            2 => Some(Self::FlipHorizontal),
            3 => Some(Self::Rotate180),
            4 => Some(Self::FlipVertical),
            5 => Some(Self::Rotate90FlipH),
            6 => Some(Self::Rotate90),
            7 => Some(Self::Rotate270FlipH),
            8 => Some(Self::Rotate270),
            _ => None,
        }
    }

    pub fn from_exif_chunk(chunk: &[u8]) -> Option<Self> {
        let big = match chunk.get(..4)? {
            [0x49, 0x49, 42, 0] => false,
            [0x4d, 0x4d, 0, 42] => true,
            _ => return None,
        };
        let u16_at = |at: usize| -> Option<u16> {
            let b: [u8; 2] = chunk.get(at..at.checked_add(2)?)?.try_into().ok()?;
            Some(if big {
                u16::from_be_bytes(b)
            } else {
                u16::from_le_bytes(b)
            })
        };
        let u32_at = |at: usize| -> Option<u32> {
            let b: [u8; 4] = chunk.get(at..at.checked_add(4)?)?.try_into().ok()?;
            Some(if big {
                u32::from_be_bytes(b)
            } else {
                u32::from_le_bytes(b)
            })
        };
        let mut at = usize::try_from(u32_at(4)?).ok()?;
        let entries = u16_at(at)?;
        at += 2;
        for _ in 0..entries {
            let tag = u16_at(at)?;
            let format = u16_at(at + 2)?;
            let count = u32_at(at + 4)?;
            let value = u16_at(at + 8)?;
            u16_at(at + 10)?;
            at += 12;
            if tag == 0x112 && format == 3 && count == 1 {
                return Self::from_exif(value.min(255) as u8);
            }
        }
        None
    }
}
