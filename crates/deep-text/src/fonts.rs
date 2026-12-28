//! The bundled fonts: the only fonts the canvas's text ever uses, on every platform. Each role
//! names one family; the shaper picks the face by weight. Issue #417 adds the faces a look names
//! beside Inter and JetBrains Mono: a math face (STIX Two Math), a handwriting face (Caveat) and the
//! Noto fallback faces for Han, Arabic and emoji, then (#1496) Hangul, Hebrew, Devanagari, Bengali,
//! Tamil, Telugu and Thai. Every face ships under the SIL Open Font License, its text beside it
//! (fonts/LICENSE-*.txt), and its own embedding bits allow embedding (Look `look@1`: `fonts`).

use std::sync::{Arc, Mutex, MutexGuard};

use parley::fontique::Blob;
use sha2::{Digest, Sha256};

/// A font role of the look (canvas primitives: Look `look@1`, `roles`). `body` is Text's default.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Role {
    /// Inter: labels, readouts and copy.
    Body,
    /// JetBrains Mono: code and anything that lines up by column.
    Mono,
    /// STIX Two Math: a lone symbol beside typeset formulas (#417).
    Math,
    Serif,
    Hand,
}

impl Role {
    /// The role's name in a document (`font: body | mono | math | serif | hand`).
    pub fn name(self) -> &'static str {
        match self {
            Role::Body => "body",
            Role::Mono => "mono",
            Role::Math => "math",
            Role::Serif => "serif",
            Role::Hand => "hand",
        }
    }

    /// The role by its document name.
    pub fn parse(name: &str) -> Option<Role> {
        match name {
            "body" => Some(Role::Body),
            "mono" => Some(Role::Mono),
            "math" => Some(Role::Math),
            "serif" => Some(Role::Serif),
            "hand" => Some(Role::Hand),
            _ => None,
        }
    }

    /// The family name the bundled face registers under.
    pub fn family(self) -> &'static str {
        match self {
            Role::Body => "Inter",
            Role::Mono => "JetBrains Mono",
            Role::Math => "STIX Two Math",
            Role::Serif => "Source Serif 4",
            Role::Hand => "Caveat",
        }
    }
}

/// One bundled face: its family, its weight, its file in the font folder, its license (an SPDX ID)
/// with the file under `fonts/` that holds its text, and its file's SHA-256 (docs/adr/0069).
pub struct Face {
    pub family: &'static str,
    pub weight: u16,
    pub file: &'static str,
    pub license: &'static str,
    pub license_file: &'static str,
    pub sha256: &'static str,
}

/// A face file's bytes by its name, kept for the process's life; `None` when the file isn't there.
pub type Reader = fn(&str) -> Option<&'static [u8]>;

/// A clock in milliseconds, which the binary hands in with its reader to time each face's load.
pub type Clock = fn() -> f64;

/// One face read and verified: its file and the milliseconds reading and hashing it took.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Loaded {
    pub file: &'static str,
    pub ms: f64,
}

/// #4394 AC3's planted loader, set only by a binary's planted input.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// A face's bytes are taken as read, never checked against its digest.
    pub skips_digest: bool,
}

#[derive(Clone, Copy)]
enum Slot {
    Unread,
    Verified(&'static [u8]),
    Refused,
}

struct Loader {
    read: Option<(Reader, Clock)>,
    planted: Planted,
    slots: Vec<Slot>,
    loaded: Vec<Loaded>,
    refused: Vec<&'static str>,
}

impl Loader {
    fn refuse(&mut self, file: &'static str) {
        if !self.refused.contains(&file) {
            self.refused.push(file);
        }
    }
}

// cache: entries 18, bytes 21_149_028
static LOADER: Mutex<Loader> = Mutex::new(Loader {
    read: None,
    planted: Planted {
        skips_digest: false,
    },
    slots: Vec::new(),
    loaded: Vec::new(),
    refused: Vec::new(),
});

fn loader() -> MutexGuard<'static, Loader> {
    let mut held = LOADER.lock().unwrap_or_else(|e| e.into_inner());
    if held.slots.len() <= FACES.len() {
        held.slots.resize(FACES.len() + 1, Slot::Unread);
    }
    held
}

