use std::time::Instant;

use rapier3d::prelude::*;

use serde_json::Value;

use crate::fixture::*;

pub const HOLD_HZ: f64 = 10.0;
pub const SLACK: f64 = 1e-4;

#[derive(Clone, Copy, PartialEq)]
pub enum Way {
    Force,
    Chain { damping: f32 },
}

pub struct Sim {
    pub world: PhysicsWorld,
    pub way: Way,
    pub masses: [f64; 2],
    pub bodies: [RigidBodyHandle; 2],
    pub hinges: Option<[ImpulseJointHandle; 2]>,
    pub grounds: [[f64; 3]; 2],
    pub inertias: [f64; 2],
    pub ratio: f64,
    pub length: f64,
    pub gear: bool,
}

fn v(a: [f64; 3]) -> Vector {
    Vector::new(a[0] as f32, a[1] as f32, a[2] as f32)
}

fn arr(a: Vector) -> [f64; 3] {
    [f64::from(a.x), f64::from(a.y), f64::from(a.z)]
}

pub fn world() -> PhysicsWorld {
    let mut w = PhysicsWorld::default();
    w.gravity = Vector::new(0.0, -G as f32, 0.0);
    let p = &mut w.integration_parameters;
    p.dt = (1.0 / RATE) as f32;
    p.num_solver_iterations = SUBSTEPS;
    p.contact_softness = SpringCoefficients::new(30.0, 10.0);
    p.static_contact_softness = SpringCoefficients::new(60.0, 10.0);
    p.length_unit = 1.0;
    p.normalized_max_linear_velocity = 400.0;
    p.max_ccd_substeps = 1;
    w
}

fn at(doc: &Value, body: &str) -> [f64; 3] {
    vec3(&doc["bodies"][body]["pose"]["pos"])
}

fn mass(doc: &Value, body: &str) -> f64 {
    num(&doc["bodies"][body]["mass"])
}

fn shape<'a>(doc: &'a Value, body: &str) -> &'a Value {
    let id = doc["bodies"][body]["shapes"][0]["shape"].as_str().expect("a shape use");
    &doc["shapes"][id]
}

fn weight(w: &mut PhysicsWorld, doc: &Value, body: &str) -> RigidBodyHandle {
    let rb = RigidBodyBuilder::dynamic().translation(v(at(doc, body))).can_sleep(false);
    let h = w.insert_body(rb);
    let radius = num(&shape(doc, body)["radius"]) as f32;
    w.insert_collider(ColliderBuilder::ball(radius).mass(mass(doc, body) as f32).friction(0.0), Some(h));
    h
}

fn peg(w: &mut PhysicsWorld, doc: &Value) {
    let s = shape(doc, "peg");
    let c = ColliderBuilder::cylinder(num(&s["half_height"]) as f32, num(&s["radius"]) as f32)
        .translation(v(at(doc, "peg")))
        .rotation(Vector::new(std::f32::consts::FRAC_PI_2, 0.0, 0.0))
        .friction(0.0);
    w.insert_collider(c, None);
}

fn disc(w: &mut PhysicsWorld, doc: &Value, body: &str) -> RigidBodyHandle {
    let rb = RigidBodyBuilder::dynamic().translation(v(at(doc, body))).can_sleep(false);
    let h = w.insert_body(rb);
    let s = shape(doc, body);
    let c = ColliderBuilder::cylinder(num(&s["half_height"]) as f32, num(&s["radius"]) as f32).mass(mass(doc, body) as f32);
    w.insert_collider(c, Some(h));
    h
}

fn couple(w: &mut PhysicsWorld, a: RigidBodyHandle, b: RigidBodyHandle, axis: usize, coeff: f32, damping: f32) {
    let la = *w.multibody_joints.rigid_body_link(a).expect("a link");
    let lb = *w.multibody_joints.rigid_body_link(b).expect("a link");
    assert_eq!(la.multibody, lb.multibody, "both links in one articulation");
    let mb = w.multibody_joints.get_multibody_mut(la.multibody).expect("the articulation");
    mb.add_dof_coupling(MultibodyDofCoupling {
        link1: la.id,
        dof1: 0,
        axis1: axis,
        link2: lb.id,
        dof2: 0,
        axis2: axis,
        coeff,
        offset: 0.0,
    });
    mb.damping_mut().fill(damping);
}

pub fn pulley(way: Way, doc: &Value) -> Sim {
    let mut w = world();
    let h = weight(&mut w, doc, "heavy");
    let l = weight(&mut w, doc, "light");
    peg(&mut w, doc);
    let joint = &doc["joints"]["pulley"];
    let grounds = [vec3(&joint["pulley"]["ground_a"]), vec3(&joint["pulley"]["ground_b"])];
    let ratio = num(&joint["ratio"]);
    if let Way::Chain { damping } = way {
        let root_at = at(doc, "peg");
        let root = w.insert_body(RigidBodyBuilder::fixed().translation(v(root_at)));
        for (b, body) in [(h, "heavy"), (l, "light")] {
            let a = at(doc, body);
            let joint = PrismaticJointBuilder::new(Vector::new(0.0, -1.0, 0.0))
                .local_anchor1(v([a[0] - root_at[0], a[1] - root_at[1], a[2] - root_at[2]]))
                .local_anchor2(Vector::ZERO);
            w.multibody_joints.insert(root, b, joint, true).expect("a link");
        }
        couple(&mut w, h, l, 0, (-1.0 / ratio) as f32, damping);
    }
    let masses = [mass(doc, "heavy"), mass(doc, "light")];
    let mut s = Sim { world: w, way, masses, bodies: [h, l], hinges: None, grounds, inertias: [0.0; 2], ratio, length: 0.0, gear: false };
    s.length = s.string();
    s
}

