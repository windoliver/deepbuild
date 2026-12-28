use serde_json::{json, Map, Value};

pub(super) fn gpu_needs(doc: &Value, read: &dyn Fn(&str) -> Option<Vec<u8>>) -> Value {
    let items = doc["items"].as_object().into_iter().flatten();
    let cut = items.into_iter().any(|(_, i)| i["kind"] == "cutaway@1");
    let features: Vec<&str> = if cut { vec!["clip-distances"] } else { vec![] };
    let (mut decoded, mut blocks) = (0u64, 0u64);
    for of in deep_canvas_scene3d::light::material_maps(doc).values() {
        let Some((w, h, whole)) = read(&of.sha).as_deref().and_then(map_size) else {
            continue;
        };
        let rgba8 = chain_bytes(w, h, |lw, lh| u64::from(lw) * u64::from(lh) * 4);
        decoded += rgba8;
        blocks += if whole {
            chain_bytes(w, h, |lw, lh| {
                u64::from(lw.div_ceil(4)) * u64::from(lh.div_ceil(4)) * 16
            })
        } else {
            rgba8
        };
    }
    let cap = deep_canvas_scene3d::light::DECODED_CAP;
    let any_of: Vec<[&str; 2]> = if decoded > cap && blocks <= cap {
        vec![["texture-compression-bc", "texture-compression-astc"]]
    } else {
        vec![]
    };
    json!({"features": features, "any_of": any_of, "limits": operator_limits(doc)})
}

fn operator_limits(doc: &Value) -> Map<String, Value> {
    use deep_canvas_scene3d::gpu;
    use deep_scene3d_render::{
        fragment_bindings, FragmentBindings, SCENE_FRAGMENT_SAMPLED_TEXTURES,
        SCENE_FRAGMENT_STORAGE_BUFFERS,
    };
    let items = doc["items"].as_object();
    let named = |id: &str| items.and_then(|i| i.get(id));
    let mut most = FragmentBindings {
        sampled_textures: SCENE_FRAGMENT_SAMPLED_TEXTURES,
        storage_buffers: SCENE_FRAGMENT_STORAGE_BUFFERS,
    };
    let mut limits = Map::new();
    for (_, i) in items
        .into_iter()
        .flatten()
        .filter(|(_, i)| deep_canvas_scene3d::light::is_material(i["kind"].as_str()))
    {
        let Some((id, item)) = i["params"]["op"]
            .as_str()
            .and_then(|id| Some((id, named(id)?)))
        else {
            continue;
        };
        let op = deep_canvas_scene3d::scene::SolidOp {
            id: id.to_string(),
            item: std::sync::Arc::new(gpu::grouped(item, named).into_owned()),
            t: 0.0,
            doc_seed: 0,
            lobe_inputs: false,
            wide_fetches: matches!(
                doc["budget"]["class"].as_str(),
                Some("showpiece" | "export")
            ),
        };
        if let Some(b) = fragment_bindings(&op) {
            if b.sampled_textures > most.sampled_textures {
                most.sampled_textures = b.sampled_textures;
                limits.insert(
                    "maxSampledTexturesPerShaderStage".into(),
                    json!(b.sampled_textures),
                );
            }
            if b.storage_buffers > most.storage_buffers {
                most.storage_buffers = b.storage_buffers;
                limits.insert(
                    "maxStorageBuffersPerShaderStage".into(),
                    json!(b.storage_buffers),
                );
            }
        }
    }
    limits
}

fn map_size(bytes: &[u8]) -> Option<(u32, u32, bool)> {
    use deep_codecs::maps::{full_chain, is_ktx2};
    if is_ktx2(bytes) {
        let at = |o: usize| Some(u32::from_le_bytes(bytes.get(o..o + 4)?.try_into().ok()?));
        let (w, h, levels) = (at(20)?, at(24)?.max(1), at(40)?);
        return Some((w, h, w % 4 == 0 && h % 4 == 0 && levels == full_chain(w, h)));
    }
    let reader = image::ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format();
    let (w, h) = reader.ok()?.into_dimensions().ok()?;
    Some((w, h, false))
}

fn chain_bytes(w: u32, h: u32, level: impl Fn(u32, u32) -> u64) -> u64 {
    let levels = deep_codecs::maps::full_chain(w, h);
    (0..levels)
        .map(|l| level((w >> l).max(1), (h >> l).max(1)))
        .sum()
}
