pub const T_LANES: u32 = 0;
pub const T_CONNECTORS: u32 = 4;
pub const T_JUNCTIONS: u32 = 8;
pub const T_ENTRIES: u32 = 12;
pub const T_ROUTES: u32 = 16;
pub const T_MOST: u32 = 20;
pub const T_LOOK: u32 = 24;
pub const T_APPROACHED: u32 = 28;
pub const T_DT: u32 = 32;
pub const T_STEP: u32 = 40;
pub const T_SEED: u32 = 48;
pub const T_UNIT: u32 = 56;
pub const T_PATHS: u32 = 64;
pub const T_POINTS: u32 = 68;
pub const T_BARS: u32 = 72;
pub const T_MOVES: u32 = 76;
pub const T_EDGES: u32 = 80;
pub const T_JUNCTION: u32 = 84;
pub const T_APPROACHES: u32 = 88;
pub const T_PHASES: u32 = 92;
pub const T_ENTRY: u32 = 96;
pub const T_RATES: u32 = 100;
pub const T_CLASSES: u32 = 104;
pub const T_ROUTE: u32 = 108;
pub const T_HOPS: u32 = 112;
pub const T_STOPS: u32 = 116;
pub const T_TIMES: u32 = 120;
pub const T_OUT: u32 = 128;

pub const PATH: u32 = 80;
pub const P_LENGTH: u32 = 0;
pub const P_SPEED: u32 = 8;
pub const P_POINT: u32 = 16;
pub const P_FROM: u32 = 24;
pub const P_TO: u32 = 28;
pub const P_OUT: u32 = 32;
pub const P_OUTS: u32 = 36;
pub const P_LEFT: u32 = 40;
pub const P_RIGHT: u32 = 44;
pub const P_OF: u32 = 48;
pub const P_JUNCTION: u32 = 52;
pub const P_BAR: u32 = 56;
pub const P_BARS: u32 = 60;
pub const P_GREEN: u32 = 64;
pub const P_ONE_WAY: u32 = 68;
pub const P_YIELD: u32 = 72;
pub const P_SWEPT: u32 = 72;

pub const POINT: u32 = 56;
pub const Q_X: u32 = 0;
pub const Q_Y: u32 = 8;
pub const Q_S: u32 = 16;
pub const Q_DX: u32 = 24;
pub const Q_DY: u32 = 32;
pub const Q_HEADING: u32 = 40;
pub const Q_SPEED: u32 = 48;

pub const BAR: u32 = 16;
pub const B_PATH: u32 = 0;
pub const B_PARTS: u32 = 4;
pub const B_CLEAR: u32 = 8;

pub const MOVE: u32 = 8;
pub const EDGE: u32 = 16;
pub const JUNCTION: u32 = 16;
pub const PHASE: u32 = 24;
pub const ENTRY: u32 = 32;

pub const CLASS: u32 = 64;
pub const C_LENGTH: u32 = 0;
pub const C_SPEED: u32 = 8;
pub const C_HEADWAY: u32 = 16;
pub const C_A: u32 = 24;
pub const C_B: u32 = 32;
pub const C_GAP: u32 = 40;
pub const C_CLOSING: u32 = 48;
pub const C_WIDTH: u32 = 56;

pub const ROUTE: u32 = 40;
pub const STOP: u32 = 16;

pub const S_STEP: u32 = 0;
pub const S_UID: u32 = 8;
pub const S_FREE: u32 = 12;
pub const S_FREES: u32 = 16;
pub const S_PATHS: u32 = 24;
pub const S_VEHICLES: u32 = 28;
pub const S_LIGHTS: u32 = 32;
pub const S_ENTRIES: u32 = 36;
pub const S_ROUTES: u32 = 40;
pub const S_RING: u32 = 44;
pub const S_TABLE: u32 = 48;
pub const S_ENTERED: u32 = 52;
pub const S_LEFT: u32 = 56;
pub const S_HEAD: u32 = 64;

pub const KEPT: u32 = 64;
pub const K_HEAD: u32 = 0;
pub const K_TAIL: u32 = 4;
pub const K_COMING: u32 = 8;
pub const K_LAST: u32 = 12;
pub const K_UID: u32 = 16;
pub const K_ASKS: u32 = 20;
pub const K_ODO: u32 = 24;
pub const K_INBOUND: u32 = 32;
pub const K_HELD: u32 = 40;
pub const K_FULL: u32 = 48;

pub const LIGHT: u32 = 16;
pub const L_LEFT: u32 = 0;
pub const L_PHASE: u32 = 8;
pub const L_STAGE: u32 = 12;

pub const KEPT_ENTRY: u32 = 16;
pub const KEPT_ROUTE: u32 = 8;

pub const LINK: u32 = 24;
pub const N_S: u32 = 0;
pub const N_PATH: u32 = 8;
pub const N_AHEAD: u32 = 12;
pub const N_BEHIND: u32 = 16;

pub const VEHICLE: u32 = 288;
pub const V_V: u32 = 48;
pub const V_NEXT: u32 = 56;
pub const V_ODO: u32 = 64;
pub const V_LENGTH: u32 = 72;
pub const V_KEY: u32 = 80;
pub const V_RNG: u32 = 88;
pub const V_CLASS: u32 = 96;
pub const V_UID: u32 = 100;
pub const V_ALIVE: u32 = 104;
pub const V_GRANTED: u32 = 108;
pub const V_CONNECTOR: u32 = 112;
pub const V_MOVE: u32 = 116;
pub const V_SEGMENT: u32 = 120;
pub const V_ROUTE: u32 = 128;
pub const V_HOP: u32 = 132;
pub const V_STOP: u32 = 136;
pub const V_DWELL: u32 = 140;
pub const V_ASIDE: u32 = 144;
pub const V_SIDE_FROM: u32 = 152;
pub const V_SIDE_OVER: u32 = 160;
pub const V_PARTED: u32 = 168;
pub const V_STAMP: u32 = 216;
pub const V_PULLS_IN: u32 = 220;
pub const V_SLANT: u32 = 224;
pub const V_LONG: u32 = 232;
pub const V_TRAIL: u32 = 240;
pub const V_NOSE: u32 = 256;
pub const V_WAY: u32 = 272;

pub const TRAIL: u32 = 4;

pub const PARTED: u32 = 24;
pub const D_NODE: u32 = 0;
pub const D_UID: u32 = 4;
pub const D_ODO: u32 = 8;
pub const D_CLEAR: u32 = 16;

pub const GREEN: i32 = 0;
pub const AMBER: i32 = 1;
pub const RED: i32 = 2;

pub const DRIVING: i32 = 0;
pub const AT_LIGHT: i32 = 1;
pub const QUEUED: i32 = 2;
pub const DWELLING: i32 = 3;
