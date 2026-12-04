use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use deep_canvas_popup::dieline::{self, bounds, Layout, Options, Picture, MM_PER_INCH};
use deep_canvas_popup::fold::{on_pages, pages};
use deep_canvas_popup::model::{book, Book};
use deep_dieline_reader::Sheet;
use serde_json::{json, Value};

use super::{temp_of, Job};
use crate::geometry_audit::{audit_document, Audit, GEOMETRY_AUDIT};
use crate::hub::Hub;

const REFOLDED_AT: [f64; 5] = [0.0, 45.0, 90.0, 135.0, 180.0];
const SAME_MM: f64 = 0.01;
const SWING_SAMPLES: u64 = 19;
const PAPER_M: f64 = 0.0001;

struct Art {
    png: Vec<u8>,
    packed: Vec<u8>,
    pixels: [u32; 2],
    past: [f64; 2],
    dpi: f64,
}

fn folds_flat(doc: &Value, read: &Book) -> Result<(), Value> {
    let spreads: Vec<&str> = read.spreads.iter().map(|f| f.spread.id.as_str()).collect();
    let cards = read
        .spreads
        .iter()
        .flat_map(|f| f.cards.iter().map(|c| c.flat.id.as_str()));
    let floating: Vec<&str> = spreads.iter().copied().chain(cards).collect();
    let sweeps: serde_json::Map<String, Value> = spreads
        .iter()
        .map(|s| (s.to_string(), json!(SWING_SAMPLES)))
        .collect();
    let input = json!({"kind": GEOMETRY_AUDIT, "scope": "scene", "states": ["sweeps"], "sweeps": sweeps,
        "tolerance": {"sunk": PAPER_M, "touch": PAPER_M, "land": PAPER_M}, "support": {"floating": floating}});
    let run = audit_document(&Audit {
        doc: doc.clone(),
        input: &input,
        approved: &BTreeSet::new(),
        samples_only: false,
        overlaps_only: false,
        assemblies_at_rest: false,
        support: None,
    });
    if run.issues.is_empty() && run.refused.is_empty() && run.not_run.is_empty() {
        return Ok(());
    }
    Err(
        json!({"code": "fold_check_failed", "issues": run.issues, "refused": run.refused, "not_run": run.not_run,
        "why": "a dieline is exported only for spreads whose fold check passes over the whole swing"}),
    )
}

fn art_of(evidence: &Path, read: &Book, options: &Options) -> Result<BTreeMap<String, Art>, Value> {
    let mut out = BTreeMap::new();
    for card in read.spreads.iter().flat_map(|f| &f.cards) {
        let (id, Some(sha)) = (&card.flat.id, &card.front) else {
            continue;
        };
        let bytes = crate::evidence::read(evidence, sha)
            .ok_or_else(|| json!({"code": "asset_missing", "card": id, "sha256": sha}))?;
        let given = deep_pixels::load_from_memory(&bytes)
            .map_err(|e| json!({"code": "asset_unreadable", "card": id, "sha256": sha, "why": e.to_string()}))?
            .to_rgb8();
        let [x0, y0, x1, y1] = bounds(&card.flat.outline);
        let (wide, high) = (f64::from(given.width()), f64::from(given.height()));
        let dpi = (wide * MM_PER_INCH / (x1 - x0)).min(high * MM_PER_INCH / (y1 - y0));
        if dpi < options.dpi - 1e-9 {
            return Err(
                json!({"code": "art_below_dpi", "card": id, "dpi": dpi, "floor": options.dpi,
                "why": format!("the art of {id} is {dpi:.1} dpi at the card's {:.1} × {:.1} mm, under {} dpi", x1 - x0, y1 - y0, options.dpi)}),
            );
        }
        let more = [
            (options.bleed * wide / (x1 - x0)).ceil() as u32,
            (options.bleed * high / (y1 - y0)).ceil() as u32,
        ];
        let pixels = [given.width() + 2 * more[0], given.height() + 2 * more[1]];
        let mut rgb = Vec::with_capacity(pixels[0] as usize * pixels[1] as usize * 3);
        for y in 0..pixels[1] {
            let from_y = y.saturating_sub(more[1]).min(given.height() - 1);
            for x in 0..pixels[0] {
                let from_x = x.saturating_sub(more[0]).min(given.width() - 1);
                rgb.extend_from_slice(&given.get_pixel(from_x, from_y).0);
            }
        }
        let (png, packed) = if options.svg {
            let mut png = Vec::new();
            deep_pixels::ImageEncoder::write_image(
                deep_pixels::codecs::png::PngEncoder::new(&mut png),
                &rgb,
                pixels[0],
                pixels[1],
                deep_pixels::ExtendedColorType::Rgb8,
            )
            .map_err(|e| json!({"code": "art_unwritable", "card": id, "why": e.to_string()}))?;
            (png, Vec::new())
        } else {
            let packed = super::pdf::idat(&rgb, pixels)
                .map_err(|why| json!({"code": "art_unwritable", "card": id, "why": why}))?;
            (Vec::new(), packed)
        };
        let past = [
            f64::from(more[0]) * (x1 - x0) / wide,
            f64::from(more[1]) * (y1 - y0) / high,
        ];
        out.insert(
            id.clone(),
            Art {
                png,
                packed,
                pixels,
                past,
                dpi,
            },
        );
    }
    Ok(out)
}