fn slot_of(file: &str) -> Option<usize> {
    FACES.iter().chain([&MATH]).position(|f| f.file == file)
}

/// Reads the faces through `read`, timed by `clock`, from now on: the binary's font folder.
pub fn set_reader(read: Reader, clock: Clock) {
    loader().read = Some((read, clock));
}

/// Sets the process's planted loader; faces already read keep the bytes they were read with.
pub fn plant(planted: Planted) {
    loader().planted = planted;
}

/// The faces read since the last take, each once, in the order they were read.
pub fn take_loaded() -> Vec<Loaded> {
    std::mem::take(&mut loader().loaded)
}

/// The faces a text needed since the last take that are missing or miss their digest, each once.
pub fn take_refused() -> Vec<&'static str> {
    std::mem::take(&mut loader().refused)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn verified(face: &Face, bytes: &[u8]) -> bool {
    hex(&Sha256::digest(bytes)) == face.sha256
}

/// The web player's face `file` as its bundle carries it; faces given twice keep the first bytes.
#[cfg(target_arch = "wasm32")]
pub fn provide(file: &str, bytes: Vec<u8>) {
    let Some(at) = slot_of(file) else {
        return;
    };
    let mut held = loader();
    if !matches!(held.slots[at], Slot::Verified(_)) {
        // fixed: each bundled face the web player provides, once
        held.slots[at] = Slot::Verified(Box::leak(bytes.into_boxed_slice()));
    }
}

/// Each bundled face's license file by name, with its text: what travels beside a face that
/// leaves the app, such as a web player's bundle (#172). A constant, so a build that never reads
/// it, as the web player's, holds none of its text.
pub const LICENSES: &[(&str, &str)] = &[
    (
        "LICENSE-Caveat.txt",
        include_str!("../fonts/LICENSE-Caveat.txt"),
    ),
    (
        "LICENSE-Inter.txt",
        include_str!("../fonts/LICENSE-Inter.txt"),
    ),
    (
        "LICENSE-JetBrainsMono.txt",
        include_str!("../fonts/LICENSE-JetBrainsMono.txt"),
    ),
    (
        "LICENSE-NotoEmoji.txt",
        include_str!("../fonts/LICENSE-NotoEmoji.txt"),
    ),
    (
        "LICENSE-NotoSansArabic.txt",
        include_str!("../fonts/LICENSE-NotoSansArabic.txt"),
    ),
    (
        "LICENSE-NotoSansBengali.txt",
        include_str!("../fonts/LICENSE-NotoSansBengali.txt"),
    ),
    (
        "LICENSE-NotoSansDevanagari.txt",
        include_str!("../fonts/LICENSE-NotoSansDevanagari.txt"),
    ),
    (
        "LICENSE-NotoSansHebrew.txt",
        include_str!("../fonts/LICENSE-NotoSansHebrew.txt"),
    ),
    (
        "LICENSE-NotoSansKR.txt",
        include_str!("../fonts/LICENSE-NotoSansKR.txt"),
    ),
    (
        "LICENSE-NotoSansSC.txt",
        include_str!("../fonts/LICENSE-NotoSansSC.txt"),
    ),
    (
        "LICENSE-NotoSansTamil.txt",
        include_str!("../fonts/LICENSE-NotoSansTamil.txt"),
    ),
    (
        "LICENSE-NotoSansTelugu.txt",
        include_str!("../fonts/LICENSE-NotoSansTelugu.txt"),
    ),
    (
        "LICENSE-NotoSansThai.txt",
        include_str!("../fonts/LICENSE-NotoSansThai.txt"),
    ),
    (
        "LICENSE-STIXTwoMath.txt",
        include_str!("../fonts/LICENSE-STIXTwoMath.txt"),
    ),
    (
        "LICENSE-SourceSerif4.txt",
        include_str!("../fonts/LICENSE-SourceSerif4.txt"),
    ),
];

