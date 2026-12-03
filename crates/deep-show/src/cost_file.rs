use deep_canvas::cost::{self, Coefficients};

pub(crate) fn coefficients(path: Option<&str>) -> Result<Coefficients, cost::Refused> {
    let text = match path {
        None => cost::REFERENCE.to_string(),
        Some(p) => std::fs::read_to_string(p).map_err(|e| cost::Refused {
            profile: None,
            what: format!("costs: {p} can't be read: {e}"),
        })?,
    };
    Coefficients::read(&text)
}
