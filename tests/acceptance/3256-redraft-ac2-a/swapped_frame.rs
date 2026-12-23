use deep_canvas_scene3d::cut::MAX_PLANES;
use naga::valid::{Capabilities, ValidationFlags, Validator};

mod renderer {
    include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/scene_source.rs"));
}

struct Layout {
    offsets: Vec<(String, u32)>,
    size: u32,
}

impl Layout {
    fn sky_top_and_sky_low(&self) -> [u32; 2] {
        ["sky_top", "sky_low"].map(|field| {
            let found = self.offsets.iter().find(|(name, _)| name == field);
            found
                .unwrap_or_else(|| panic!("no field `{field}` among {:?}", self.offsets))
                .1
        })
    }
}

fn bytes_of(ty: &str) -> u32 {
    if ty == "f32" || ty == "u32" {
        return 4;
    }
    let (element, count) = ty
        .strip_prefix('[')
        .and_then(|array| array.strip_suffix(']')?.rsplit_once("; "))
        .unwrap_or_else(|| panic!("`FrameUniform` holds a `{ty}`, no array of f32 or u32"));
    let count = match count {
        "cut::MAX_PLANES" => MAX_PLANES as u32,
        count => count.parse().expect("an array's length is a number"),
    };
    count * bytes_of(element)
}

fn host_frame_uniform() -> Layout {
    let lib = concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs");
    let lib = std::fs::read_to_string(lib).expect("the renderer's lib.rs is read");
    let (declared, _) = lib
        .split_once("struct FrameUniform {")
        .and_then(|(_, after)| after.split_once("\n}"))
        .expect("lib.rs declares the struct FrameUniform");
    let mut host = Layout {
        offsets: Vec::new(),
        size: 0,
    };
    for line in declared.lines().map(str::trim) {
        if line.is_empty() || line.starts_with("//") {
            continue;
        }
        let (name, ty) = line
            .trim_end_matches(',')
            .split_once(": ")
            .unwrap_or_else(|| panic!("`{line}` in `FrameUniform` is no field"));
        host.offsets.push((name.to_string(), host.size));
        host.size += bytes_of(ty);
    }
    host
}

fn with_sky_top_and_sky_low_swapped_in_frame(scene: &str) -> String {
    let frame = scene
        .find("struct Frame {")
        .expect("the scene's shader declares the struct Frame");
    let mut lines: Vec<&str> = scene[frame..].lines().collect();
    let [top, low] = ["sky_top:", "sky_low:"].map(|field| {
        lines
            .iter()
            .position(|line| line.trim_start().starts_with(field))
            .unwrap_or_else(|| panic!("`Frame` declares no `{field}`"))
    });
    lines.swap(top, low);
    scene[..frame].to_string() + &lines.join("\n")
}

fn validated_by_naga(twin: &str, source: &str) -> naga::Module {
    let module = naga::front::wgsl::parse_str(source)
        .unwrap_or_else(|e| panic!("naga can't parse {twin}: {}", e.emit_to_string(source)));
    Validator::new(ValidationFlags::all(), Capabilities::all())
        .validate(&module)
        .unwrap_or_else(|e| panic!("naga refuses {twin}: {}", e.emit_to_string(source)));
    module
}

fn frame_as_naga_read_it(module: &naga::Module) -> Layout {
    let frame = module.types.iter().find_map(|(_, ty)| match &ty.inner {
        naga::TypeInner::Struct { members, span } if ty.name.as_deref() == Some("Frame") => {
            let offset = |m: &naga::StructMember| (m.name.clone().unwrap_or_default(), m.offset);
            Some(Layout {
                offsets: members.iter().map(offset).collect(),
                size: *span,
            })
        }
        _ => None,
    });
    frame.expect("naga read a struct Frame")
}

#[test]
fn a_frame_with_sky_top_and_sky_low_swapped_passes_naga_at_the_size_of_frame_uniform() {
    let host = host_frame_uniform();
    let [host_top, host_low] = host.sky_top_and_sky_low();
    for (rays, twin) in [(true, "the twin with rays"), (false, "the twin without rays")] {
        let source = with_sky_top_and_sky_low_swapped_in_frame(&renderer::scene_source(rays));
        let frame = frame_as_naga_read_it(&validated_by_naga(twin, &source));
        let [top, low] = frame.sky_top_and_sky_low();
        assert!(
            [top, low] == [host_low, host_top],
            "the swap isn't in {twin}: naga reads `sky_top` at {top} and `sky_low` at {low}, and `FrameUniform` has them at {host_top} and {host_low}"
        );
        let (read, written) = (frame.size, host.size);
        assert!(
            read == written,
            "{twin}: `Frame` is {read} bytes and `FrameUniform` is {written}"
        );
        println!("naga validates {twin}: `Frame` is {read} bytes and `FrameUniform` is {written}, `sky_low` at {low} and `sky_top` at {top}");
    }
}