impl Face {
    /// The face's bytes, read and verified the first time they're asked for; `None` once refused.
    pub fn bytes(&self) -> Option<&'static [u8]> {
        let at = slot_of(self.file)?;
        let mut held = loader();
        match held.slots[at] {
            Slot::Verified(bytes) => return Some(bytes),
            Slot::Refused => {
                held.refuse(self.file);
                return None;
            }
            Slot::Unread => {}
        }
        let Some((read, clock)) = held.read else {
            held.refuse(self.file);
            return None;
        };
        let started = clock();
        let skips = held.planted.skips_digest;
        match read(self.file).filter(|bytes| skips || verified(self, bytes)) {
            Some(bytes) => {
                held.slots[at] = Slot::Verified(bytes);
                let ms = clock() - started;
                held.loaded.push(Loaded {
                    file: self.file,
                    ms,
                });
                Some(bytes)
            }
            None => {
                held.slots[at] = Slot::Refused;
                held.refuse(self.file);
                None
            }
        }
    }
}

/// Every bundled face, in the order they register.
// cache: entries 17, bytes 19_842_760
pub static FACES: &[Face] = &[
    Face {
        family: "Inter",
        weight: 400,
        file: "InterVariable.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Inter.txt",
        sha256: "4989b125924991b90d05b2d16e0e388c48f7d5bb8b30539bbf9c755278d0ccaf",
    },
    Face {
        family: "JetBrains Mono",
        weight: 400,
        file: "JetBrainsMono-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-JetBrainsMono.txt",
        sha256: "a0bf60ef0f83c5ed4d7a75d45838548b1f6873372dfac88f71804491898d138f",
    },
    Face {
        family: "JetBrains Mono",
        weight: 500,
        file: "JetBrainsMono-Medium.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-JetBrainsMono.txt",
        sha256: "31c92d01a8a08528b718a43addf0ad3df0af2ca4b7b3290a452f70f358e14d3d",
    },
    Face {
        family: "JetBrains Mono",
        weight: 700,
        file: "JetBrainsMono-Bold.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-JetBrainsMono.txt",
        sha256: "5590990c82e097397517f275f430af4546e1c45cff408bde4255dad142479dcb",
    },
    Face {
        family: "STIX Two Math",
        weight: 400,
        file: "STIXTwoMath-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-STIXTwoMath.txt",
        sha256: "562551b15b836e6e01d1b7350909baf3c8c8d83260c1190fbf4544333e6936de",
    },
    Face {
        family: "Caveat",
        weight: 400,
        file: "Caveat-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Caveat.txt",
        sha256: "0bdb6b660482d31531b3945849fba5916b3ef8695da7024a9e6b9ee3c4157988",
    },
    Face {
        family: "Source Serif 4",
        weight: 400,
        file: "SourceSerif4-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-SourceSerif4.txt",
        sha256: "e5a4ee6a3d87bb9024796be390c6771e2a0eb1883dae25effaf57ca01668e24b",
    },
    Face {
        family: "Noto Sans SC",
        weight: 400,
        file: "NotoSansSC-Regular.otf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansSC.txt",
        sha256: "faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9",
    },
    Face {
        family: "Noto Sans Arabic",
        weight: 400,
        file: "NotoSansArabic-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansArabic.txt",
        sha256: "bdff3e5659d67e67def05b33f749683b9376ae819d65d3dd62ac4640b3aaef48",
    },
    Face {
        family: "Noto Emoji",
        weight: 400,
        file: "NotoEmoji-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoEmoji.txt",
        sha256: "de6c18832938afc99caf132b39d6a30a19bac7f2e812e28db2535b4608d27551",
    },
    Face {
        family: "Noto Sans KR",
        weight: 400,
        file: "NotoSansKR-Regular.otf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansKR.txt",
        sha256: "69975a0ac8472717870aefeab0a4d52739308d90856b9955313b2ad5e0148d68",
    },
    Face {
        family: "Noto Sans Hebrew",
        weight: 400,
        file: "NotoSansHebrew-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansHebrew.txt",
        sha256: "cdefaf8efd47045f6820928eba84db5bed7557539328952b5f828315485e02ee",
    },
    Face {
        family: "Noto Sans Devanagari",
        weight: 400,
        file: "NotoSansDevanagari-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansDevanagari.txt",
        sha256: "4e3c66638958c3e2ab5d37f47a8deb89fffeb7be9985c665a519bbc7ba762313",
    },
    Face {
        family: "Noto Sans Bengali",
        weight: 400,
        file: "NotoSansBengali-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansBengali.txt",
        sha256: "b55c62ee531e3214da6c0701daecea89a52ba42db7d8206b92e6b51f397a3193",
    },
    Face {
        family: "Noto Sans Tamil",
        weight: 400,
        file: "NotoSansTamil-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansTamil.txt",
        sha256: "3c0a186feb3c63c7f6d63e1511dcdc144e745ae09b98e217c83f3e317974f6f9",
    },
    Face {
        family: "Noto Sans Telugu",
        weight: 400,
        file: "NotoSansTelugu-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansTelugu.txt",
        sha256: "b274780b69d1d23fe84b55e809a152cb2ac5306d33864b1f87622f6971871aae",
    },
    Face {
        family: "Noto Sans Thai",
        weight: 400,
        file: "NotoSansThai-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansThai.txt",
        sha256: "61cf814eec46b294d6ea4401ac295d0cecd5207bd2331dcc5a15e7301d30ee44",
    },
];