fn apart(a: [f64; 3], b: [f64; 3]) -> f64 {
    deep_canvas::ops::sqrt((0..3).map(|k| (a[k] - b[k]) * (a[k] - b[k])).sum())
}

fn held_to_the_document(read: &Book, sheets: &[Sheet]) -> Result<(), Vec<String>> {
    let mut pieces = Vec::new();
    for (k, sheet) in sheets.iter().enumerate() {
        pieces.extend(deep_dieline_reader::pieces(sheet, k + 1)?);
    }
    let mut problems = Vec::new();
    let cards: Vec<(usize, usize)> = read
        .spreads
        .iter()
        .enumerate()
        .flat_map(|(s, f)| (0..f.cards.len()).map(move |c| (s, c)))
        .collect();
    for (s, c) in &cards {
        let id = &read.spreads[*s].cards[*c].flat.id;
        let times = pieces.iter().filter(|p| p.name == *id).count();
        if times != 1 {
            problems.push(format!(
                "card {id}: the sheets hold it {times} times, not once"
            ));
        }
    }
    if pieces.len() != cards.len() {
        problems.push(format!(
            "the sheets hold {} pieces, and the document {} cards",
            pieces.len(),
            cards.len()
        ));
    }
    let refolded = match deep_dieline_reader::refold(&pieces) {
        Ok(r) => r,
        Err(more) => {
            problems.extend(more);
            return Err(problems);
        }
    };
    for (s, c) in &cards {
        let folded = &read.spreads[*s];
        let card = &folded.cards[*c].flat;
        let Some(sheet) = refolded.iter().find(|r| r.name == card.id) else {
            continue;
        };
        for (k, corner) in card.outline.iter().enumerate() {
            let off = sheet
                .corners
                .iter()
                .map(|p| (p[0] - corner[0]).hypot(p[1] - corner[1]))
                .fold(f64::INFINITY, f64::min);
            if off > SAME_MM {
                problems.push(format!("piece {}: laid by its labels, its cut outline is {off:.3} mm from the card's corner {k} at 1:1", card.id));
                break;
            }
        }
        for angle in REFOLDED_AT {
            let stood = pages::<f64>(angle);
            let from_sheet: Vec<[f64; 3]> = sheet
                .corners
                .iter()
                .map(|p| {
                    let reach = sheet.reach(*p, angle);
                    on_pages(&stood, [reach[0], reach[1]], reach[2])
                })
                .collect();
            let worst = folded
                .corners(*c, angle)
                .into_iter()
                .map(|corner| {
                    from_sheet
                        .iter()
                        .map(|p| apart(*p, corner))
                        .fold(f64::INFINITY, f64::min)
                })
                .fold(0.0, f64::max);
            if worst > SAME_MM {
                problems.push(format!("card {}: at {angle}° the document poses a corner {worst:.3} mm from where its sheet refolds", card.id));
            }
        }
    }
    if problems.is_empty() {
        Ok(())
    } else {
        Err(problems)
    }
}

fn picture_of<'a>(art: &'a BTreeMap<String, Art>) -> impl Fn(&str) -> Option<Picture<'a>> + 'a {
    move |card| {
        art.get(card).map(|a| Picture {
            png: &a.png,
            packed: &a.packed,
            pixels: a.pixels,
            past: a.past,
        })
    }
}

