use std::collections::HashMap;
use std::path::Path;

use deep_canvas_scene3d::cut::MAX_PLANES;
use naga::valid::{Capabilities, ValidationFlags, Validator};
use naga::{Module, TypeInner};

struct Layout {
    offsets: HashMap<String, u32>,
    size: u32,
}

fn source(file: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("src").join(file);
    std::fs::read_to_string(path).unwrap_or_else(|e| panic!("src/{file}: {e}"))
}

fn files_included(rust: &str) -> Vec<&str> {
    let named = rust.split("include_str!(\"").skip(1);
    named.filter_map(|rest| rest.split('"').next()).collect()
}

fn fields<'a>(text: &'a str, open: &str) -> &'a str {
    let after = text.split_once(open).map(|(_, after)| after);
    let closed = after.and_then(|after| after.split_once("\n}"));
    closed.unwrap_or_else(|| panic!("no `{open}`")).0
}

fn with_sky_fields_swapped(module: &str) -> String {
    let frame = fields(module, "struct Frame {");
    let line = |field: &str| {
        let found = frame.lines().find(|line| line.trim().starts_with(field));
        found.unwrap_or_else(|| panic!("the shader's Frame has no `{field}`"))
    };
    let (top, low) = (line("sky_top:"), line("sky_low:"));
    let swapped = frame.replace(top, "\0").replace(low, top).replace('\0', low);
    module.replacen(frame, &swapped, 1)
}

fn twins_of_the_scene_module() -> [String; 2] {
    let rust = source("scene_source.rs");
    let (joined, endings) = rust.split_once(");").expect("scene_source.rs joins files in a concat!");
    let joined: String = files_included(joined).into_iter().map(source).collect();
    let endings: Result<[&str; 2], _> = files_included(endings).try_into();
    endings
        .expect("the module ends in one of two files, with rays or without")
        .map(|ending| with_sky_fields_swapped(&(joined.clone() + &source(ending))))
}

fn read_by_naga(twin: &str) -> Module {
    naga::front::wgsl::parse_str(twin)
        .unwrap_or_else(|e| panic!("naga can't parse the twin: {}", e.emit_to_string(twin)))
}

fn frame_in(module: &Module) -> Layout {
    let mut types = module.types.iter().map(|(_, ty)| ty);
    let frame = types.find(|ty| ty.name.as_deref() == Some("Frame"));
    let frame = frame.expect("naga reads a type named Frame");
    let TypeInner::Struct { members, span } = &frame.inner else {
        panic!("naga reads Frame as {:?}, not a struct", frame.inner)
    };
    let offsets = (members.iter()).filter_map(|m| Some((m.name.clone()?, m.offset)));
    Layout {
        offsets: offsets.collect(),
        size: *span,
    }
}

fn bytes(ty: &str) -> u32 {
    let mut parts = ty.split("; ");
    let scalar = parts.next().map(|first| first.trim_start_matches('['));
    assert!(
        matches!(scalar, Some("f32" | "u32" | "i32")),
        "FrameUniform holds `{ty}`, not 4-byte scalars in arrays"
    );
    let lengths = parts.map(|length| match length.trim_end_matches(']') {
        "cut::MAX_PLANES" => MAX_PLANES as u32,
        number => number.parse::<u32>().unwrap_or_else(|e| panic!("`{ty}`: {e}")),
    });
    4 * lengths.product::<u32>()
}

fn frame_uniform() -> Layout {
    let rust = source("lib.rs");
    let lines = fields(&rust, "struct FrameUniform {").lines().map(str::trim);
    let (mut offsets, mut size) = (HashMap::new(), 0);
    for line in lines.filter(|line| !line.is_empty() && !line.starts_with("//")) {
        let field = line.trim_end_matches(',').split_once(": ");
        let (name, ty) = field.unwrap_or_else(|| panic!("FrameUniform holds `{line}`, no field"));
        offsets.insert(name.to_string(), size);
        size += bytes(ty);
    }
    Layout { offsets, size }
}

#[test]
fn naga_reads_sky_top_and_sky_low_in_the_twin_at_each_others_offsets_in_frame_uniform() {
    let host = frame_uniform();
    for twin in twins_of_the_scene_module() {
        let read = frame_in(&read_by_naga(&twin)).offsets;
        for (field, other) in [("sky_top", "sky_low"), ("sky_low", "sky_top")] {
            assert_eq!(
                read.get(field),
                host.offsets.get(other),
                "the twin's `{field}` in naga (left) isn't at FrameUniform's `{other}` (right)"
            );
        }
    }
}

#[test]
fn naga_validates_the_twin_and_its_frame_is_the_size_of_frame_uniform() {
    let host = frame_uniform().size;
    for twin in twins_of_the_scene_module() {
        let module = read_by_naga(&twin);
        Validator::new(ValidationFlags::all(), Capabilities::all())
            .validate(&module)
            .unwrap_or_else(|e| panic!("naga refuses the twin: {}", e.emit_to_string(&twin)));
        let read = frame_in(&module).size;
        assert_eq!(read, host, "the twin's Frame in naga (left) isn't FrameUniform's size (right)");
    }
}
