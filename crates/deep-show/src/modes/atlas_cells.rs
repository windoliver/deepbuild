use std::sync::Arc;

use deep_canvas_marks::atlas::{is_atlas, AtlasCell};
use deep_images::{Key, Level, Store};
use serde_json::{json, Map, Value};

use super::ModeArgs;
use crate::hub::Hub;
use crate::query::{fitted, reply_room, Revision};

pub const MODE: &str = "atlas_cells";
const DOWN_COLUMNS: &str = "atlas_cells_down_columns";
const IGNORE_GAPS: &str = "atlas_cells_ignore_gaps";
const ONE_ROW_OFF: &str = "atlas_cells_one_row_off";
const NEXT_NONE: &str = "atlas_cells_next_none";
pub const PLANTED: [&str; 4] = [DOWN_COLUMNS, IGNORE_GAPS, ONE_ROW_OFF, NEXT_NONE];

const PER_ROW: u32 = 16;
const PER_SNAPSHOT: u32 = 256;
const SHORTER_SIDE_PX: u32 = 48;
const STRIP_PX: u32 = 16;
const GAP_PX: u32 = 8;
const CHECK_PX: u32 = 8;
const SIDE_MAX_PX: u32 = 8192;
const INDEX_TEXT_PX: u32 = 12;
const CHECKER_INK_SHARES: [u32; 2] = [8, 20];
const REPLY_FIELDS_ROOM: usize = 256;
const LABELS: &str = "atlas-cells";

type Rgb = [u8; 3];

struct Atlas {
    cell: AtlasCell,
    level: Arc<Level>,
}

struct Placed {
    source: [u32; 4],
    at: [u32; 2],
}

struct Page {
    width: usize,
    box_size: [u32; 2],
    times: u32,
    checker: [Rgb; 2],
}

impl Atlas {
    fn rect(&self, index: u32) -> Option<[u32; 4]> {
        let cell = AtlasCell {
            index: u64::from(index),
            ..self.cell
        };
        cell.rect(self.level.size).map(|r| r.map(|v| v as u32))
    }

    fn cells(&self) -> u32 {
        let (mut held, mut past) = (0, u32::MAX);
        while held < past {
            let middle = held + (past - held) / 2;
            if self.rect(middle).is_some() {
                held = middle + 1;
            } else {
                past = middle;
            }
        }
        held
    }

    fn per_row(&self, cells: u32) -> u32 {
        let top = self.rect(0).map(|r| r[1]);
        let next_row = (1..cells).find(|i| self.rect(*i).map(|r| r[1]) != top);
        next_row.unwrap_or(cells).max(1)
    }

    fn texel(&self, x: u32, y: u32) -> [u8; 4] {
        let at = (y as usize * self.level.size[0] as usize + x as usize) * 4;
        let texel = self.level.rgba.get(at..at + 4);
        texel.map_or([0; 4], |t| [t[0], t[1], t[2], t[3]])
    }

    fn is_clear(&self, [x, y, w, h]: [u32; 4]) -> bool {
        (y..y + h).all(|v| (x..x + w).all(|u| self.texel(u, v)[3] == 0))
    }

    fn draw_on(&self, rgba: &mut [u8], page: &Page, placed: &[Placed]) {
        for Placed { source, at } in placed {
            for v in 0..page.box_size[1] {
                for u in 0..page.box_size[0] {
                    let texel = self.texel(source[0] + u / page.times, source[1] + v / page.times);
                    let alpha = u32::from(texel[3]);
                    let under = page.checker[((u / CHECK_PX + v / CHECK_PX) % 2) as usize];
                    let px = ((at[1] + v) as usize * page.width + (at[0] + u) as usize) * 4;
                    let channels = rgba[px..px + 3].iter_mut().zip(texel).zip(under);
                    for ((out, over), under) in channels {
                        let mixed = u32::from(over) * alpha + u32::from(under) * (255 - alpha);
                        *out = ((mixed + 127) / 255) as u8;
                    }
                }
            }
        }
    }
}

fn pair(value: Option<&Value>) -> Option<[f64; 2]> {
    let pair = value?.as_array().filter(|pair| pair.len() == 2)?;
    Some([pair[0].as_f64()?, pair[1].as_f64()?])
}