fn written(
    temp: &Path,
    layout: &Layout,
    options: &Options,
    art: &BTreeMap<String, Art>,
) -> std::io::Result<Vec<PathBuf>> {
    let picture = picture_of(art);
    if !options.svg {
        std::fs::write(temp, dieline::pdf(layout, options, &picture))?;
        return Ok(vec![temp.to_path_buf()]);
    }
    std::fs::create_dir_all(temp)?;
    let mut files = Vec::new();
    for sheet in 0..layout.sheets {
        let file = temp.join(format!("sheet-{:03}.svg", sheet + 1));
        std::fs::write(&file, dieline::sheet_svg(layout, sheet, options, &picture))?;
        files.push(file);
    }
    let order = temp.join("sheet-order.svg");
    std::fs::write(&order, dieline::order_svg(layout, options))?;
    files.push(order);
    Ok(files)
}

fn read_back(files: &[PathBuf], svg: bool) -> Result<Vec<Sheet>, String> {
    if !svg {
        let bytes = std::fs::read(&files[0]).map_err(|e| e.to_string())?;
        return deep_dieline_reader::sheets_of_pdf(&bytes);
    }
    files
        .iter()
        .map(|file| {
            deep_dieline_reader::sheet_of_svg(
                &std::fs::read_to_string(file).map_err(|e| e.to_string())?,
            )
        })
        .collect()
}

impl Hub<'_> {
    pub(super) fn export_dieline(&mut self, job: &Job) -> Result<Value, Value> {
        let started = std::time::Instant::now();
        let doc = self
            .current(&job.doc)
            .map(|r| r.doc.clone())
            .ok_or_else(|| json!({"code": "no_revision"}))?;
        let options = dieline::options(&job.dieline)
            .map_err(|why| json!({"code": "bad_dieline", "why": why}))?;
        let read = book(&doc);
        if let Some(refused) = read.refused.first() {
            return Err(
                json!({"code": deep_canvas_popup::module::NO_CLOSED_FORM, "card": refused.card, "why": refused.why}),
            );
        }
        if read.spreads.iter().all(|f| f.cards.is_empty()) {
            return Err(
                json!({"code": "no_cards", "why": "a dieline lays out a spread's cards, and this document has none"}),
            );
        }
        folds_flat(&doc, &read)?;
        let art = art_of(&self.scenario.evidence, &read, &options)?;
        let layout = dieline::layout(&read, &options)?;
        let out = PathBuf::from(&job.out);
        let temp = temp_of(&out);
        let unwritable =
            |e: std::io::Error| json!({"code": "out_unwritable", "why": e.to_string()});
        let files = written(&temp, &layout, &options, &art).map_err(unwritable)?;
        let sheets = read_back(&files, options.svg)
            .map_err(|why| json!({"outcome": "blocked", "code": "fidelity_unread", "reader": deep_canvas_popup::module::READER, "why": why}))?;
        held_to_the_document(&read, &sheets)
            .map_err(|problems| json!({"code": "fidelity_failed", "reader": deep_canvas_popup::module::READER, "problems": problems}))?;
        if out.is_dir() {
            std::fs::remove_dir_all(&out).map_err(unwritable)?;
        }
        std::fs::rename(&temp, &out).map_err(unwritable)?;
        let on_sheet = |sheet: usize| -> Vec<Value> {
            layout
                .pieces
                .iter()
                .filter(|p| p.sheet == sheet)
                .map(|p| json!({"card": p.card.flat.id, "at": p.at(options.bleed), "rotation": if p.quarter { 90 } else { 0 }}))
                .collect()
        };
        let listed: Vec<Value> = read
            .spreads
            .iter()
            .flat_map(|f| &f.cards)
            .filter_map(|c| {
                art.get(&c.flat.id)
                    .map(|a| json!({"card": c.flat.id, "dpi": a.dpi}))
            })
            .collect();
        Ok(json!({
            "target": deep_canvas_popup::module::TARGET, "format": if options.svg { "svg" } else { "pdf" },
            "sheet": options.sheet, "margin": options.margin, "bleed": options.bleed, "dpi": options.dpi,
            "sheets": (0..layout.sheets).map(|k| json!({"pieces": on_sheet(k)})).collect::<Vec<_>>(),
            "order": layout.order, "art": listed,
            "fidelity": {"reader": deep_canvas_popup::module::READER, "angles": REFOLDED_AT, "within_mm": SAME_MM},
            "timing": {"wall": started.elapsed().as_secs_f64()},
        }))
    }
}
