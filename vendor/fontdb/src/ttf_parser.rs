// DeepBuild patch (windoliver/deepbuild#4378): the face reading fontdb took from ttf-parser 0.25.1, so no ttf-parser.
// Ported from ttf-parser 0.25.1, Copyright (c) 2018 Yevhenii Reizner, MIT License (see LICENSE).

use alloc::vec::Vec;
use core::convert::TryInto;
use core::marker::PhantomData;

fn u16_at(data: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(data.get(at..at + 2)?.try_into().ok()?))
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(data.get(at..at + 4)?.try_into().ok()?))
}

const COLLECTION: u32 = 0x7474_6366;
const FACES: [u32; 3] = [0x0001_0000, 0x4F54_544F, 0x7472_7565];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Tag(pub u32);

impl Tag {
    pub const fn from_bytes(bytes: &[u8; 4]) -> Self {
        Tag(u32::from_be_bytes(*bytes))
    }
}

pub fn fonts_in_collection(data: &[u8]) -> Option<u32> {
    if u32_at(data, 0)? != COLLECTION {
        return None;
    }
    u32_at(data, 8)
}

#[derive(Debug)]
pub struct Malformed;

pub struct RawFace<'a> {
    data: &'a [u8],
    tables: &'a [u8],
}

impl<'a> RawFace<'a> {
    pub fn parse(data: &'a [u8], index: u32) -> Result<Self, Malformed> {
        let mut at = 0;
        let magic = u32_at(data, 0).ok_or(Malformed)?;
        if magic == COLLECTION {
            let count = u32_at(data, 8).ok_or(Malformed)?;
            if index >= count {
                return Err(Malformed);
            }
            at = u32_at(data, 12 + 4 * index as usize).ok_or(Malformed)? as usize;
            if !FACES.contains(&u32_at(data, at).ok_or(Malformed)?) {
                return Err(Malformed);
            }
        } else if !FACES.contains(&magic) || index != 0 {
            return Err(Malformed);
        }
        let count = usize::from(u16_at(data, at + 4).ok_or(Malformed)?);
        let tables = data.get(at + 12..at + 12 + 16 * count).ok_or(Malformed)?;
        Ok(RawFace { data, tables })
    }

    pub fn table(&self, tag: Tag) -> Option<&'a [u8]> {
        let record = self.tables.chunks_exact(16).find(|r| u32_at(r, 0) == Some(tag.0))?;
        let offset = u32_at(record, 8)? as usize;
        let length = u32_at(record, 12)? as usize;
        self.data.get(offset..offset.checked_add(length)?)
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum PlatformId {
    Unicode,
    Macintosh,
    Iso,
    Windows,
    Custom,
}

#[allow(non_camel_case_types)]
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Language {
    Unknown,
    English_UnitedStates,
}

#[derive(Clone, Copy, Eq, PartialEq, Ord, PartialOrd, Debug, Hash, Default)]
pub enum Width {
    UltraCondensed,
    ExtraCondensed,
    Condensed,
    SemiCondensed,
    #[default]
    Normal,
    SemiExpanded,
    Expanded,
    ExtraExpanded,
    UltraExpanded,
}

impl Width {
    pub fn to_number(self) -> u16 {
        self as u16 + 1
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Style {
    Normal,
    Italic,
    Oblique,
}

pub struct Weight(u16);

impl Weight {
    pub fn to_number(self) -> u16 {
        self.0
    }
}

pub struct LazyArray16<'a, T> {
    data: &'a [u8],
    item: PhantomData<T>,
}

impl<'a> LazyArray16<'a, u16> {
    pub fn new(data: &'a [u8]) -> Self {
        LazyArray16 { data, item: PhantomData }
    }
}

impl<'a> IntoIterator for LazyArray16<'a, u16> {
    type Item = u16;
    type IntoIter = core::iter::Map<core::slice::ChunksExact<'a, u8>, fn(&[u8]) -> u16>;

