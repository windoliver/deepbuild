use serde_json::Value;

use crate::eval::Validity;
use crate::program::Program;

pub(crate) fn read(
    doc: &Value,
    item: &str,
    param: &str,
    times: &[i64],
) -> Result<Vec<f64>, String> {
    let canonical = deep_canvas::canon::canonical_value(doc, &deep_canvas::canon::NoShape)
        .map_err(|e| format!("the document isn't canonical: {e}"))?;
    let map = canonical
        .as_object()
        .ok_or("the document isn't an object")?;
    let program = Program::compile(map)
        .map_err(|r| format!("motion refuses the document: {} at {}", r.code, r.path))?;
    let field = ["params".to_string(), param.to_string()];
    let slot = program
        .slot_of(item, &field)
        .ok_or_else(|| format!("motion holds no value for items/{item}/params/{param}"))?;
    let mut state = program.state();
    let mut out = Vec::with_capacity(times.len());
    for &t in times {
        program.evaluate(t, Validity::Full, &mut state);
        out.push(state.slots[slot]);
    }
    Ok(out)
}