fn refused(code: &str, named: Value) -> Value {
    let mut reply = json!({"outcome": "refused", "code": code, "mode": MODE,
                           "snapshots": [], "drawn": []});
    if let (Some(reply), Some(named)) = (reply.as_object_mut(), named.as_object()) {
        reply.extend(named.clone());
    }
    reply
}

fn index_label(index: u32, [x, y]: [u32; 2], width: u32) -> (String, Value) {
    let id = format!("cell.{index:07}");
    let label = json!({"id": id, "kind": "text@1", "layer": LABELS, "name": format!("Cell {index}"),
        "order": format!("a{index:07}"),
        "params": {"text": index.to_string(), "name": true, "font": "body", "size": INDEX_TEXT_PX,
                   "box": {"w": width, "h": STRIP_PX}, "autosize": "none",
                   "align": "center", "valign": "middle"},
        "at": {"pos": [x, y, 0]}});
    (id, label)
}

impl Hub<'_> {
    fn atlas_of(&self, id: &str, revision: &Revision) -> Result<Atlas, Value> {
        let not_a_tile_set = || refused("not_an_atlas_tile_set", json!({"item": id}));
        let item = revision.drawn.get("items").and_then(|items| items.get(id));
        let params = item
            .filter(|item| item["kind"] == "marks@1")
            .and_then(|item| item["params"].as_object())
            .filter(|params| is_atlas(params))
            .ok_or_else(not_a_tile_set)?;
        let atlas = &params["atlas"];
        let cell = pair(atlas.get("cell")).ok_or_else(not_a_tile_set)?;
        let ignores_gaps = self.scenario.module_planted.as_deref() == Some(IGNORE_GAPS);
        let gap = |name: &str| match atlas.get(name) {
            Some(given) if !ignores_gaps => pair(Some(given)).ok_or_else(not_a_tile_set),
            _ => Ok([0.0; 2]),
        };
        let (margin, separation) = (gap("margin")?, gap("separation")?);
        let path = format!("items/{id}/params/atlas/asset");
        let unread = |code: &str| refused(code, json!({"item": id, "path": path}));
        let asset = atlas["asset"].as_str().unwrap_or_default();
        let hash = deep_images::hash_of(&asset.to_ascii_lowercase())
            .ok_or_else(|| unread("asset_missing"))?;
        let store = Arc::new(Store::split(&self.scenario.evidence));
        let images = deep_images::shared();
        let [w, h] = images.size(&store, &hash).map_err(|r| unread(r.code))?;
        let whole = Key {
            hash,
            crop: [0, 0, w, h],
            flip: 0,
            level: 0,
            frame: 0,
        };
        let level = images.wait(&store, whole).map_err(|r| unread(r.code))?;
        let cell = AtlasCell {
            index: 0,
            cell,
            margin,
            separation,
            flip: 0,
            hit: None,
            cut: None,
        };
        Ok(Atlas { cell, level })
    }

    pub(super) fn atlas_cells(
        &mut self,
        args: &ModeArgs,
        revision: &Revision,
        reply: &mut Value,
    ) -> Result<Vec<Value>, Value> {
        let id = args.item.as_deref().unwrap_or_default();
        let atlas = self.atlas_of(id, revision)?;
        let (cells, from) = (atlas.cells(), args.from);
        let out_of_range = |path: String| {
            let named = json!({"path": path, "item": id, "from": from, "cells": cells});
            refused("out_of_range", named)
        };
        let Some([_, _, cell_w, cell_h]) = atlas.rect(from).filter(|_| from < cells) else {
            return Err(out_of_range("from".into()));
        };
        let times = SHORTER_SIDE_PX.div_ceil(cell_w.min(cell_h).max(1));
        let box_size = [cell_w * times, cell_h * times];
        let pitch = [box_size[0] + GAP_PX, box_size[1] + STRIP_PX + GAP_PX];
        let rows_that_fit = (SIDE_MAX_PX - GAP_PX) / pitch[1];
        let most = (cells - from)
            .min(PER_SNAPSHOT)
            .min(PER_ROW * rows_that_fit);
        if most == 0 || GAP_PX + most.min(PER_ROW) * pitch[0] > SIDE_MAX_PX {
            return Err(out_of_range(format!("items/{id}/params/atlas/cell")));
        }
        let planted = self.scenario.module_planted.clone();
        let read_as = |index: u32| match planted.as_deref() {
            Some(DOWN_COLUMNS) => {
                let per_row = atlas.per_row(cells);
                let down = cells.div_ceil(per_row);
                index % down * per_row + index / down
            }
            Some(ONE_ROW_OFF) => (index + atlas.per_row(cells)) % cells,
            _ => index,
        };
        let mut placed = Vec::new();
        let mut rows = Vec::new();
        for k in 0..most {
            let Some(source) = atlas.rect(read_as(from + k)) else {
                break;
            };
            let at = [
                GAP_PX + k % PER_ROW * pitch[0],
                GAP_PX + k / PER_ROW * pitch[1],
            ];
            rows.push(json!({"index": from + k, "name": null,
                             "box": [at[0], at[1], box_size[0], box_size[1]],
                             "atlas_rect": source, "empty": atlas.is_clear(source)}));
            placed.push(Placed { source, at });
        }
        let room = reply_room(reply).saturating_sub(REPLY_FIELDS_ROOM);
        let (rows, _) = fitted(&rows, 0, room);
        placed.truncate(rows.len());
        let shown = rows.len() as u32;
        let size = [
            GAP_PX + shown.min(PER_ROW) * pitch[0],
            GAP_PX + shown.div_ceil(PER_ROW) * pitch[1],
        ];
        let role = |name: &str, absent: Rgb| self.look.light.get(name).copied().unwrap_or(absent);
        let (ground, ink) = (role("ground", [255; 3]), role("ink", [0x1f, 0x23, 0x28]));
        let checker = CHECKER_INK_SHARES.map(|share| {
            [0, 1, 2].map(|c| {
                let mixed = u32::from(ground[c]) * (100 - share) + u32::from(ink[c]) * share;
                ((mixed + 50) / 100) as u8
            })
        });
        let page = Page {
            width: size[0] as usize,
            box_size,
            times,
            checker,
        };
        let labels: Map<String, Value> = (from..from + shown)
            .zip(&placed)
            .map(|(index, p)| index_label(index, [p.at[0], p.at[1] + box_size[1]], box_size[0]))
            .collect();
        let view = json!({"format": 1, "id": LABELS, "profile": "figure", "title": "Atlas cells",
            "description": "Each atlas cell's index under its box: a diagnostic view.",
            "size": size, "items": labels,
            "layers": {(LABELS): {"writer": LABELS, "title": "Cell indices", "order": "a0"}}});
        let unfit = |code: &str, path: &str| refused(code, json!({"item": id, "path": path}));
        let session = self.evaluated(&view, 0);
        let painted = crate::frames::drawing_of(&self.sched, &session)
            .ok_or_else(|| unfit("unsupported_platform", "snapshots"))?;
        let size = size.map(|side| side as u16);
        let (mut rgba, ..) = self
            .canonical_rgba(&painted, Some(size), true)
            .map_err(|u| unfit(u.code, &u.path))?;
        atlas.draw_on(&mut rgba, &page, &placed);
        let sha = self
            .put_png(rgba, size)
            .map_err(|u| unfit(u.code, &u.path))?;
        self.display_only.insert(sha.clone());
        reply["snapshots"] =
            json!([{"sha256": sha, "w": size[0], "h": size[1], "display_only": true}]);
        reply["cells"] = json!(cells);
        let next = Some(from + shown).filter(|next| *next < cells);
        reply["next"] = match planted.as_deref() {
            Some(NEXT_NONE) => Value::Null,
            _ => json!(next),
        };
        Ok(rows)
    }
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use super::*;

    const DOC: &str = "01JB2390U00000000000000001";

    fn evidence_for(test: &str) -> PathBuf {
        std::env::temp_dir().join(format!("deep-2390-{test}-{}", std::process::id()))
    }

    fn clear_atlas(evidence: &Path, [width, height]: [u32; 2]) -> String {
        let mut png = Vec::new();
        deep_pixels::RgbaImage::new(width, height)
            .write_to(
                &mut std::io::Cursor::new(&mut png),
                deep_pixels::ImageFormat::Png,
            )
            .expect("a png");
        crate::evidence::put(evidence, &png).expect("the atlas is stored")
    }

    fn film(asset: &str, sets: &[(&str, [u32; 2])]) -> Value {
        let one = |bytes: &[u8], dtype: &str| json!({"dtype": dtype, "len": 1, "data": deep_canvas::base64::encode(bytes)});
        let mut items = Map::new();
        items.insert(
            "cam".into(),
            json!({"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
            "params": {"projection": "orthographic", "target": [32, 16, 0], "view_width": 64}}),
        );
        for (k, (id, cell)) in sets.iter().enumerate() {
            items.insert(id.to_string(), json!({"id": id, "kind": "marks@1", "name": id, "order": format!("a{}", k + 1),
                "params": {"mark": "image", "n": 1, "place": "free",
                    "atlas": {"asset": asset, "cell": cell, "padding": 1},
                    "grid": {"shape": "square", "cell": [16, 16]},
                    "columns": {"x": one(&32f32.to_le_bytes(), "f32"), "y": one(&16f32.to_le_bytes(), "f32"),
                                "tile": one(&0u16.to_le_bytes(), "u16")}}}));
        }
        json!({"format": 1, "id": "cells", "profile": "film", "title": "Cells",
            "description": "A document of atlas tile sets for the atlas cells mode's tests.",
            "size": [64, 32], "seed": 2390, "camera": "cam",
            "transport": {"span": "4s", "frame_rate": [60, 1]}, "items": items,
            "assets": {"atlas": {"sha256": asset, "license": {"id": "CC0-1.0",
                "terms": "Public domain dedication.", "shareable": true,
                "credit": "Test fixture made by deep-show's atlas cells tests."}}}})
    }

    fn cells_of(item: &str, from: u32) -> Value {
        json!({"call": "deep_show", "session": "s", "doc": DOC, "mode": MODE, "item": item,
               "from": from, "include": ["issues", "pixels"]})
    }

    fn replies(evidence: &Path, document: Value, asks: Vec<Value>) -> Vec<Value> {
        let full = crate::BuildSet::Full;
        let sealed = crate::assemble(full, crate::modules(full))
            .seal()
            .expect("the shipped set seals");
        let startup = crate::tests::startup_of(sealed);
        let mut calls = vec![json!({"call": "deep_show", "session": "s", "doc": DOC,
            "document": document, "include": ["issues", "pixels"]})];
        calls.extend(asks);
        let scenario = json!({"evidence": evidence.to_string_lossy(),
            "sessions": {"s": {"thread": "t", "name": "Agent: t", "process": {"pid": 4100, "start": 1000}}},
            "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
            "panels": {"p1": {"rect": [0, 0, 800, 600]}}, "docs": {(DOC): {"panel": "p1"}},
            "calls": calls});
        let out = crate::answer("run", &startup, &scenario.to_string());
        assert_eq!(out["ok"], true, "{out}");
        assert_eq!(out["replies"][0]["outcome"], "presented", "{out}");
        out["replies"].as_array().expect("replies").clone()
    }

    fn boxes(reply: &Value) -> Vec<[u32; 4]> {
        let rows = reply["drawn"].as_array().expect("drawn");
        let side = |row: &Value, k: usize| row["box"][k].as_u64().expect("a box") as u32;
        rows.iter()
            .map(|row| [0, 1, 2, 3].map(|k| side(row, k)))
            .collect()
    }

    #[test]
    fn a_clear_cell_shows_a_two_shade_checker_and_its_index_in_ink_under_it_and_no_status_color() {
        let evidence = evidence_for("checker");
        let asset = clear_atlas(&evidence, [16, 8]);
        let out = replies(
            &evidence,
            film(&asset, &[("tiles", [8, 8])]),
            vec![cells_of("tiles", 0)],
        );
        let reply = &out[1];
        assert_eq!(reply["drawn"][0]["empty"], true, "{reply}");
        let sha = reply["snapshots"][0]["sha256"]
            .as_str()
            .expect("a snapshot");
        let png = crate::evidence::read(&evidence, sha).expect("the snapshot is kept");
        let picture = deep_pixels::load_from_memory(&png)
            .expect("a png")
            .to_rgba8();
        let _ = std::fs::remove_dir_all(&evidence);
        let look = crate::hub::shipped_look();
        let (ground, ink) = (look.light["ground"], look.light["ink"]);
        let at = |x: u32, y: u32| {
            let pixel = picture.get_pixel(x, y).0;
            assert_eq!(pixel[3], 255, "the snapshot is opaque at ({x}, {y})");
            [pixel[0], pixel[1], pixel[2]]
        };
        let apart = |a: Rgb, b: Rgb| (0..3).map(|c| a[c].abs_diff(b[c]) as u32).sum::<u32>();
        let [x, y, w, h] = boxes(reply)[0];
        let shades = [at(x, y), at(x + CHECK_PX, y)];
        assert_ne!(shades[0], shades[1], "two shades");
        for shade in shades {
            assert!(
                apart(shade, ground) > 0 && apart(shade, ground) < apart(shade, ink),
                "{shade:?} is a light mix of {ground:?} and {ink:?}"
            );
            let between = (0..3)
                .all(|c| shade[c] >= ground[c].min(ink[c]) && shade[c] <= ground[c].max(ink[c]));
            assert!(between, "{shade:?} lies between {ground:?} and {ink:?}");
        }
        for v in 0..h {
            for u in 0..w {
                let square = ((u / CHECK_PX + v / CHECK_PX) % 2) as usize;
                assert_eq!(
                    at(x + u, y + v),
                    shades[square],
                    "the checker at ({u}, {v}) of the box"
                );
            }
        }
        let strip = (y + h..y + h + STRIP_PX).flat_map(|v| (x..x + w).map(move |u| (u, v)));
        let inked = strip
            .filter(|(u, v)| apart(at(*u, *v), ink) < apart(at(*u, *v), ground))
            .count();
        assert!(
            inked > 0,
            "the index is set in ink in the strip under the box"
        );
        let statuses = look.status.expect("the clean look has a status map").colors;
        for (u, v, pixel) in picture.enumerate_pixels() {
            let color = [pixel.0[0], pixel.0[1], pixel.0[2]];
            let status = statuses.iter().find(|(_, status)| **status == color);
            assert!(
                status.is_none(),
                "({u}, {v}) is drawn in the status color {status:?}"
            );
        }
    }

    #[test]
    fn a_cell_is_drawn_at_the_smallest_whole_multiple_whose_shorter_side_reaches_48_px() {
        let evidence = evidence_for("multiples");
        let asset = clear_atlas(&evidence, [64, 64]);
        let sets = [
            ("tall", [8, 20]),
            ("wide", [20, 8]),
            ("mid", [30, 30]),
            ("large", [64, 64]),
        ];
        let asks = vec![
            cells_of("tall", 0),
            cells_of("wide", 0),
            cells_of("mid", 0),
            cells_of("large", 0),
            cells_of("tall", 20),
        ];
        let out = replies(&evidence, film(&asset, &sets), asks);
        let _ = std::fs::remove_dir_all(&evidence);
        let size = |reply: &Value| boxes(reply)[0][2..].to_vec();
        assert_eq!(size(&out[1]), [48, 120], "{}", out[1]);
        assert_eq!(size(&out[2]), [120, 48], "{}", out[2]);
        assert_eq!(size(&out[3]), [60, 60], "{}", out[3]);
        assert_eq!(size(&out[4]), [64, 64], "{}", out[4]);
        let (first, later) = (&out[1], &out[5]);
        assert_eq!(
            [&first["cells"], &first["next"]],
            [&json!(24), &Value::Null],
            "{first}"
        );
        let listed: Vec<&Value> = later["drawn"]
            .as_array()
            .expect("drawn")
            .iter()
            .map(|row| &row["index"])
            .collect();
        assert_eq!(
            listed,
            [&json!(20), &json!(21), &json!(22), &json!(23)],
            "{later}"
        );
        assert_eq!(
            later["drawn"][0]["atlas_rect"],
            json!([32, 40, 8, 20]),
            "{later}"
        );
        assert_eq!(
            boxes(later)[0],
            boxes(first)[0],
            "a page starts where the first one does"
        );
        assert_eq!(
            [&later["cells"], &later["next"]],
            [&json!(24), &Value::Null],
            "{later}"
        );
    }

    #[test]
    fn an_item_that_is_no_tile_set_is_refused_by_name_and_the_mode_mints_no_revision() {
        let evidence = evidence_for("refusals");
        let asset = clear_atlas(&evidence, [16, 8]);
        let asks = vec![
            cells_of("ghost", 0),
            cells_of("cam", 0),
            cells_of("tiles", 0),
            cells_of("tiles", 0),
        ];
        let out = replies(&evidence, film(&asset, &[("tiles", [8, 8])]), asks);
        let _ = std::fs::remove_dir_all(&evidence);
        for (reply, item) in [(&out[1], "ghost"), (&out[2], "cam")] {
            assert_eq!(
                [&reply["outcome"], &reply["item"]],
                [&json!("refused"), &json!(item)],
                "{reply}"
            );
            assert_eq!(
                [&reply["snapshots"], &reply["drawn"]],
                [&json!([]), &json!([])],
                "{reply}"
            );
        }
        for reply in [&out[3], &out[4]] {
            assert_eq!(
                [&reply["outcome"], &reply["rev"]],
                [&json!("presented"), &out[0]["rev"]],
                "{reply}"
            );
            assert_eq!(
                [
                    &reply["display_only"],
                    &reply["snapshots"][0]["display_only"]
                ],
                [&json!(true), &json!(true)],
                "{reply}"
            );
        }
        assert_eq!(
            out[3]["snapshots"][0]["sha256"], out[4]["snapshots"][0]["sha256"],
            "the same picture twice"
        );
    }

    #[test]
    fn cells_too_large_for_one_snapshot_come_a_row_at_a_time_or_are_refused() {
        let evidence = evidence_for("large");
        let tall = clear_atlas(&evidence, [816, 4069]);
        let out = replies(
            &evidence,
            film(&tall, &[("tiles", [48, 4069])]),
            vec![cells_of("tiles", 0)],
        );
        let page = &out[1];
        assert_eq!(
            [&page["cells"], &page["next"]],
            [&json!(17), &json!(16)],
            "{page}"
        );
        assert_eq!(boxes(page).len(), 16, "{page}");
        assert_eq!(
            page["snapshots"][0]["h"],
            json!(GAP_PX + 4069 + STRIP_PX + GAP_PX),
            "{page}"
        );
        let wide = clear_atlas(&evidence, [3000, 16]);
        let out = replies(
            &evidence,
            film(&wide, &[("tiles", [600, 16])]),
            vec![cells_of("tiles", 0)],
        );
        let _ = std::fs::remove_dir_all(&evidence);
        let refusal = &out[1];
        assert_eq!(
            [&refusal["outcome"], &refusal["code"]],
            [&json!("refused"), &json!("out_of_range")],
            "{refusal}"
        );
        assert_eq!(
            [&refusal["item"], &refusal["path"]],
            [&json!("tiles"), &json!("items/tiles/params/atlas/cell")],
            "{refusal}"
        );
    }

    #[test]
    fn a_search_for_tile_finds_the_guide_that_lists_the_mode() {
        let evidence = evidence_for("guide");
        let asset = clear_atlas(&evidence, [16, 8]);
        let asks = vec![
            json!({"call": "deep_kinds", "op": "search", "query": "tile"}),
            json!({"call": "deep_kinds", "op": "read", "guide": "tiles"}),
        ];
        let out = replies(&evidence, film(&asset, &[("tiles", [8, 8])]), asks);
        let _ = std::fs::remove_dir_all(&evidence);
        let hits = out[1]["hits"].as_array().expect("hits");
        let guide = hits.iter().find(|hit| hit["kind"] == "guide");
        assert_eq!(
            guide.map(|hit| &hit["name"]),
            Some(&json!("tiles")),
            "{}",
            out[1]
        );
        let text = out[2]["text"].as_str().expect("the guide's text");
        assert!(text.contains(MODE) && text.contains("`from`"), "{text}");
    }
}
