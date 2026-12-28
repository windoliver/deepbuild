use super::*;

fn near(a: V3, b: V3, tol: f64) -> bool {
    (0..3).all(|k| (a[k] - b[k]).abs() <= tol)
}

#[test]
fn an_aim_turns_the_axis_onto_the_direction_from_any_animated_rotation() {
    let animated = from_euler_degrees([10.0, -25.0, 40.0]);
    let toward = [0.3, -0.4, 0.8];
    let aim = Aim {
        axis: [0.0, 0.0, 1.0],
        up: [0.0, 1.0, 0.0],
        yaw: None,
        pitch: None,
    };
    let q = aimed(animated, toward, &aim);
    assert!(near(rotate(q, aim.axis), unit(toward).unwrap(), 1e-12));
}

#[test]
fn an_aim_past_its_yaw_limit_stops_at_the_limit() {
    let aim = Aim {
        axis: [0.0, 0.0, 1.0],
        up: [0.0, 1.0, 0.0],
        yaw: Some((-30.0, 30.0)),
        pitch: None,
    };
    let q = aimed(IDENTITY_Q, [1.0, 0.0, 0.0], &aim);
    let forward = rotate(q, aim.axis);
    let yaw = ops::deg(ops::atan2(forward[0], forward[2]));
    assert!((yaw - 30.0).abs() < 1e-9, "{yaw}");
}

#[test]
fn a_limit_clamps_each_euler_angle_and_keeps_a_rotation_inside() {
    let q = from_euler_degrees([14.0, 0.0, 0.0]);
    let held = limited(q, &[Some((-10.0, 10.0)), None, None]);
    assert!((euler_degrees(held)[0] - 10.0).abs() < 1e-9);
    let inside = from_euler_degrees([5.0, 3.0, -2.0]);
    assert_eq!(limited(inside, &[Some((-10.0, 10.0)); 3]), inside);
}

#[test]
fn a_reach_puts_the_end_on_the_target_and_the_middle_toward_the_pole() {
    let joints = Joints {
        root: [0.0; 3],
        middle: [0.3, 0.0, 0.0],
        end: [0.55, 0.0, 0.0],
    };
    let placed = reached(&joints, [0.4, 0.1, 0.0], [0.2, 0.0, -1.0], [0.0, 0.0, 1.0]);
    assert!(near(placed.end, [0.4, 0.1, 0.0], 1e-12));
    assert!((length(placed.middle) - 0.3).abs() < 1e-12);
    assert!((length(sub(placed.end, placed.middle)) - 0.25).abs() < 1e-12);
    assert!(placed.middle[2] < 0.0 && !placed.degenerate && !placed.short);
}

#[test]
fn a_pole_on_the_line_bends_the_chain_about_the_fallback_axis() {
    let joints = Joints {
        root: [0.0; 3],
        middle: [0.3, 0.0, 0.0],
        end: [0.55, 0.0, 0.0],
    };
    let placed = reached(&joints, [0.4, 0.0, 0.0], [2.0, 0.0, 0.0], [0.0, 0.0, 1.0]);
    assert!(placed.degenerate);
    assert!(placed.middle[1] < 0.0 && placed.middle[2].abs() < 1e-12);
}

#[test]
fn a_target_past_the_chain_straightens_it_and_reports_short() {
    let joints = Joints {
        root: [0.0; 3],
        middle: [0.3, 0.0, 0.0],
        end: [0.55, 0.0, 0.0],
    };
    let placed = reached(&joints, [0.0, 2.0, 0.0], [1.0, 1.0, 0.0], [0.0, 0.0, 1.0]);
    assert!(placed.short);
    assert!(near(placed.end, [0.0, 0.55, 0.0], 1e-12));
    assert!(near(placed.middle, [0.0, 0.3, 0.0], 1e-9));
}
