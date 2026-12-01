//! The bundled fonts: the only fonts the canvas's text ever uses, on every platform. Each role
//! names one family; the shaper picks the face by weight. Issue #417 adds the faces a look names
//! beside Inter and JetBrains Mono: a math face (STIX Two Math), a handwriting face (Caveat) and the
//! fallback faces for Han (Noto Sans SC), Arabic (Noto Sans Arabic) and emoji (Noto Emoji). Every
//! face ships under the SIL Open Font License, its text beside it (fonts/LICENSE-*.txt), and its
//! own embedding bits allow embedding (Look `look@1`: `fonts`).

use std::sync::Arc;

use parley::fontique::Blob;

/// A font role of the look (canvas primitives: Look `look@1`, `roles`). `body` is Text's default.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Role {
    /// Inter: labels, readouts and copy.
    Body,
    /// JetBrains Mono: code and anything that lines up by column.
    Mono,
    /// STIX Two Math: a lone symbol beside typeset formulas (#417).
    Math,
}

impl Role {
    /// The role's name in a document (`font: body | mono`).
    pub fn name(self) -> &'static str {
        match self {
            Role::Body => "body",
            Role::Mono => "mono",
            Role::Math => "math",
        }
    }

    /// The role by its document name.
    pub fn parse(name: &str) -> Option<Role> {
        match name {
            "body" => Some(Role::Body),
            "mono" => Some(Role::Mono),
            "math" => Some(Role::Math),
            _ => None,
        }
    }

    /// The family name the bundled face registers under.
    pub fn family(self) -> &'static str {
        match self {
            Role::Body => "Inter",
            Role::Mono => "JetBrains Mono",
            Role::Math => "STIX Two Math",
        }
    }
}

/// One bundled face: its family, its weight, its file name under `fonts/`, its license (an SPDX
/// ID) with the file under `fonts/` that holds its text, and its bytes. In the web player (#172)
/// the faces travel as the bundle's own files, by hash, so the player's bytes hold none: each
/// face's bytes are those the page gives [`provide`] before the first text is set.
pub struct Face {
    pub family: &'static str,
    pub weight: u16,
    pub file: &'static str,
    pub license: &'static str,
    pub license_file: &'static str,
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    bytes: &'static [u8],
}

/// A face's bytes in this build: compiled in. Each face names its file in its own literal
/// `include_bytes!`, so the canvas lint reads that the file is the crate's.
#[cfg(not(target_arch = "wasm32"))]
macro_rules! face_bytes {
    ($bytes:expr) => {
        $bytes
    };
}

/// In the web player, none compiled in: the `include_bytes!` is never expanded, and the bundle's
/// file arrives through [`provide`].
#[cfg(target_arch = "wasm32")]
macro_rules! face_bytes {
    ($bytes:expr) => {
        &[]
    };
}

#[cfg(target_arch = "wasm32")]
static PROVIDED: std::sync::Mutex<Vec<(&'static str, &'static [u8])>> =
    std::sync::Mutex::new(Vec::new());

/// The web player's face `file`, as the bundle carries it, kept for the page's life; a name no
/// face has is ignored. Faces given twice keep the first bytes, so a face's bytes have one address.
#[cfg(target_arch = "wasm32")]
pub fn provide(file: &str, bytes: Vec<u8>) {
    let Some(face) = FACES.iter().find(|f| f.file == file) else {
        return;
    };
    let mut given = PROVIDED.lock().unwrap_or_else(|e| e.into_inner());
    if !given.iter().any(|(f, _)| *f == face.file) {
        given.push((face.file, Box::leak(bytes.into_boxed_slice())));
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
        "LICENSE-NotoSansSC.txt",
        include_str!("../fonts/LICENSE-NotoSansSC.txt"),
    ),
    (
        "LICENSE-STIXTwoMath.txt",
        include_str!("../fonts/LICENSE-STIXTwoMath.txt"),
    ),
];

impl Face {
    /// The face's bytes: compiled in, or in the web player the bundle's file given to [`provide`]
    /// (none before it arrives).
    pub fn bytes(&self) -> &'static [u8] {
        #[cfg(target_arch = "wasm32")]
        {
            let given = PROVIDED.lock().unwrap_or_else(|e| e.into_inner());
            return given
                .iter()
                .find(|(f, _)| *f == self.file)
                .map_or(&[][..], |(_, b)| *b);
        }
        #[cfg(not(target_arch = "wasm32"))]
        self.bytes
    }
}

