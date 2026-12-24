const CORNERS_OF_A_ROUND_FACE: f32 = 0.15;
const CORNERS_OF_A_HARD_EDGE: f32 = 0.3;

fn as_round_as_its_normals_say(corners_lean: f32) -> f32 {
    return saturate((CORNERS_OF_A_HARD_EDGE - corners_lean) / (CORNERS_OF_A_HARD_EDGE - CORNERS_OF_A_ROUND_FACE));
}
