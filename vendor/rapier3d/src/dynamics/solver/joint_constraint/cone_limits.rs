// DeepBuild patch (windoliver/deepbuild#944): the limit rows of a ball joint with a swing cone.
use super::{AngularLimitParams, JointConstraintHelper, JointSolverBody};
use crate::dynamics::solver::joint_constraint::joint_velocity_constraint::JointConstraint;
use crate::dynamics::IntegrationParameters;
use crate::math::{Real, Vector};
use crate::utils::{AngularInertiaOps, MatrixColumn};
use parry::math::Rot3;

const LEAST_TWIST_COSINE: Real = 1.0e-2;

fn stop_at_edge(
    row: &mut JointConstraint<Real, 1>,
    params: &IntegrationParameters,
    past: Real,
    side: Real,
    erp_inv_dt: Real,
) {
    row.impulse_bounds = match side < 0.0 {
        true => [-Real::INFINITY, 0.0],
        false => [0.0, Real::INFINITY],
    };
    let back = (past.max(0.0) * erp_inv_dt).min(params.max_corrective_velocity());
    row.rhs_wo_bias = side * past.min(0.0) * params.inv_dt();
    row.rhs = row.rhs_wo_bias + side * back;
}

impl JointConstraintHelper<Real> {
    pub fn hold_twist(
        &self,
        row: &mut JointConstraint<Real, 1>,
        params: &IntegrationParameters,
        bodies: [&JointSolverBody<Real, 1>; 2],
        limit: &AngularLimitParams<Real>,
        erp_inv_dt: Real,
    ) {
        let (a, b): (Vector, Vector) = (self.basis.column(0), self.basis2.column(0));
        let about = (a + b) / (1.0 + a.dot(b)).max(LEAST_TWIST_COSINE);
        (row.ang_jac1, row.ang_jac2) = (about, about);
        [row.ii_ang_jac1, row.ii_ang_jac2] = bodies.map(|b| b.ii.transform_vector(about));
        let twist = self.recentered_angle(0, limit);
        let side = if twist < 0.0 { -1.0 } else { 1.0 };
        stop_at_edge(
            row,
            params,
            twist.abs() - limit.half_range,
            side,
            erp_inv_dt,
        );
    }

    pub fn hold_swing(
        &self,
        row: &mut JointConstraint<Real, 1>,
        params: &IntegrationParameters,
        widest: Real,
        erp_inv_dt: Real,
    ) {
        let (a, b): (Vector, Vector) = (self.basis.column(0), self.basis2.column(0));
        let (_, swing) = Rot3::from_rotation_arc(a, b).to_axis_angle();
        stop_at_edge(row, params, swing - widest, 1.0, erp_inv_dt);
    }
}