/// Every bundled face, in the order they register: one static, so a face's bytes have one
/// address wherever they are read.
// cache: entries 11, bytes 15_146_600
pub static FACES: &[Face] = &[
    Face {
        family: "Inter",
        weight: 400,
        file: "Inter-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Inter.txt",
        bytes: face_bytes!(include_bytes!("../fonts/Inter-Regular.ttf")),
    },
    Face {
        family: "Inter",
        weight: 500,
        file: "Inter-Medium.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Inter.txt",
        bytes: face_bytes!(include_bytes!("../fonts/Inter-Medium.ttf")),
    },
    Face {
        family: "Inter",
        weight: 600,
        file: "Inter-SemiBold.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Inter.txt",
        bytes: face_bytes!(include_bytes!("../fonts/Inter-SemiBold.ttf")),
    },
    // #496, #1484: the variable face, an optical size axis from 14 to 32 and a weight axis from
    // 100 to 900, which every text in Inter is set on (`shaped_in`); the static faces above stay
    // the files a look names its role by.
    Face {
        family: "Inter Variable",
        weight: 400,
        file: "InterVariable.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Inter.txt",
        bytes: face_bytes!(include_bytes!("../fonts/InterVariable.ttf")),
    },
    Face {
        family: "JetBrains Mono",
        weight: 400,
        file: "JetBrainsMono-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-JetBrainsMono.txt",
        bytes: face_bytes!(include_bytes!("../fonts/JetBrainsMono-Regular.ttf")),
    },
    Face {
        family: "JetBrains Mono",
        weight: 500,
        file: "JetBrainsMono-Medium.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-JetBrainsMono.txt",
        bytes: face_bytes!(include_bytes!("../fonts/JetBrainsMono-Medium.ttf")),
    },
    Face {
        family: "STIX Two Math",
        weight: 400,
        file: "STIXTwoMath-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-STIXTwoMath.txt",
        bytes: face_bytes!(include_bytes!("../fonts/STIXTwoMath-Regular.ttf")),
    },
    Face {
        family: "Caveat",
        weight: 400,
        file: "Caveat-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-Caveat.txt",
        bytes: face_bytes!(include_bytes!("../fonts/Caveat-Regular.ttf")),
    },
    Face {
        family: "Noto Sans SC",
        weight: 400,
        file: "NotoSansSC-Regular.otf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansSC.txt",
        bytes: face_bytes!(include_bytes!("../fonts/NotoSansSC-Regular.otf")),
    },
    Face {
        family: "Noto Sans Arabic",
        weight: 400,
        file: "NotoSansArabic-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoSansArabic.txt",
        bytes: face_bytes!(include_bytes!("../fonts/NotoSansArabic-Regular.ttf")),
    },
    Face {
        family: "Noto Emoji",
        weight: 400,
        file: "NotoEmoji-Regular.ttf",
        license: "OFL-1.1",
        license_file: "LICENSE-NotoEmoji.txt",
        bytes: face_bytes!(include_bytes!("../fonts/NotoEmoji-Regular.ttf")),
    },
];

/// #1484: the family a text set in `family` is shaped in: its variable twin when the bundled
/// faces hold one, so its optical size follows its size and every weight draws as asked (#496:
/// never snapped to a static face), else `family` itself.
pub fn shaped_in(family: &str) -> &str {
    match family {
        "Inter" => "Inter Variable",
        _ => family,
    }
}

/// #496's planted snapping build: the weight of `family`'s static face nearest `weight`, the
/// lighter on a tie; `weight` itself for a family with no static face.
pub fn static_weight(family: &str, weight: u16) -> u16 {
    FACES
        .iter()
        .filter(|f| f.family == family)
        .map(|f| f.weight)
        .min_by_key(|w| (w.abs_diff(weight), *w))
        .unwrap_or(weight)
}

/// A face's bytes as the blob the font collection and the rasterizer share.
pub fn blob(face: &Face) -> Blob<u8> {
    Blob::new(Arc::new(face.bytes()))
}

/// The bundled face a shaped glyph's font is, by its bytes.
pub fn face_of(font: &parley::FontData) -> Option<&'static Face> {
    let data = font.data.data();
    // By address first: a run's glyphs are read every frame, and comparing a face's bytes costs
    // a pass over the whole file. Then by value, for bytes that came from elsewhere.
    FACES
        .iter()
        .find(|f| std::ptr::eq(f.bytes(), data))
        .or_else(|| {
            FACES
                .iter()
                .find(|f| f.bytes().len() == data.len() && f.bytes() == data)
        })
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_faces_are_the_eleven_files_their_declared_bound_counts() {
        let bytes: usize = super::FACES.iter().map(|f| f.bytes().len()).sum();
        assert_eq!((super::FACES.len(), bytes), (11, 15_146_600));
    }
}
