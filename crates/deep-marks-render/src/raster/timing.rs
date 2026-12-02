use deep_canvas_marks::{data, scene, story};
use serde_json::{Map, Value};

pub(super) fn mix_ms(id: &str, item: &Value) -> Result<f64, scene::Refused> {
    let path = format!("items/{id}/params");
    let params = scene::object_or_empty(item.get("params"));
    let base = || data::base_rows(id, item, &Map::new(), &Default::default());
    let Some(compiled) = story::compiled(id, params, &path, base)? else {
        return Ok(0.0);
    };
    let at = story::at_of(params, &compiled.periods, &path)?;
    let start = std::time::Instant::now();
    std::hint::black_box(compiled.periods.at(&compiled.rows, at));
    Ok(start.elapsed().as_secs_f64() * 1e3)
}

pub fn rank_ms(doc: &Map<String, Value>) -> Result<f64, scene::Refused> {
    let mut total = 0.0;
    for (id, item) in scene::object_or_empty(doc.get("items")) {
        let path = format!("items/{id}/params");
        let params = scene::object_or_empty(item.get("params"));
        if item["kind"] != "marks@1" || !params.contains_key("transforms") {
            continue;
        }
        let list = story::listed(params, &path)?;
        if let [("periods", spec, at), ("standing", rank, rank_at), ..] = list.as_slice() {
            let rows = data::base_rows(
                id,
                item,
                scene::object_or_empty(doc.get("items")),
                &Default::default(),
            )?;
            let mut periods = story::Periods::compile(&rows, spec, at)?;
            let start = std::time::Instant::now();
            periods.rank(&rows, rank, rank_at)?;
            total += start.elapsed().as_secs_f64() * 1e3;
        }
    }
    Ok(total)
}