    fn into_iter(self) -> Self::IntoIter {
        self.data.chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]]))
    }
}

pub mod name_id {
    pub const FAMILY: u16 = 1;
    pub const POST_SCRIPT_NAME: u16 = 6;
    pub const TYPOGRAPHIC_FAMILY: u16 = 16;
}

pub mod name {
    use super::{u16_at, Language, PlatformId, Vec};

    pub struct Name<'a> {
        pub platform_id: PlatformId,
        pub encoding_id: u16,
        pub language_id: u16,
        pub name_id: u16,
        pub name: &'a [u8],
    }

    impl Name<'_> {
        pub fn is_unicode(&self) -> bool {
            match self.platform_id {
                PlatformId::Unicode => true,
                PlatformId::Windows => matches!(self.encoding_id, 0 | 1),
                _ => false,
            }
        }

        pub fn language(&self) -> Language {
            let english = match self.platform_id {
                PlatformId::Windows => self.language_id == 0x0409,
                PlatformId::Macintosh => self.encoding_id == 0 && self.language_id == 0,
                _ => false,
            };
            if english {
                Language::English_UnitedStates
            } else {
                Language::Unknown
            }
        }
    }

    pub type Names<'a> = Vec<Name<'a>>;

    pub struct Table<'a> {
        pub names: Names<'a>,
    }

    impl<'a> Table<'a> {
        pub fn parse(data: &'a [u8]) -> Option<Self> {
            let count = usize::from(u16_at(data, 2)?);
            let storage = data.get(usize::from(u16_at(data, 4)?)..)?;
            let records = data.get(6..6 + 12 * count)?;
            let mut names = Vec::with_capacity(count);
            for r in records.chunks_exact(12) {
                let platform_id = match u16_at(r, 0)? {
                    0 => PlatformId::Unicode,
                    1 => PlatformId::Macintosh,
                    2 => PlatformId::Iso,
                    3 => PlatformId::Windows,
                    4 => PlatformId::Custom,
                    _ => continue,
                };
                let (length, offset) = (usize::from(u16_at(r, 8)?), usize::from(u16_at(r, 10)?));
                let Some(name) = storage.get(offset..offset + length) else {
                    continue;
                };
                names.push(Name {
                    platform_id,
                    encoding_id: u16_at(r, 2)?,
                    language_id: u16_at(r, 4)?,
                    name_id: u16_at(r, 6)?,
                    name,
                });
            }
            Some(Table { names })
        }
    }
}

pub mod os2 {
    use super::{u16_at, Style, Weight, Width};

    pub struct Table<'a> {
        version: u16,
        data: &'a [u8],
    }

    impl<'a> Table<'a> {
        pub fn parse(data: &'a [u8]) -> Option<Self> {
            let version = u16_at(data, 0)?;
            let length = match version {
                0 => 78,
                1 => 86,
                2..=4 => 96,
                5 => 100,
                _ => return None,
            };
            (data.len() >= length).then_some(Table { version, data })
        }

        pub fn weight(&self) -> Weight {
            Weight(u16_at(self.data, 4).unwrap_or(0))
        }

        pub fn width(&self) -> Width {
            match u16_at(self.data, 6).unwrap_or(0) {
                1 => Width::UltraCondensed,
                2 => Width::ExtraCondensed,
                3 => Width::Condensed,
                4 => Width::SemiCondensed,
                6 => Width::SemiExpanded,
                7 => Width::Expanded,
                8 => Width::ExtraExpanded,
                9 => Width::UltraExpanded,
                _ => Width::Normal,
            }
        }

        pub fn style(&self) -> Style {
            let flags = u16_at(self.data, 62).unwrap_or(0);
            if flags & 1 != 0 {
                Style::Italic
            } else if self.version >= 4 && flags & (1 << 9) != 0 {
                Style::Oblique
            } else {
                Style::Normal
            }
        }
    }
}
