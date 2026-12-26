use deep_canvas_geo::map::{is_map, placement};

use super::*;

#[derive(Clone, Debug, PartialEq)]
pub struct Surveyed {
    pub lon: f64,
    pub lat: f64,
    pub elevation_m: f64,
    pub gradient: [f64; 2],
    pub exaggerate: f64,
}

fn plated(items: &Map<String, Value>) -> Vec<(&str, String)> {
    let maps = items.iter().filter(|(_, item)| is_map(item));
    maps.filter_map(
        |(id, item)| match placement(item.pointer("/params/placement"))? {
            Placement::Plate { plate, .. } => Some((id.as_str(), plate)),
            _ => None,
        },
    )
    .collect()
}

pub fn surveys(doc: &Value) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(|items| !plated(items).is_empty())
}

pub fn surveyed(doc: &Value, item: &str, t: i64, point: Vec3) -> Option<Result<Surveyed, String>> {
    let items = doc.get("items").and_then(Value::as_object)?;
    let maps = plated(items);
    let (first, on) = maps.first()?;
    let own = items.get(item).and_then(|i| geo::map_of(i, items));
    let Some((map, plate)) = maps.iter().find(|(m, p)| p == item || own == Some(*m)) else {
        return Some(Err(format!(
            "`{item}` is off the plate `{on}` the map `{first}` is placed on, so it reads no place, height, slope or aspect"
        )));
    };
    let read = grounded(doc, map, t, |ground, _| {
        let Lift::Plate(heights, by) = &ground.lift else {
            return None;
        };
        let local = apply(&crate::cut::inverse(&ground.model), point);
        let (x, z) = (local[0], local[2]);
        let off = |what: &str| {
            Err(format!("`{item}` at ({x:.1}, {z:.1}) on the plate `{plate}` is {what}, so it reads no number"))
        };
        let Some(h) = heights.height(x, z) else {
            return Some(off("outside its height samples"));
        };
        let Some([lon, lat]) = ground.flat.projection.inverse([x, z]) else {
            return Some(off("outside the map's projection"));
        };
        let s = ground.step;
        let rate = |dx: f64, dz: f64| match (
            heights.height(x + dx, z + dz),
            heights.height(x - dx, z - dz),
        ) {
            (Some(ahead), Some(behind)) => (ahead - behind) / (2.0 * s),
            (Some(ahead), None) => (ahead - h) / s,
            (None, Some(behind)) => (h - behind) / s,
            (None, None) => 0.0,
        };
        let m = 1000.0 * RADIUS_KM / ground.flat.projection.unit;
        let gradient = [rate(s, 0.0) / m, -rate(0.0, s) / m];
        Some(Ok(Surveyed {
            lon,
            lat,
            elevation_m: h,
            gradient,
            exaggerate: *by,
        }))
    });
    Some(read.unwrap_or_else(|| {
        Err(format!("the map `{map}` on the plate `{plate}` can't be read at this time, so `{item}` reads no number"))
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::measure::{Point, Tool, DOCUMENT_UNITS, RISE_KEEPS, SLOPE_KEEPS};

    const CENTER: [f64; 2] = [110.0, 35.25];

    fn map(kind: &str, per_km: f64, size: f64, spacing: f64, height: &str) -> Value {
        let mut items = json!({
            "ground": {"kind": "plate@1", "params": {"terrain": {"height": height, "size": [size, size],
                "spacing": spacing, "tile": 500, "lod_levels": 1}}},
            "map": {"kind": "projection@1", "params": {"kind": kind, "center": CENTER, "parallels": [25, 47],
                "scale": per_km, "placement": {"plate": {"plate": "ground", "scale": per_km, "exaggerate": 3}}}},
            "block": {"kind": "slab@1", "role": "part", "params": {"size": [300, 100, 300]}, "at": {"pos": [1300, 0, 0]}},
        });
        for (k, (id, item)) in items.as_object_mut().unwrap().iter_mut().enumerate() {
            item["id"] = json!(id);
            item["order"] = json!(format!("a{k}"));
        }
        json!({"format": 1, "profile": "scene", "size": [900, 900], "items": items})
    }

    fn at(doc: &Value, item: &str, point: Vec3) -> Point {
        let p = Point {
            item: item.into(),
            point,
            geo: None,
        };
        crate::measure::surveyed(doc, 0, p)
    }

    fn reading(tool: &Tool, planted: Option<&str>) -> Value {
        tool.reading(planted).unwrap()
    }

    #[test]
    fn picks_on_a_plate_read_great_circle_km_through_the_inverse() {
        for kind in ["albers", "mercator"] {
            let doc = map(kind, 10.0, 6400.0, 800.0, "0");
            let p = Projection::named(kind, CENTER, [25.0, 47.0], 10.0)
                .unwrap()
                .unwrap();
            let mut tool = Tool::default();
            for lon in [108.0, 112.0] {
                let [x, z] = p.forward(lon, 34.0).unwrap();
                tool.put(at(&doc, "ground", [x, 0.0, z]));
            }
            let km = reading(&tool, None)["km"].as_f64().unwrap();
            assert!((km - 368.7).abs() <= 0.1, "{kind}: {km}");
            let drawn = reading(&tool, Some(DOCUMENT_UNITS))["km"].as_f64().unwrap();
            assert!((drawn - 368.7).abs() > 0.1, "{kind}: {drawn}");
        }
    }

    #[test]
    fn a_rise_reads_the_plates_own_metres_with_exaggeration_undone() {
        let doc = map(
            "albers",
            10.0,
            6400.0,
            800.0,
            "300 * min(1, max(0, (position.x + 800) / 1600))",
        );
        let mut tool = Tool::default();
        tool.put(at(&doc, "ground", [-2000.0, 0.0, 600.0]));
        tool.put(at(&doc, "ground", [2000.0, 2700.0, -600.0]));
        let rise = |planted| reading(&tool, planted)["rise_m"].as_f64().unwrap();
        assert!((rise(None) - 300.0).abs() <= 1e-6, "{}", rise(None));
        assert!((rise(Some(RISE_KEEPS)) - 900.0).abs() <= 1e-6);
    }

    #[test]
    fn a_hover_on_a_cone_reads_its_real_slope_and_aspect_and_off_the_plate_why() {
        let k = deep_canvas::ops::tan(ops::rad(30.0));
        let doc = map(
            "albers",
            1000.0,
            2000.0,
            5.0,
            &format!("{k} * max(0, 800 - length(position))"),
        );
        let mut tool = Tool::default();
        for aspect in [0.0, 45.0, 90.0, 135.0, 180.0, 225.0, 270.0, 315.0] {
            let a = ops::rad(aspect);
            tool.hover = Some(at(
                &doc,
                "ground",
                [400.0 * ops::sin(a), 0.0, -400.0 * ops::cos(a)],
            ));
            let geo = &reading(&tool, None)["geo"];
            let slope = geo["slope_deg"].as_f64().unwrap();
            let facing = geo["aspect_deg"].as_f64().unwrap();
            assert!((slope - 30.0).abs() <= 0.1, "{aspect}: {slope}");
            assert!(
                ((facing - aspect + 540.0) % 360.0 - 180.0).abs() <= 1.0,
                "{aspect}: {facing}"
            );
            assert!(
                (geo["elevation_m"].as_f64().unwrap() - 400.0 * k).abs() < 0.5,
                "{geo}"
            );
            let drawn = reading(&tool, Some(SLOPE_KEEPS))["geo"]["slope_deg"]
                .as_f64()
                .unwrap();
            assert!((drawn - 60.0).abs() <= 0.1, "{aspect}: {drawn}");
        }
        for (item, point) in [
            ("block", [1300.0, 100.0, 0.0]),
            ("ground", [1500.0, 0.0, 0.0]),
        ] {
            tool.hover = Some(at(&doc, item, point));
            let off = reading(&tool, None);
            assert!(
                off["geo"].is_null() && off["why"].as_str().is_some_and(|w| w.contains(item)),
                "{off}"
            );
        }
        tool.hover = None;
        tool.put(at(&doc, "ground", [-400.0, 0.0, 0.0]));
        tool.put(at(&doc, "block", [1300.0, 100.0, 0.0]));
        let mixed = reading(&tool, None);
        assert!(tool.readout(&doc, None).is_none());
        assert!(
            mixed["km"].is_null() && mixed["rise_m"].is_null() && mixed["why"].is_string(),
            "{mixed}"
        );
        assert!(Tool::default().reading(None).is_none());
        assert!(at(&json!({"items": {}}), "ground", [0.0; 3]).geo.is_none());
    }
}
