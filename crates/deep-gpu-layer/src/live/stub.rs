use super::*;

pub(super) fn stub_of(s: &Value) -> Option<Stub> {
    let mut stub = Stub::default();
    for (writer, list) in s["writers"].as_object().into_iter().flatten() {
        let mut charges = Vec::new();
        for c in list.as_array()? {
            charges.push(Charge {
                from: c["from"].as_u64()?,
                to: c["to"].as_u64().unwrap_or(u64::MAX),
                gpu_ms: c["gpu_ms"].as_f64()?,
                cpu_ms: c["cpu_ms"].as_f64().unwrap_or(0.0),
            });
        }
        stub.writers.insert(writer.clone(), charges);
    }
    for p in s["passes"].as_array().into_iter().flatten() {
        let mut intervals = Vec::new();
        for i in p["intervals"].as_array()? {
            intervals.push(Interval {
                name: i["name"].as_str()?.to_string(),
                session: i["session"].as_str()?.to_string(),
                start_ms: i["start_ms"].as_f64()?,
                end_ms: i["end_ms"].as_f64()?,
                shares: i["shares"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|x| Some((x["writer"].as_str()?.to_string(), x["share"].as_f64()?)))
                    .collect::<Option<_>>()?,
            });
        }
        stub.passes
            .push((p["from"].as_u64()?, p["to"].as_u64()?, intervals));
    }
    for (op, f) in s["operators"].as_object().into_iter().flatten() {
        stub.operators.insert(op.clone(), f.as_f64()?);
    }
    Some(stub)
}
