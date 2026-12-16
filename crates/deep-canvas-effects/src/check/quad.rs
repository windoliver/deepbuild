use serde_json::Value;

pub fn quad_of(v: &Value) -> Result<[[f64; 2]; 4], String> {
    let corners: Vec<[f64; 2]> = v
        .as_array()
        .filter(|a| a.len() == 4)
        .ok_or("quad is four [x, y] corners")?
        .iter()
        .map(|p| {
            p.as_array()
                .filter(|a| a.len() == 2)
                .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?]))
                .filter(|p| p.iter().all(|x| x.is_finite()))
                .ok_or("quad is four [x, y] corners")
        })
        .collect::<Result<_, _>>()?;
    Ok([corners[0], corners[1], corners[2], corners[3]])
}
