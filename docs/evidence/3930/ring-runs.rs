#[allow(dead_code)]
#[path = "base_ring.rs"]
mod base_ring;
#[allow(dead_code)]
#[path = "fixed_ring.rs"]
mod fixed_ring;

macro_rules! scenarios {
    ($m:ident, $ticks:expr) => {{
        use $m::{audit, Ring};
        let mut r = Ring::new(2, [8, 8]);
        r.record(true);
        let (a, _) = r.begin(0).unwrap();
        r.gpu_done(a);
        let (s, _) = r.latch().unwrap();
        r.sampled(s, 1000);
        let mut lost = Vec::new();
        for t in 1..$ticks {
            let skipped = match r.begin(t) {
                Some((slot, _)) => {
                    r.gpu_done(slot);
                    false
                }
                None => true,
            };
            let (slot, shown) = r.latch().unwrap();
            r.sampled(slot, 1000 + t);
            r.completed(1000 + t, 0);
            lost.push(format!("{{\"tick\":{t},\"shown\":{shown},\"skipped\":{skipped}}}"));
        }
        let lost_audit = format!("{:?}", audit(&r.take_record(), 2));

        let mut r = Ring::new(3, [8, 8]);
        r.record(true);
        let mut ooo = Vec::new();
        let mut buffer = 1;
        let mut t = 0;
        while t + 1 < $ticks {
            let (x, _) = r.begin(t).unwrap();
            let (y, _) = r.begin(t + 1).unwrap();
            for done in [y, x] {
                r.gpu_done(done);
                let (slot, shown) = r.latch().unwrap();
                r.sampled(slot, buffer);
                r.completed(buffer, 0);
                buffer += 1;
                ooo.push(format!("{shown}"));
            }
            t += 2;
        }
        let ooo_audit = format!("{:?}", audit(&r.take_record(), 3));
        format!(
            "{{\"lost\":[{}],\"lost_audit\":{:?},\"out_of_order\":[{}],\"out_of_order_audit\":{:?}}}",
            lost.join(","),
            lost_audit,
            ooo.join(","),
            ooo_audit
        )
    }};
}

fn main() {
    let ticks: u64 = std::env::args().nth(1).map_or(60, |s| s.parse().unwrap());
    println!(
        "{{\"base\":{},\"fixed\":{}}}",
        scenarios!(base_ring, ticks),
        scenarios!(fixed_ring, ticks)
    );
}
