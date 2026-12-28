use deep_canvas::ops;

struct OneArgument(&'static str, fn(f64) -> f64, f64, f64);

const ONE: &[OneArgument] = &[
    OneArgument("sin", ops::sin, -4.0, 4.0),
    OneArgument("cos", ops::cos, -4.0, 4.0),
    OneArgument("tan", ops::tan, -1.5, 1.5),
    OneArgument("asin", ops::asin, -0.99, 0.99),
    OneArgument("acos", ops::acos, -0.99, 0.99),
    OneArgument("atan", ops::atan, -8.0, 8.0),
    OneArgument("sinh", ops::sinh, -6.0, 6.0),
    OneArgument("cosh", ops::cosh, -6.0, 6.0),
    OneArgument("tanh", ops::tanh, -3.0, 3.0),
    OneArgument("asinh", ops::asinh, -8.0, 8.0),
    OneArgument("acosh", ops::acosh, 1.01, 9.0),
    OneArgument("atanh", ops::atanh, -0.99, 0.99),
    OneArgument("exp", ops::exp, -10.0, 10.0),
    OneArgument("log", ops::log, 0.01, 100.0),
    OneArgument("log2", ops::log2, 0.01, 100.0),
];

const STEPS: u32 = 4095;

fn at(lo: f64, hi: f64, i: u32) -> f64 {
    lo + (hi - lo) * f64::from(i) / f64::from(STEPS)
}

fn folded(source: &str) -> std::collections::BTreeMap<String, f32> {
    let m = naga::front::wgsl::parse_str(source)
        .unwrap_or_else(|e| panic!("{}", e.emit_to_string(source)));
    m.constants
        .iter()
        .map(|(_, c)| match m.global_expressions[c.init] {
            naga::Expression::Literal(naga::Literal::F32(v)) => {
                (c.name.clone().unwrap_or_default(), v)
            }
            ref e => panic!("{:?} didn't fold to an f32 literal: {e:?}", c.name),
        })
        .collect()
}

#[test]
fn constant_transcendentals_fold_through_the_pinned_libm() {
    let mut source = String::new();
    let mut want = std::collections::BTreeMap::new();
    for (k, &OneArgument(name, d, lo, hi)) in ONE.iter().enumerate() {
        for i in 0..=STEPS {
            let x = at(lo, hi, i);
            source.push_str(&format!("const a{k}_{i}: f32 = {name}({x:?});\n"));
            want.insert(format!("a{k}_{i}"), (format!("{name}({x:?})"), d(x) as f32));
        }
    }
    for i in 0..=STEPS {
        let (y, x) = (at(-3.0, 3.0, i), at(3.0, -3.0, (i * 7) % (STEPS + 1)));
        let (b, e) = (at(0.1, 10.0, i), at(-3.0, 3.0, (i * 11) % (STEPS + 1)));
        source.push_str(&format!(
            "const u_{i}: f32 = atan2({y:?}, {x:?});\nconst q_{i}: f32 = pow({b:?}, {e:?});\n"
        ));
        want.insert(
            format!("u_{i}"),
            (format!("atan2({y:?}, {x:?})"), ops::atan2(y, x) as f32),
        );
        want.insert(
            format!("q_{i}"),
            (format!("pow({b:?}, {e:?})"), ops::pow(b, e) as f32),
        );
    }
    let got = folded(&source);
    let wrong: Vec<String> = want
        .iter()
        .filter(|(k, (_, w))| got.get(*k).map(|g| g.to_bits()) != Some(w.to_bits()))
        .map(|(k, (call, w))| {
            format!(
                "{call} folded to {:?}, the pinned libm gives {w:?}",
                got.get(k)
            )
        })
        .collect();
    assert_eq!(want.len(), got.len(), "every constant folds");
    assert!(
        wrong.is_empty(),
        "{} of {} folds aren't the pinned libm's bits, first: {}",
        wrong.len(),
        want.len(),
        wrong[0]
    );
}

#[test]
fn glsl_unexpected_qualifiers_come_in_source_order() {
    let names = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];
    let source = format!(
        "#version 450\nlayout({}) uniform Block {{ float x; }} block;\nvoid main() {{}}\n",
        names.join(", ")
    );
    let mut f = naga::front::glsl::Frontend::default();
    let opts = naga::front::glsl::Options::from(naga::ShaderStage::Fragment);
    let errors = f
        .parse(&opts, &source)
        .expect_err("eight unknown qualifiers are refused")
        .errors;
    let starts: Vec<usize> = errors
        .iter()
        .filter(|e| e.kind.to_string().contains("Unexpected qualifier"))
        .filter_map(|e| e.meta.to_range().map(|r| r.start))
        .collect();
    let at: Vec<usize> = names
        .iter()
        .map(|n| source.find(n).expect("named"))
        .collect();
    assert_eq!(
        starts, at,
        "one error per qualifier, in the order the source writes them"
    );
}
