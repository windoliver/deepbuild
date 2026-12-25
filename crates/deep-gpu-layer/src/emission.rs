use std::sync::{Arc, Mutex};

use deep_canvas::color::{srgb_decode, srgb_encode};
use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_scene3d::emission::{key, page, MOST_SIDE};
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, MOST, WIDTH};
use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::Value;

use crate::refused;

pub(crate) const CENTRE_TEXEL: &str = "area_emission_center_texel";
pub(crate) const PLANTED: [&str; 1] = [CENTRE_TEXEL];

const PAGE_BYTES: u64 = (WIDTH * HEIGHT * 4) as u64;

static GAUGE: Gauge = Gauge::new("PAGES", Place::Heap, MOST as u64, MOST as u64 * PAGE_BYTES);
// cache: entries 16, bytes 2_097_152
static PAGES: Mutex<Option<Kept<String, Arc<Distribution>>>> = Mutex::new(None);

enum Source {
    Image(String),
    Inset(String),
}

fn source(doc: &Value, params: &Value, path: &str) -> Result<Option<Source>, Value> {
    match params.get("emission") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if s == "none" => Ok(None),
        Some(Value::String(s)) if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) => {
            Ok(Some(Source::Image(s.clone())))
        }
        Some(Value::String(s)) if doc["items"][s]["kind"] == deep_canvas_scene3d::inset::KIND => {
            Ok(Some(Source::Inset(s.clone())))
        }
        Some(_) => Err(refused("out_of_range", path)),
    }
}

fn made(
    sha: &str,
    side: u32,
    centre: bool,
    assets: Assets<'_>,
    path: &str,
) -> Result<Arc<Distribution>, Value> {
    let bytes = assets(sha).ok_or_else(|| refused("asset_missing", path))?;
    let picture = image::load_from_memory(&bytes)
        .map_err(|_| refused("out_of_range", path))?
        .to_rgba8();
    let (w, h) = picture.dimensions();
    Ok(Arc::new(page(w, h, picture.as_raw(), side, centre, sha)))
}

fn inset_page(
    pages: &mut Kept<String, Arc<Distribution>>,
    scene: &Scene,
    inset: &str,
    (side, centre): (u32, bool),
    path: &str,
) -> Result<Arc<Distribution>, Value> {
    let picture = scene
        .pictures
        .iter()
        .find(|p| p.id == inset)
        .ok_or_else(|| refused("ref_unresolved", path))?;
    let name = key(&picture.key, side, centre);
    if let Some(p) = pages.get(&name) {
        return Ok(p.clone());
    }
    let texels = scene
        .texels
        .get(&picture.key)
        .ok_or_else(|| refused("ref_unresolved", path))?;
    let covered: Vec<u8> = texels
        .data
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|p| {
            let a = f64::from(p[3]) / 255.0;
            let c =
                |v: u8| (srgb_encode(srgb_decode(f64::from(v) / 255.0) * a) * 255.0).round() as u8;
            [c(p[0]), c(p[1]), c(p[2]), 255]
        })
        .collect();
    let [w, h] = texels.size;
    let made = Arc::new(page(w, h, &covered, side, centre, &picture.key));
    pages.insert(name, made.clone(), PAGE_BYTES);
    Ok(made)
}

fn attach_from(
    scene: &mut Scene,
    doc: &Value,
    assets: Assets<'_>,
    planted: Option<&str>,
    insets: bool,
) -> Result<(), Value> {
    let centre = planted == Some(CENTRE_TEXEL);
    let mut held = PAGES.lock().unwrap_or_else(|e| e.into_inner());
    let pages = held.get_or_insert_with(|| Kept::new(&GAUGE));
    if !insets {
        pages.turn();
    }
    for i in 0..scene.lights.len() {
        let l = &scene.lights[i];
        if l.kind != LightKind::Area {
            continue;
        }
        let id = l.id.clone();
        let params = &doc["items"][&id]["params"];
        let path = format!("items/{id}/params/emission");
        let Some(src) = source(doc, params, &path)? else {
            continue;
        };
        if matches!(src, Source::Inset(_)) != insets {
            continue;
        }
        if l.area.is_some_and(|a| a.disk) {
            return Err(refused("out_of_range", format!("items/{id}/params/shape")));
        }
        let side = match params.get("emission_size") {
            None | Some(Value::Null) => MOST_SIDE,
            Some(v) => v
                .as_u64()
                .filter(|s| (1..=u64::from(MOST_SIDE)).contains(s))
                .ok_or_else(|| {
                    refused("out_of_range", format!("items/{id}/params/emission_size"))
                })? as u32,
        };
        let made = match &src {
            Source::Inset(inset) if !scene.pictures.iter().any(|p| &p.id == inset) => continue,
            Source::Inset(inset) => inset_page(pages, scene, inset, (side, centre), &path)?,
            Source::Image(sha) => {
                let name = key(sha, side, centre);
                match pages.get(&name) {
                    Some(p) => p.clone(),
                    None => {
                        let p = made(sha, side, centre, assets, &path)?;
                        pages.insert(name, p.clone(), PAGE_BYTES);
                        p
                    }
                }
            }
        };
        let layer = match scene.distributions.iter().position(|d| d.sha == made.sha) {
            Some(k) => k,
            None => {
                if scene.distributions.len() >= MOST {
                    return Err(refused("out_of_range", "budget/distributions"));
                }
                scene.distributions.push(made);
                scene.distributions.len() - 1
            }
        };
        scene.lights[i].emission = Some(layer as u32);
    }
    if !insets {
        pages.evict();
    }
    Ok(())
}

pub(crate) fn attach(
    scene: &mut Scene,
    doc: &Value,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<(), Value> {
    attach_from(scene, doc, assets, planted, false)
}

pub(crate) fn attach_insets(
    scene: &mut Scene,
    doc: &Value,
    planted: Option<&str>,
) -> Result<(), Value> {
    attach_from(scene, doc, &|_| None, planted, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::label::Labels;
    use deep_canvas_scene3d::look::Look3;
    use serde_json::json;

    #[test]
    fn an_inset_page_is_made_again_only_when_the_insets_content_key_changes() {
        let look = Look3::read(
            &json!({"roles": {"ink": "#202020", "accent": "#1aa3c8", "ground": "#000000"}}),
        )
        .expect("a look");
        let mut pictures = crate::insets::Pictures::new(
            &Default::default(),
            (look.roles.clone(), Default::default()),
            false,
        );
        let mut pages = Kept::new(&GAUGE);
        let mut page_of = |doc: &Value| {
            let mut scene = deep_canvas_scene3d::scene::evaluate(doc, 0, &look, &mut Labels::new())
                .expect("the screen evaluates");
            pictures
                .paint(&None, &mut scene)
                .expect("the screen paints");
            inset_page(&mut pages, &scene, "screen", (64, false), "p").expect("a page")
        };
        let mut doc = deep_canvas_scene3d::module::recessed_screen();
        let first = page_of(&doc);
        let again = page_of(&doc);
        assert!(
            Arc::ptr_eq(&first, &again),
            "the same content key made its page again"
        );
        doc["items"]["screen"]["params"]["content"]["ground"]["params"]["paint"]["fill"]["role"] =
            json!("ink");
        let changed = page_of(&doc);
        assert!(
            !Arc::ptr_eq(&first, &changed),
            "a changed content key kept the old page"
        );
        assert_ne!(
            first.table, changed.table,
            "the new page holds the old content"
        );
    }
}
