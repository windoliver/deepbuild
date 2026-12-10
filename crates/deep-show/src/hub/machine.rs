use deep_canvas::cost::Coefficients;
use serde_json::{Map, Value};

use super::{Planted, Scenario};

pub(super) fn planted_costs(scenario: &Scenario, costs: &Coefficients) -> Option<Coefficients> {
    match scenario.planted {
        Some(Planted::EstimatesOnThisMachine) => {
            Some(costs.scaled(machine_factor(scenario.machine.as_ref())))
        }
        Some(Planted::PricesPixelsAlone) => Some(costs.pixels_alone()),
        Some(Planted::ChargesEveryPass) => Some(costs.every_pass_charged()),
        _ => None,
    }
}

fn machine_factor(machine: Option<&Map<String, Value>>) -> f64 {
    let model = match machine.and_then(|m| m.get("model")).and_then(Value::as_str) {
        Some(m) => m.to_string(),
        None => std::process::Command::new("sysctl")
            .args(["-n", "hw.model"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default(),
    };
    let macs = include_str!("../../reference-macs.json");
    let macs: Vec<String> = serde_json::from_str(macs).expect("the reference Macs' list parses");
    [1.6, 1.0][usize::from(macs.contains(&model))]
}