pub const MATH: Face = Face {
    family: "New Computer Modern Math",
    weight: 400,
    file: "NewCMMath-Regular.otf",
    license: "LPPL-1.3c",
    license_file: "LICENSE-NewCMMath.txt",
    sha256: "d66ac1cc91c55c24d3636ae2df1238076debdff51841f9893fc5419cc2df3df7",
};

pub const MATH_LICENSE: (&str, &str) = (
    "LICENSE-NewCMMath.txt",
    include_str!("../fonts/LICENSE-NewCMMath.txt"),
);

pub const SHIPPED_FALLBACK: &[&str] = &[
    "Noto Sans SC",
    "Noto Sans Arabic",
    "Noto Emoji",
    "Noto Sans KR",
    "Noto Sans Hebrew",
    "Noto Sans Devanagari",
    "Noto Sans Bengali",
    "Noto Sans Tamil",
    "Noto Sans Telugu",
    "Noto Sans Thai",
];

/// #496's planted snapping build: the weight nearest `weight` among `family`'s static faces, the
/// lighter on a tie, Inter's being the 400, 500 and 600 it shipped before #4841; `weight` itself
/// for a family with no static face.
pub fn static_weight(family: &str, weight: u16) -> u16 {
    let weights: Vec<u16> = match family {
        "Inter" => vec![400, 500, 600],
        _ => FACES
            .iter()
            .filter(|f| f.family == family)
            .map(|f| f.weight)
            .collect(),
    };
    weights
        .into_iter()
        .min_by_key(|w| (w.abs_diff(weight), *w))
        .unwrap_or(weight)
}

/// #4841: the bundled face a look's font `file` names, the static Inter files a look written
/// before them naming Inter's variable face.
pub fn named(file: &str) -> Option<&'static Face> {
    let file = match file {
        "Inter-Regular.ttf" | "Inter-Medium.ttf" | "Inter-SemiBold.ttf" => "InterVariable.ttf",
        _ => file,
    };
    FACES.iter().find(|f| f.file == file)
}

/// A face's bytes as the blob the font collection and the rasterizer share.
pub fn blob(face: &Face) -> Option<Blob<u8>> {
    Some(Blob::new(Arc::new(face.bytes()?)))
}

/// The bundled face a shaped glyph's font is, by its bytes, among the faces already read.
pub fn face_of(font: &parley::FontData) -> Option<&'static Face> {
    let data = font.data.data();
    let held = loader();
    let read = || {
        FACES
            .iter()
            .zip(&held.slots)
            .filter_map(|(face, slot)| match slot {
                Slot::Verified(bytes) => Some((face, *bytes)),
                _ => None,
            })
    };
    read()
        .find(|(_, bytes)| std::ptr::eq(*bytes, data))
        .or_else(|| read().find(|(_, bytes)| *bytes == data))
        .map(|(face, _)| face)
}

