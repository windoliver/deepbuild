use serde_json::Value;

use super::num;

pub(super) fn xy(v: Option<&Value>) -> Option<[f64; 2]> {
    let a = v?.as_array()?;
    if a.len() != 2 {
        return None;
    }
    Some([num(a.first())?, num(a.get(1))?])
}