pub fn gear(way: Way, doc: &Value) -> Sim {
    let mut w = world();
    let a = disc(&mut w, doc, "driver");
    let b = disc(&mut w, doc, "driven");
    let root = w.insert_body(RigidBodyBuilder::fixed());
    let joints = &doc["joints"];
    let hinge = |id: &str| {
        let j = &joints[id];
        let mut built = RevoluteJointBuilder::new(v(vec3(&j["frame_a"]["axis"])))
            .local_anchor1(v(vec3(&j["frame_a"]["anchor"])))
            .local_anchor2(v(vec3(&j["frame_b"]["anchor"])));
        if let Some(m) = j.get("motor") {
            built = built.motor_velocity(num(&m["target"]) as f32, 1.0e5).motor_max_force(num(&m["max_torque"]) as f32);
        }
        built
    };
    let ratio = num(&joints["gear"]["ratio"]);
    let mut hinges = None;
    match way {
        Way::Force => {
            let ha = w.insert_impulse_joint(root, a, hinge("first"));
            let hb = w.insert_impulse_joint(root, b, hinge("second"));
            hinges = Some([ha, hb]);
        }
        Way::Chain { damping } => {
            w.multibody_joints.insert(root, a, hinge("first"), true).expect("a link");
            w.multibody_joints.insert(root, b, hinge("second"), true).expect("a link");
            couple(&mut w, a, b, 3, ratio as f32, damping);
        }
    }
    let inertia = |body: &str| 0.5 * mass(doc, body) * num(&shape(doc, body)["radius"]).powi(2);
    let inertias = [inertia("driver"), inertia("driven")];
    Sim { world: w, way, masses: [mass(doc, "driver"), mass(doc, "driven")], bodies: [a, b], hinges, grounds: [[0.0; 3]; 2], inertias, ratio, length: 0.0, gear: true }
}

impl Sim {
    fn held(&self, i: usize) -> ([f64; 3], [f64; 3]) {
        let rb = &self.world.bodies[self.bodies[i]];
        (arr(rb.position().translation), arr(rb.linvel()))
    }

    pub fn string(&self) -> f64 {
        let l = |i: usize| {
            let (p, _) = self.held(i);
            let g = self.grounds[i];
            ((p[0] - g[0]).powi(2) + (p[1] - g[1]).powi(2) + (p[2] - g[2]).powi(2)).sqrt()
        };
        l(0) + self.ratio * l(1)
    }

    pub fn angle(&self, i: usize) -> f64 {
        let r = self.world.bodies[self.bodies[i]].position().rotation;
        2.0 * f64::from(r.y).atan2(f64::from(r.w))
    }

    pub fn spin(&self, i: usize) -> f64 {
        f64::from(self.world.bodies[self.bodies[i]].angvel().y)
    }

    fn motor_torque(&self) -> f64 {
        let Some([h, _]) = self.hinges else { return 0.0 };
        let p = &self.world.integration_parameters;
        let substep = p.dt / p.num_solver_iterations.max(1) as f32;
        let Some(j) = self.world.impulse_joints.get(h) else { return 0.0 };
        j.data.motor(JointAxis::AngX).map_or(0.0, |m| f64::from(-m.impulse / substep))
    }

    fn hold(&self) -> (f64, f64) {
        let w = 2.0 * std::f64::consts::PI * HOLD_HZ;
        (w * w, 2.0 * w)
    }