#[cfg(test)]
mod tests {
    fn checkout(file: &str) -> Option<&'static [u8]> {
        Some(match file {
            "InterVariable.ttf" => include_bytes!("../fonts/InterVariable.ttf"),
            "JetBrainsMono-Regular.ttf" => include_bytes!("../fonts/JetBrainsMono-Regular.ttf"),
            "JetBrainsMono-Medium.ttf" => include_bytes!("../fonts/JetBrainsMono-Medium.ttf"),
            "JetBrainsMono-Bold.ttf" => include_bytes!("../fonts/JetBrainsMono-Bold.ttf"),
            "STIXTwoMath-Regular.ttf" => include_bytes!("../fonts/STIXTwoMath-Regular.ttf"),
            "Caveat-Regular.ttf" => include_bytes!("../fonts/Caveat-Regular.ttf"),
            "SourceSerif4-Regular.ttf" => include_bytes!("../fonts/SourceSerif4-Regular.ttf"),
            "NotoSansSC-Regular.otf" => include_bytes!("../fonts/NotoSansSC-Regular.otf"),
            "NotoSansArabic-Regular.ttf" => include_bytes!("../fonts/NotoSansArabic-Regular.ttf"),
            "NotoEmoji-Regular.ttf" => include_bytes!("../fonts/NotoEmoji-Regular.ttf"),
            "NotoSansKR-Regular.otf" => include_bytes!("../fonts/NotoSansKR-Regular.otf"),
            "NotoSansHebrew-Regular.ttf" => include_bytes!("../fonts/NotoSansHebrew-Regular.ttf"),
            "NotoSansDevanagari-Regular.ttf" => {
                include_bytes!("../fonts/NotoSansDevanagari-Regular.ttf")
            }
            "NotoSansBengali-Regular.ttf" => include_bytes!("../fonts/NotoSansBengali-Regular.ttf"),
            "NotoSansTamil-Regular.ttf" => include_bytes!("../fonts/NotoSansTamil-Regular.ttf"),
            "NotoSansTelugu-Regular.ttf" => include_bytes!("../fonts/NotoSansTelugu-Regular.ttf"),
            "NotoSansThai-Regular.ttf" => include_bytes!("../fonts/NotoSansThai-Regular.ttf"),
            "NewCMMath-Regular.otf" => include_bytes!("../fonts/NewCMMath-Regular.otf"),
            _ => return None,
        })
    }

    #[test]
    fn the_faces_are_the_seventeen_files_their_declared_bound_counts_each_verified_by_its_digest() {
        super::set_reader(checkout, || 0.);
        let bytes: Option<usize> = super::FACES.iter().map(|f| Some(f.bytes()?.len())).sum();
        assert_eq!((super::FACES.len(), bytes), (17, Some(19_842_760)));
        assert_eq!(super::take_refused(), Vec::<&str>::new());
    }

    #[test]
    fn the_math_face_is_read_from_the_folder_checked_by_its_digest_and_never_a_text_face() {
        super::set_reader(checkout, || 0.);
        let math = &super::MATH;
        assert_eq!(math.bytes().map(<[u8]>::len), Some(1_306_268));
        assert!(super::verified(math, checkout(math.file).unwrap()));
        assert!(super::FACES
            .iter()
            .all(|f| !(f.file == math.file || f.family == math.family)));
    }

    #[test]
    fn a_face_whose_bytes_miss_its_digest_is_refused_by_name() {
        let face = &super::FACES[0];
        assert!(super::verified(face, checkout(face.file).unwrap()));
        let mut tampered = checkout(face.file).unwrap().to_vec();
        let at = tampered.len() / 2;
        tampered[at] ^= 0xff;
        assert!(!super::verified(face, &tampered));
    }
}