    fn push_pulley(&mut self) {
        let gravity = arr(self.world.gravity);
        let mut n = [[0.0; 3]; 2];
        let (mut c, mut cdot, mut free, mut wsum) = (-self.length, 0.0, 0.0, 0.0);
        let scale = [1.0, self.ratio];
        for i in 0..2 {
            let (p, vel) = self.held(i);
            let g = self.grounds[i];
            let d = [p[0] - g[0], p[1] - g[1], p[2] - g[2]];
            let len = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt().max(1e-6);
            n[i] = d.map(|x| x / len);
            let along = n[i][0] * vel[0] + n[i][1] * vel[1] + n[i][2] * vel[2];
            let speed2 = vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2];
            c += scale[i] * len;
            cdot += scale[i] * along;
            free += scale[i] * (n[i][0] * gravity[0] + n[i][1] * gravity[1] + n[i][2] * gravity[2] + (speed2 - along * along) / len);
            wsum += scale[i] * scale[i] / self.masses[i];
        }
        let (kp, kd) = self.hold();
        let tension = if c < -SLACK { 0.0 } else { ((free + kp * c + kd * cdot) / wsum).max(0.0) };
        for i in 0..2 {
            let f = n[i].map(|x| -scale[i] * tension * x);
            let rb = &mut self.world.bodies[self.bodies[i]];
            rb.reset_forces(true);
            rb.add_force(v(f), true);
        }
    }

    fn push_gear(&mut self) {
        let k = self.ratio;
        let [i1, i2] = self.inertias;
        let c = self.angle(1) - k * self.angle(0);
        let cdot = self.spin(1) - k * self.spin(0);
        let (kp, kd) = self.hold();
        let tau = self.motor_torque();
        let lambda = (-kp * c - kd * cdot + k * tau / i1) / (1.0 / i2 + k * k / i1);
        let torques = [-k * lambda, lambda];
        for i in 0..2 {
            let rb = &mut self.world.bodies[self.bodies[i]];
            rb.reset_torques(true);
            rb.add_torque(Vector::new(0.0, torques[i] as f32, 0.0), true);
        }
    }

    pub fn step(&mut self) {
        if self.way == Way::Force {
            if self.gear {
                self.push_gear();
            } else {
                self.push_pulley();
            }
        }
        self.world.step();
    }

    pub fn hash(&self) -> String {
        let mut h = FNV_START;
        for (_, rb) in self.world.bodies.iter() {
            let p = rb.position();
            let words = [
                p.translation.x, p.translation.y, p.translation.z,
                p.rotation.x, p.rotation.y, p.rotation.z, p.rotation.w,
                rb.linvel().x, rb.linvel().y, rb.linvel().z,
                rb.angvel().x, rb.angvel().y, rb.angvel().z,
            ];
            for x in words {
                h = fnv(h, x.to_bits());
            }
        }
        for mb in self.world.multibody_joints.multibodies() {
            for l in mb.links() {
                for q in l.joint().coords().iter() {
                    h = fnv(h, q.to_bits());
                }
            }
            for x in mb.generalized_velocity().iter() {
                h = fnv(h, x.to_bits());
            }
        }
        format!("{h:016x}")
    }

    pub fn sample(&self, k: u64) -> Sample {
        let rb = |i: usize| &self.world.bodies[self.bodies[i]];
        let pos = |i: usize| arr(rb(i).position().translation);
        let vel = |i: usize| arr(rb(i).linvel());
        Sample {
            step: k,
            heavy: pos(0),
            light: pos(1),
            heavy_v: vel(0),
            light_v: vel(1),
            energy: pair_energy(self.masses[0], (pos(0), vel(0)), (pos(1), vel(1))),
            rope_energy: 0.0,
        }
    }

    pub fn checkpoint(&self) -> Vec<u8> {
        postcard::to_allocvec(&self.world).expect("the world encodes")
    }

    pub fn restored(&self, bytes: &[u8]) -> Sim {
        Sim {
            world: postcard::from_bytes(bytes).expect("the world decodes"),
            way: self.way,
            masses: self.masses,
            bodies: self.bodies,
            hinges: self.hinges,
            grounds: self.grounds,
            inertias: self.inertias,
            ratio: self.ratio,
            length: self.length,
            gear: self.gear,
        }
    }
}

pub struct Played {
    pub samples: Vec<Sample>,
    pub hashes: Vec<String>,
    pub angles: Vec<[f64; 4]>,
}

pub fn play(mut s: Sim) -> Played {
    let mut out = Played { samples: vec![s.sample(0)], hashes: vec![s.hash()], angles: Vec::new() };
    if s.gear {
        out.angles.push([s.angle(0), s.angle(1), s.spin(0), s.spin(1)]);
    }
    for k in 1..=STEPS {
        s.step();
        out.samples.push(s.sample(k));
        out.hashes.push(s.hash());
        if s.gear {
            out.angles.push([s.angle(0), s.angle(1), s.spin(0), s.spin(1)]);
        }
    }
    out
}

pub fn seek(build: impl Fn() -> Sim) -> (String, String, usize) {
    let straight = play(build()).hashes[SEEK_TO as usize].clone();
    let mut s = build();
    for _ in 0..EVERY {
        s.step();
    }
    let bytes = s.checkpoint();
    let mut r = s.restored(&bytes);
    for _ in EVERY..SEEK_TO {
        r.step();
    }
    (straight, r.hash(), bytes.len())
}

pub fn time(build: impl Fn() -> Sim, runs: u32) -> Vec<u128> {
    let mut each = Vec::new();
    for _ in 0..runs {
        let mut s = build();
        for _ in 0..STEPS {
            let t = Instant::now();
            s.step();
            each.push(t.elapsed().as_nanos());
        }
    }
    each
}

pub fn time_plain(doc: &Value, runs: u32) -> Vec<u128> {
    let mut each = Vec::new();
    for _ in 0..runs {
        let mut w = world();
        weight(&mut w, doc, "heavy");
        weight(&mut w, doc, "light");
        for _ in 0..STEPS {
            let t = Instant::now();
            w.step();
            each.push(t.elapsed().as_nanos());
        }
    }
    each
}
