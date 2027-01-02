// Generated from packages/contracts/schemas by generateRust. Do not edit.
#![allow(dead_code, unused_imports)]
use deep_contracts::{Contract, Node, Path};

static RULE_0: deep_contracts::Ulid = deep_contracts::Ulid;
static PATTERN_1: deep_contracts::Handle = deep_contracts::Handle(&["task", "ask", "claim", "verdict", "run", "req", "decision", "plan", "lease", "reading", "notice", "doc", "ev", "session"], true);
static RULE_2: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_1) };
static RULE_3: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: None, format: None, pattern: None };
static RULE_4: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(9007199254740991.0), exclusive_min: None, exclusive_max: None };
static RULE_5: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(9007199254740991.0), exclusive_min: None, exclusive_max: None };
static RULE_6: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(8192), format: None, pattern: None };
static PATTERN_7: deep_contracts::Hex = deep_contracts::Hex("", 64);
static RULE_8: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_7) };
static RULE_9: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_8) };
static PATTERN_10: deep_contracts::Program = deep_contracts::Program::new("^(files|programs|hosts|run_as_you|screen|sound|microphone|camera|clipboard|window|agent|edit_as_you|record|canvas|device:(ext\\.[a-z0-9][a-z0-9_-]*\\.)?[a-z][a-z0-9_]*@[1-9][0-9]*)$");
static RULE_11: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_10) };
static RULE_12: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_11) };
static RULE_13: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_6) };
static RULE_14: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_6);
static RULE_15: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: None };
static RULE_16: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_15);
static PATTERN_17: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (48, 57), (45, 45)]);
static RULE_18: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_17) };
static PATTERN_19: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z_]*\\.[a-z][a-z_]*$");
static RULE_20: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_19) };
static PATTERN_21: deep_contracts::Program = deep_contracts::Program::new("^(/[^/]*)*$");
static RULE_22: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_21) };
static PATTERN_23: deep_contracts::Program = deep_contracts::Program::new("^(string|number|boolean|object|array|null|any)(\\|(string|number|boolean|object|array|null|any))*$");
static RULE_24: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_23) };
static PATTERN_25: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122), (95, 95)], &[(65, 90), (97, 122), (48, 57), (95, 95), (46, 46)]);
static RULE_26: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_25, values: Some(&RULE_24) };
static PATTERN_27: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122), (95, 95)], &[(65, 90), (97, 122), (48, 57), (95, 95), (46, 46), (45, 45)]);
static RULE_28: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_27, values: Some(&RULE_26) };
static RULE_29: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_25, values: None };
static PATTERN_30: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (48, 57), (95, 95)]);
static RULE_31: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_30, values: Some(&RULE_3) };
static PATTERN_32: deep_contracts::Line = deep_contracts::Line;
static RULE_33: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_32, values: None };
static PATTERN_34: deep_contracts::Word = deep_contracts::Word(&[(48, 57), (65, 90), (97, 122)], &[(48, 57), (65, 90), (97, 122), (46, 46), (43, 43), (45, 45)]);
static RULE_35: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_34) };
static RULE_36: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: None, unique: false, items: Some(&RULE_35) };
static RULE_37: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_5);
static PATTERN_38: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122)], &[(65, 90), (97, 122)]);
static RULE_39: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_38, values: Some(&RULE_5) };
static RULE_40: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_3) };
static PATTERN_41: deep_contracts::Program = deep_contracts::Program::new("^[A-Za-z_<][^\\s]*$");
static RULE_42: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_41, values: Some(&RULE_3) };
static RULE_43: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: None, unique: false, items: Some(&RULE_3) };
static PATTERN_44: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122)], &[(65, 90), (97, 122), (48, 57), (95, 95)]);
static RULE_45: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_44, values: None };
static RULE_46: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_34, values: Some(&RULE_45) };
static RULE_47: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_27, values: None };
static RULE_48: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_32, values: Some(&RULE_3) };
static RULE_49: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: None, exclusive_min: None, exclusive_max: None };
static PATTERN_50: deep_contracts::Word = deep_contracts::Word(&[(65, 90)], &[(65, 90), (97, 122)]);
static RULE_51: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_50, values: None };
static RULE_52: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(64), format: None, pattern: None };
static RULE_53: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(256), format: None, pattern: None };
static RULE_54: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(64), unique: false, items: Some(&RULE_6) };
static RULE_55: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_27, values: Some(&RULE_15) };
static RULE_56: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(64), unique: false, items: None };
static RULE_57: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_34, values: None };
static PATTERN_58: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122)], &[(65, 90), (97, 122), (48, 57), (95, 95), (46, 46)]);
static RULE_59: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_58, values: None };
static RULE_60: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_34, values: Some(&RULE_59) };
static PATTERN_61: deep_contracts::Program = deep_contracts::Program::new("^\\d+\\.\\d+\\.\\d+$");
static RULE_62: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_61) };
static RULE_63: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: None, exclusive_min: None, exclusive_max: None };
static PATTERN_64: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (65, 90)]);
static RULE_65: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_64, values: Some(&RULE_63) };
static PATTERN_66: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (48, 57), (95, 95), (45, 45)]);
static RULE_67: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_66, values: None };
static RULE_68: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_25, values: Some(&RULE_40) };
static PATTERN_69: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (95, 95)]);
static RULE_70: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_69, values: Some(&RULE_3) };
static RULE_71: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_17, values: Some(&RULE_3) };
static RULE_72: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_17, values: None };
static PATTERN_73: deep_contracts::Program = deep_contracts::Program::new("^[0-9]{4}-[0-9]{2}-[0-9]{2}$");
static RULE_74: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_73) };
static PATTERN_75: deep_contracts::Program = deep_contracts::Program::new("^adapters/corpus/[a-z0-9-]+/[0-9A-Za-z.+-]+/mcp-initialize\\.json$");
static RULE_76: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_75) };
static RULE_77: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_34, values: Some(&RULE_40) };
static PATTERN_78: deep_contracts::Word = deep_contracts::Word(&[(48, 57)], &[(48, 57), (65, 90), (97, 122), (46, 46), (43, 43), (45, 45)]);
static RULE_79: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_78, values: None };
static RULE_80: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: None, unique: false, items: None };
static RULE_81: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_49);
static RULE_82: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(100.0), exclusive_min: None, exclusive_max: None };
static RULE_83: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_32, values: Some(&RULE_80) };
static PATTERN_84: deep_contracts::Program = deep_contracts::Program::new("^~/[^\\n]+$");
static RULE_85: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_84) };
static RULE_86: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_85) };
static RULE_87: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_3);
static RULE_88: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_17) };
static RULE_89: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_30) };
static PATTERN_90: deep_contracts::Handle = deep_contracts::Handle(&["session"], false);
static RULE_91: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_90) };
static RULE_92: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(1.0), exclusive_min: None, exclusive_max: None };
static RULE_93: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_92);
static RULE_94: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_4);
static PATTERN_95: deep_contracts::Hex = deep_contracts::Hex("sig:", 16);
static RULE_96: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_95) };
static PATTERN_97: deep_contracts::Handle = deep_contracts::Handle(&["sync"], false);
static RULE_98: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_97) };
static RULE_99: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(256), unique: false, items: Some(&RULE_6) };
static RULE_100: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_7) };
static RULE_101: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(4095.0), exclusive_min: None, exclusive_max: None };
static RULE_102: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(4096), unique: false, items: None };
static RULE_103: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(4096), unique: false, items: Some(&RULE_6) };
static RULE_104: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(16), unique: false, items: Some(&RULE_6) };
static PATTERN_105: deep_contracts::Handle = deep_contracts::Handle(&["ask"], false);
static RULE_106: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_105) };
static RULE_107: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(8192), unique: false, items: Some(&RULE_6) };
static PATTERN_108: deep_contracts::Program = deep_contracts::Program::new("^(hook|app|cli|core|ext:[^\\s]+)$");
static RULE_109: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_108) };
static RULE_110: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_100);
static PATTERN_111: deep_contracts::Hex = deep_contracts::Hex("", 40);
static RULE_112: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_111) };
static RULE_113: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(8192), unique: false, items: Some(&RULE_4) };
static RULE_114: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(1000.0), exclusive_min: None, exclusive_max: None };
static RULE_115: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(8192), unique: false, items: None };
static RULE_116: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_105) };
static PATTERN_117: deep_contracts::Program = deep_contracts::Program::new("^(hook|app|cli|core|mcp:[^\\s]+|ext:[^\\s]+)$");
static RULE_118: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_117) };
static RULE_119: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_1) };
static RULE_120: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_119) };
static RULE_121: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: None, unique: false, items: Some(&RULE_6) };
static RULE_122: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: None, unique: false, items: Some(&RULE_119) };
static PATTERN_123: deep_contracts::Program = deep_contracts::Program::new("^(task:[0-9A-Za-z]+|session:[0-9A-Za-z]+#[A-Za-z0-9][A-Za-z0-9._-]*)$");
static RULE_124: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_123) };
static PATTERN_125: deep_contracts::Program = deep_contracts::Program::new("^[a-z0-9][a-z0-9-]{0,38}$");
static RULE_126: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_125) };
static PATTERN_127: deep_contracts::Handle = deep_contracts::Handle(&["verdict"], false);
static RULE_128: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_127) };
static RULE_129: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_90) };
static RULE_130: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_126);
static PATTERN_131: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$");
static RULE_132: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_131) };
static PATTERN_133: deep_contracts::Program = deep_contracts::Program::new("^ask:[0-9A-HJKMNP-TV-Z]{26}$");
static RULE_134: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_133) };
static PATTERN_135: deep_contracts::Program = deep_contracts::Program::new("^(day|week|month|year)$");
static RULE_136: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_135) };
static RULE_137: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_136);
static PATTERN_138: deep_contracts::Program = deep_contracts::Program::new("^(hour|day|week|month|year)$");
static RULE_139: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_138) };
static RULE_140: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_139);
static RULE_141: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(1000000.0), exclusive_min: None, exclusive_max: None };
static RULE_142: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_15) };
static RULE_143: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_5) };
static PATTERN_144: deep_contracts::Handle = deep_contracts::Handle(&["run"], false);
static RULE_145: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_144) };
static PATTERN_146: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(65, 90), (97, 122), (48, 57), (95, 95), (46, 46), (45, 45)]);
static RULE_147: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_146) };
static PATTERN_148: deep_contracts::Handle = deep_contracts::Handle(&["device"], false);
static RULE_149: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_148) };
static RULE_150: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(2.0), max: Some(9007199254740991.0), exclusive_min: None, exclusive_max: None };
static PATTERN_151: deep_contracts::Program = deep_contracts::Program::new("^[A-Za-z]{2,8}_[A-Za-z0-9_]{6,}$");
static RULE_152: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(8192), format: None, pattern: Some(&PATTERN_151) };
static PATTERN_153: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z0-9-]{0,63}$");
static RULE_154: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_153) };
static PATTERN_155: deep_contracts::Handle = deep_contracts::Handle(&["ask", "device"], false);
static RULE_156: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_155) };
static RULE_157: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(0), max: Some(8192), format: None, pattern: None };
static PATTERN_158: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z0-9+.-]*://\\S+$");
static RULE_159: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_158) };
static RULE_160: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(32), unique: false, items: None };
static PATTERN_161: deep_contracts::Handle = deep_contracts::Handle(&["claim"], false);
static RULE_162: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_161) };
static RULE_163: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_123) };
static PATTERN_164: deep_contracts::Handle = deep_contracts::Handle(&["fix"], false);
static RULE_165: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_164) };
static RULE_166: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(64), unique: false, items: Some(&RULE_6) };
static PATTERN_167: deep_contracts::Program = deep_contracts::Program::new("^[^/\\s]+/[^/\\s]+$");
static RULE_168: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_167) };
static PATTERN_169: deep_contracts::Program = deep_contracts::Program::new("^[0-9]+$");
static RULE_170: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_169) };
static RULE_171: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(1000), unique: false, items: None };
static RULE_172: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(65535.0), exclusive_min: None, exclusive_max: None };
static RULE_173: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_13);
static PATTERN_174: deep_contracts::Handle = deep_contracts::Handle(&["doc"], false);
static RULE_175: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_174) };
static RULE_176: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(100000.0), exclusive_min: None, exclusive_max: None };
static PATTERN_177: deep_contracts::Program = deep_contracts::Program::new("^[0-9a-f]{40,64}$");
static RULE_178: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_177) };
static RULE_179: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_178);
static PATTERN_180: deep_contracts::Program = deep_contracts::Program::new("^[a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*)?$");
static RULE_181: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_180) };
static PATTERN_182: deep_contracts::Program = deep_contracts::Program::new("^\\d+\\.\\d+\\.\\d+([-+][0-9A-Za-z.+-]+)?$");
static RULE_183: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_182) };
static PATTERN_184: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z0-9_.-]*@[1-9][0-9]*$");
static RULE_185: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_184) };
static PATTERN_186: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122), (95, 95)], &[(65, 90), (97, 122), (48, 57), (95, 95)]);
static RULE_187: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_186) };
static PATTERN_188: deep_contracts::Hex = deep_contracts::Hex("ev:", 64);
static RULE_189: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_188) };
static RULE_190: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(1000), unique: false, items: Some(&RULE_189) };
static RULE_191: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(1000), unique: false, items: Some(&RULE_6) };
static PATTERN_192: deep_contracts::Handle = deep_contracts::Handle(&["decision"], false);
static RULE_193: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_192) };
static PATTERN_194: deep_contracts::Program = deep_contracts::Program::new("^(session:[0-9A-Za-z]+|repo:[0-9A-Za-z]+|all)$");
static RULE_195: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_194) };
static PATTERN_196: deep_contracts::Program = deep_contracts::Program::new("^(all|repo:[0-9A-Za-z]+|session:[0-9A-Za-z]+)$");
static RULE_197: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_196) };
static PATTERN_198: deep_contracts::Program = deep_contracts::Program::new("^(core|ext:[^\\s]+)$");
static RULE_199: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_198) };
static PATTERN_200: deep_contracts::Program = deep_contracts::Program::new("^R[1-9][0-9]*$");
static RULE_201: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_200) };
static RULE_202: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(65535.0), exclusive_min: None, exclusive_max: None };
static PATTERN_203: deep_contracts::Word = deep_contracts::Word(&[(48, 57), (65, 90), (97, 122), (95, 95), (46, 46), (45, 45)], &[(48, 57), (65, 90), (97, 122), (95, 95), (46, 46), (47, 47), (64, 64), (43, 43), (45, 45)]);
static RULE_204: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_203, values: Some(&RULE_100) };
static RULE_205: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(-9007199254740991.0), max: Some(9007199254740991.0), exclusive_min: None, exclusive_max: None };
static RULE_206: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_205);
static PATTERN_207: deep_contracts::Program = deep_contracts::Program::new("^[a-z0-9_-]+(\\.[a-z0-9_-]+)*@[1-9][0-9]*$");
static RULE_208: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_207, values: Some(&RULE_4) };
static RULE_209: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: Some(deep_contracts::Format::Ulid), pattern: None };
static RULE_210: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_209);
static PATTERN_211: deep_contracts::Program = deep_contracts::Program::new("^[a-z]+-[0-9a-f]{12}$");
static RULE_212: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_211) };
static RULE_213: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_2) };
static RULE_214: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_100) };
static PATTERN_215: deep_contracts::Hex = deep_contracts::Hex("d1:", 64);
static RULE_216: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_215) };
static PATTERN_217: deep_contracts::Program = deep_contracts::Program::new("^(0|[1-9][0-9]{0,8})$");
static RULE_218: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_217, values: Some(&RULE_216) };
static RULE_219: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(256), unique: false, items: None };
static PATTERN_220: deep_contracts::Program = deep_contracts::Program::new("^[a-z0-9][a-z0-9_-]*/[a-z0-9][a-z0-9_-]*$");
static RULE_221: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_220) };
static RULE_222: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(64), unique: false, items: Some(&RULE_221) };
static PATTERN_223: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (65, 90), (48, 57), (95, 95), (46, 46), (64, 64), (45, 45)]);
static RULE_224: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_223) };
static RULE_225: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(256), unique: false, items: Some(&RULE_224) };
static PATTERN_226: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (65, 90), (48, 57), (95, 95), (46, 46)]);
static RULE_227: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_226) };
static RULE_228: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(256), unique: false, items: Some(&RULE_227) };
static RULE_229: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(256), unique: false, items: Some(&RULE_185) };
static RULE_230: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(1), unique: false, items: None };
static PATTERN_231: deep_contracts::Program = deep_contracts::Program::new("^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)(-(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(\\.(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)?(\\+[0-9A-Za-z-]+(\\.[0-9A-Za-z-]+)*)?$");
static RULE_232: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_231) };
static PATTERN_233: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (48, 57), (95, 95), (46, 46), (45, 45)]);
static RULE_234: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_233) };
static PATTERN_235: deep_contracts::Word = deep_contracts::Word(&[(97, 122)], &[(97, 122), (48, 57), (95, 95), (46, 46), (64, 64), (45, 45)]);
static RULE_236: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_235) };
static RULE_237: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_236) };
static RULE_238: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_234) };
static PATTERN_239: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z_]*:[0-9A-Za-z]+(#[A-Za-z0-9][A-Za-z0-9._-]*)?$");
static RULE_240: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_239) };
static RULE_241: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(64), unique: false, items: Some(&RULE_240) };
static RULE_242: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(1000), unique: false, items: None };
static RULE_243: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_19) };
static RULE_244: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(16), unique: false, items: Some(&RULE_53) };
static PATTERN_245: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z0-9_-]*(\\.[a-z][a-z0-9_-]*)*(:(shared|exclusive))?$");
static RULE_246: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(128), format: None, pattern: Some(&PATTERN_245) };
static RULE_247: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(32), unique: false, items: Some(&RULE_246) };
static PATTERN_248: deep_contracts::Program = deep_contracts::Program::new("^(jobserver|n|none|[1-9][0-9]{0,3})$");
static RULE_249: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(16), format: None, pattern: Some(&PATTERN_248) };
static PATTERN_250: deep_contracts::Program = deep_contracts::Program::new("^-{1,2}[A-Za-z0-9][A-Za-z0-9_.-]*$");
static RULE_251: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(64), format: None, pattern: Some(&PATTERN_250) };
static RULE_252: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(4294967295.0), exclusive_min: None, exclusive_max: None };
static RULE_253: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_252);
static RULE_254: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(64.0), exclusive_min: None, exclusive_max: None };
static RULE_255: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_254);
static RULE_256: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(255.0), exclusive_min: None, exclusive_max: None };
static PATTERN_257: deep_contracts::Word = deep_contracts::Word(&[(65, 90)], &[(65, 90), (48, 57), (95, 95)]);
static RULE_258: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_257, values: None };
static PATTERN_259: deep_contracts::Program = deep_contracts::Program::new("^[^\\s]+$");
static RULE_260: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_259, values: Some(&RULE_3) };
static RULE_261: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(4096), format: None, pattern: None };
static RULE_262: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(256), unique: false, items: Some(&RULE_261) };
static RULE_263: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_259, values: Some(&RULE_262) };
static PATTERN_264: deep_contracts::Program = deep_contracts::Program::new("^[a-z][a-z0-9_-]*(\\.[a-z][a-z0-9_-]*)*$");
static RULE_265: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(128), format: None, pattern: Some(&PATTERN_264) };
static RULE_266: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(32), unique: false, items: Some(&RULE_265) };
static RULE_267: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(65536), format: None, pattern: None };
static RULE_268: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_111) };
static RULE_269: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(64), format: None, pattern: Some(&PATTERN_30) };
static RULE_270: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(1024), format: None, pattern: None };
static PATTERN_271: deep_contracts::Word = deep_contracts::Word(&[(65, 90), (97, 122), (48, 57)], &[(65, 90), (97, 122), (48, 57), (32, 32), (46, 46), (95, 95), (45, 45)]);
static RULE_272: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(64), format: None, pattern: Some(&PATTERN_271) };
static RULE_273: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_272) };
static RULE_274: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_30, values: None };
static RULE_275: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(1024), unique: false, items: Some(&RULE_6) };
static RULE_276: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(1024), unique: false, items: None };
static RULE_277: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_116);
static RULE_278: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_145);
static PATTERN_279: deep_contracts::Program = deep_contracts::Program::new("^(signal:SIG[A-Z0-9]+|requested|crashed)$");
static RULE_280: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_279) };
static RULE_281: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_193);
static RULE_282: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(2147483647.0), exclusive_min: None, exclusive_max: None };
static RULE_283: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_162);
static RULE_284: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_112);
static PATTERN_285: deep_contracts::Program = deep_contracts::Program::new("^(you|rule:[0-9A-Za-z]+)$");
static RULE_286: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_285) };
static RULE_287: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_119);
static PATTERN_288: deep_contracts::Program = deep_contracts::Program::new("^you$");
static RULE_289: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_288) };
static PATTERN_290: deep_contracts::Program = deep_contracts::Program::new("^(session:[0-9A-Za-z]+|repo:[0-9A-Za-z]+|all|you|person:[a-z0-9][a-z0-9-]{0,38})$");
static RULE_291: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_290) };
static RULE_292: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_286);
static PATTERN_293: deep_contracts::Program = deep_contracts::Program::new("^(session:[0-9A-Za-z]+|hook|app|cli|core|mcp:[^\\s]+|ext:[^\\s]+)$");
static RULE_294: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_293) };
static RULE_295: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(4294967295.0), exclusive_min: None, exclusive_max: None };
static PATTERN_296: deep_contracts::Program = deep_contracts::Program::new("^(exact|glob|prefix|pool\\([1-9][0-9]{0,5}\\))$");
static RULE_297: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(16), format: None, pattern: Some(&PATTERN_296) };
static RULE_298: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(1000000.0), exclusive_min: None, exclusive_max: None };
static RULE_299: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_0) };
static RULE_300: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(1.0), max: Some(1000.0), exclusive_min: None, exclusive_max: None };
static PATTERN_301: deep_contracts::Program = deep_contracts::Program::new("^[a-z_]+\\.machine@[0-9]+$");
static RULE_302: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_301) };
static PATTERN_303: deep_contracts::Program = deep_contracts::Program::new("^[a-z0-9][a-z0-9_-]{0,47}(\\.[a-z0-9][a-z0-9_-]{0,47}){0,7}$");
static RULE_304: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_303) };
static PATTERN_305: deep_contracts::Program = deep_contracts::Program::new("^(0|[1-9][0-9]{0,17}|[1-8][0-9]{18}|9[0-1][0-9]{17}|92[0-1][0-9]{16}|922[0-2][0-9]{15}|9223[0-2][0-9]{14}|92233[0-6][0-9]{13}|922337[0-1][0-9]{12}|92233720[0-2][0-9]{10}|922337203[0-5][0-9]{9}|9223372036[0-7][0-9]{8}|92233720368[0-4][0-9]{7}|922337203685[0-3][0-9]{6}|9223372036854[0-6][0-9]{5}|92233720368547[0-6][0-9]{4}|922337203685477[0-4][0-9]{3}|9223372036854775[0-7][0-9]{2}|922337203685477580[0-6][0-9]{0}|9223372036854775807|-([1-9][0-9]{0,17}|[1-8][0-9]{18}|9[0-1][0-9]{17}|92[0-1][0-9]{16}|922[0-2][0-9]{15}|9223[0-2][0-9]{14}|92233[0-6][0-9]{13}|922337[0-1][0-9]{12}|92233720[0-2][0-9]{10}|922337203[0-5][0-9]{9}|9223372036[0-7][0-9]{8}|92233720368[0-4][0-9]{7}|922337203685[0-3][0-9]{6}|9223372036854[0-6][0-9]{5}|92233720368547[0-6][0-9]{4}|922337203685477[0-4][0-9]{3}|9223372036854775[0-7][0-9]{2}|922337203685477580[0-7][0-9]{0}|9223372036854775808))$");
static RULE_306: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_305) };
static PATTERN_307: deep_contracts::Handle = deep_contracts::Handle(&["notice"], false);
static RULE_308: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_307) };
static RULE_309: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_129);
static PATTERN_310: deep_contracts::Hex = deep_contracts::Hex("", 128);
static RULE_311: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(128), format: None, pattern: Some(&PATTERN_310) };
static RULE_312: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(40), format: None, pattern: Some(&PATTERN_111) };
static PATTERN_313: deep_contracts::Program = deep_contracts::Program::new("^session:[0-9A-Za-z]+#[A-Za-z0-9][A-Za-z0-9._-]*$");
static RULE_314: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_313) };
static RULE_315: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(10000), unique: false, items: None };
static PATTERN_316: deep_contracts::Program = deep_contracts::Program::new("^reading:[0-9A-HJKMNP-TV-Z]{26}$");
static RULE_317: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_316) };
static RULE_318: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(100.0), exclusive_min: None, exclusive_max: None };
static PATTERN_319: deep_contracts::Handle = deep_contracts::Handle(&["reading"], false);
static RULE_320: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_319) };
static RULE_321: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(120), format: None, pattern: None };
static RULE_322: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(20), unique: false, items: None };
static PATTERN_323: deep_contracts::Program = deep_contracts::Program::new("^ext:otlp$");
static RULE_324: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_323) };
static RULE_325: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(4096), unique: false, items: None };
static PATTERN_326: deep_contracts::Program = deep_contracts::Program::new("^(session|ask):[0-9A-Za-z._-]+$");
static RULE_327: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_326) };
static PATTERN_328: deep_contracts::Program = deep_contracts::Program::new("^(session|ask)/[0-9A-Za-z._-]+$");
static RULE_329: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_328) };
static PATTERN_330: deep_contracts::Program = deep_contracts::Program::new("^(session|ask|job):[0-9A-Za-z._-]+$");
static RULE_331: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_330) };
static RULE_332: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_282) };
static RULE_333: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(-2147483648.0), max: Some(2147483647.0), exclusive_min: None, exclusive_max: None };
static RULE_334: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_333);
static RULE_335: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: Some(65536), unique: false, items: Some(&RULE_15) };
static PATTERN_336: deep_contracts::Program = deep_contracts::Program::new("^[^=]+$");
static RULE_337: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_336, values: Some(&RULE_15) };
static RULE_338: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(65536), unique: false, items: Some(&RULE_6) };
static RULE_339: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(65536), unique: false, items: Some(&RULE_15) };
static RULE_340: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_144) };
static RULE_341: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(0.0), max: Some(65535000.0), exclusive_min: None, exclusive_max: None };
static PATTERN_342: deep_contracts::Program = deep_contracts::Program::new("^run:[0-9A-Z]{26}$");
static RULE_343: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_342) };
static PATTERN_344: deep_contracts::Program = deep_contracts::Program::new("^ext\\.[a-z0-9][a-z0-9_-]*\\.[a-z][a-z0-9_]*$");
static RULE_345: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_344) };
static RULE_346: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_343);
static RULE_347: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(100.0), max: Some(599.0), exclusive_min: None, exclusive_max: None };
static RULE_348: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_124);
static RULE_349: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(100), unique: false, items: Some(&RULE_6) };
static PATTERN_350: deep_contracts::Program = deep_contracts::Program::new("^(hook|core)$");
static RULE_351: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_350) };
static PATTERN_352: deep_contracts::Program = deep_contracts::Program::new("^[0-9A-Za-z_-]{1,64}$");
static RULE_353: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_352) };
static PATTERN_354: deep_contracts::Hex = deep_contracts::Hex("sha256:", 64);
static RULE_355: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_354) };
static RULE_356: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_186, values: Some(&RULE_202) };
static RULE_357: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(16), unique: false, items: None };
static PATTERN_358: deep_contracts::Handle = deep_contracts::Handle(&["staged"], false);
static RULE_359: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_358) };
static RULE_360: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(1), max: None, unique: false, items: Some(&RULE_5) };
static RULE_361: deep_contracts::MapRule = deep_contracts::MapRule { keys: &PATTERN_17, values: Some(&RULE_6) };
static RULE_362: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: Some(0), max: None, unique: false, items: Some(&RULE_5) };
static PATTERN_363: deep_contracts::Program = deep_contracts::Program::new("^(ev:[0-9a-f]{64}|[0-9a-f]{40})$");
static RULE_364: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_363) };
static PATTERN_365: deep_contracts::Program = deep_contracts::Program::new("^[0-9A-Za-z]+$");
static RULE_366: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_365) };
static PATTERN_367: deep_contracts::Program = deep_contracts::Program::new("^ext\\.[a-z0-9_-]+\\.[a-z][a-z0-9_]*$");
static RULE_368: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_367) };
static PATTERN_369: deep_contracts::Program = deep_contracts::Program::new("^ext:[a-z0-9][a-z0-9_-]*/[a-z0-9][a-z0-9_-]*$");
static RULE_370: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_369) };
static PATTERN_371: deep_contracts::Program = deep_contracts::Program::new("^(app|cli|core)$");
static RULE_372: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_371) };
static PATTERN_373: deep_contracts::Handle = deep_contracts::Handle(&["term"], false);
static RULE_374: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_373) };
static RULE_375: deep_contracts::NumberRule = deep_contracts::NumberRule { min: Some(-1.0), max: Some(9007199254740991.0), exclusive_min: None, exclusive_max: None };
static RULE_376: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_256);
static RULE_377: deep_contracts::Nullable = deep_contracts::Nullable(&RULE_63);
static RULE_378: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_124) };
static PATTERN_379: deep_contracts::Program = deep_contracts::Program::new("^[0-9A-Za-z_-]+$");
static RULE_380: deep_contracts::StringRule = deep_contracts::StringRule { min: Some(1), max: Some(8192), format: None, pattern: Some(&PATTERN_379) };
static PATTERN_381: deep_contracts::Program = deep_contracts::Program::new("^req:[0-9A-Za-z]+#R[1-9][0-9]*$");
static RULE_382: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: Some(8192), format: None, pattern: Some(&PATTERN_381) };
static RULE_383: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_145) };
static RULE_384: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_216) };
static RULE_385: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_381) };
static RULE_386: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_340) };
static RULE_387: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_215) };
static RULE_388: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: None, unique: false, items: Some(&RULE_387) };
static RULE_389: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_127) };
static RULE_390: deep_contracts::StringRule = deep_contracts::StringRule { min: None, max: None, format: None, pattern: Some(&PATTERN_161) };
static RULE_391: deep_contracts::ArrayRule = deep_contracts::ArrayRule { min: None, max: Some(10000), unique: false, items: Some(&RULE_6) };

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AcceptanceStateV;

impl Contract for AcceptanceStateV {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "1").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("1");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AcceptanceStateKind;

impl Contract for AcceptanceStateKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"acceptance.state\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"acceptance.state\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AcceptanceStateWriter;

impl Contract for AcceptanceStateWriter {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"core\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"core\"");
    }
}

deep_contracts::record!(AcceptanceStateData {
    pub issue: String => req, RULE_6;
    pub entry: deep_contracts::Value => req;
} [req entry, req issue]);

deep_contracts::record!(AcceptanceState {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AcceptanceStateKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AcceptanceStateData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(Access {
    pub words: Vec<String> => req, RULE_12;
} [req words]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ActionEnteredKind;

impl Contract for ActionEnteredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"action.entered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"action.entered\"");
    }
}

deep_contracts::record!(ActionEnteredData {
    pub call: String => req, RULE_6;
    pub plugin: String => req, RULE_6;
    pub action: String => req, RULE_6;
    pub request: String => req, RULE_6;
    pub input: deep_contracts::Value => req;
} [req action, req call, req input, req plugin, req request]);

deep_contracts::record!(ActionEntered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ActionEnteredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ActionEnteredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ActionReportedKind;

impl Contract for ActionReportedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"action.reported\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"action.reported\"");
    }
}

deep_contracts::enumeration!(ActionReportedDataVerified ["true" => Ok(Self::True), "false" => Ok(Self::False), "unverified" => Ok(Self::Unverified)]);

deep_contracts::record!(ActionReportedData {
    pub call: String => req, RULE_6;
    pub changed: Vec<String> => req, RULE_13;
    pub verified: ActionReportedDataVerified => req;
    pub checked: Option<String> => req, RULE_14;
    pub error: Option<String> => req, RULE_16;
} [req call, req changed, req checked, req error, req verified]);

deep_contracts::record!(ActionReported {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ActionReportedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ActionReportedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(AdapterCaps {
    pub holdStop: bool => req;
    pub wakeIdle: bool => req;
    pub steer: bool => req;
    pub followUp: bool => req;
    pub answerPermission: bool => req;
    pub nativeTools: bool => req;
    pub mcp: bool => req;
    pub rewrite: bool => req;
    pub editInput: bool => req;
    pub errorTurnHook: bool => req;
    pub startTurn: bool => req;
} [req answerPermission, req editInput, req errorTurnHook, req followUp, req holdStop, req mcp, req nativeTools, req rewrite, req startTurn, req steer, req wakeIdle]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(AdapterCapsV2 {
    pub holdStop: bool => req;
    pub wakeIdle: bool => req;
    pub steer: bool => req;
    pub followUp: bool => req;
    pub answerPermission: bool => req;
    pub nativeTools: bool => req;
    pub mcp: bool => req;
    pub rewrite: bool => req;
    pub editInput: bool => req;
    pub errorTurnHook: bool => req;
    pub startTurn: bool => req;
    pub versionFromProcess: bool => req;
    pub replyUnseen: bool => req;
} [req answerPermission, req editInput, req errorTurnHook, req followUp, req holdStop, req mcp, req nativeTools, req replyUnseen, req rewrite, req startTurn, req steer, req versionFromProcess, req wakeIdle]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(AdapterCapsV3 {
    pub holdStop: bool => req;
    pub wakeIdle: bool => req;
    pub steer: bool => req;
    pub followUp: bool => req;
    pub answerPermission: bool => req;
    pub nativeTools: bool => req;
    pub mcp: bool => req;
    pub rewrite: bool => req;
    pub editInput: bool => req;
    pub errorTurnHook: bool => req;
    pub startTurn: bool => req;
    pub versionFromProcess: bool => req;
    pub replyUnseen: bool => req;
    pub promptUnheld: bool => req;
    pub stopNotifies: bool => req;
} [req answerPermission, req editInput, req errorTurnHook, req followUp, req holdStop, req mcp, req nativeTools, req promptUnheld, req replyUnseen, req rewrite, req startTurn, req steer, req stopNotifies, req versionFromProcess, req wakeIdle]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(AdapterEvent {
    pub agent: String => req, RULE_18;
    pub kind: String => req, RULE_20;
    pub data: deep_contracts::Value => req;
    pub rule: String => req, RULE_22;
} [req agent, req data, req kind, req rule]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsText = String;

pub type AdapterFactsMatch = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsTexts = Vec<String>;

pub type AdapterFactsVersion = String;

deep_contracts::enumeration!(AdapterFactsReach ["model" => Ok(Self::Model), "user" => Ok(Self::User), "debug" => Ok(Self::Debug), "none" => Ok(Self::None)]);

pub type AdapterFactsTextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsDataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsFieldTypes = std::collections::BTreeMap<String, String>;

deep_contracts::record!(AdapterFactsPayload {
    pub required: std::collections::BTreeMap<String, String> => req, RULE_26;
    pub optional: std::collections::BTreeMap<String, String> => req, RULE_26;
    pub tools: std::collections::BTreeMap<String, std::collections::BTreeMap<String, String>> => opt, RULE_28;
} [req optional, req required, opt tools]);

deep_contracts::enumeration!(AdapterFactsToolKind ["shell" => Ok(Self::Shell), "read" => Ok(Self::Read), "edit" => Ok(Self::Edit), "write" => Ok(Self::Write), "search" => Ok(Self::Search), "fetch" => Ok(Self::Fetch), "mcp" => Ok(Self::Mcp), "unknown" => Ok(Self::Unknown)]);

deep_contracts::enumeration!(AdapterFactsStopCause ["sign_in_required" => Ok(Self::SignInRequired), "token_refresh_failed" => Ok(Self::TokenRefreshFailed), "plan_window_spent" => Ok(Self::PlanWindowSpent), "rate_limited" => Ok(Self::RateLimited), "refusal" => Ok(Self::Refusal), "max_turns" => Ok(Self::MaxTurns), "context_overflow" => Ok(Self::ContextOverflow), "tool_schema_rejected" => Ok(Self::ToolSchemaRejected), "agent_crashed" => Ok(Self::AgentCrashed), "timed_out" => Ok(Self::TimedOut), "unknown" => Ok(Self::Unknown)]);

pub type AdapterFactsCauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

deep_contracts::record!(AdapterFactsOriginRule {
    pub prompt: String => opt, RULE_3;
    pub r#match: std::collections::BTreeMap<String, deep_contracts::Value> => opt "match", RULE_29;
    pub from: String => req, RULE_3;
} [req from, opt r#match "match", opt prompt]);

deep_contracts::record!(AdapterFactsHookRuleOriginJoin {
    pub payload: String => req, RULE_3;
    pub transcript: String => req, RULE_3;
} [req payload, req transcript]);

deep_contracts::record!(AdapterFactsHookRuleOrigin {
    pub join: AdapterFactsHookRuleOriginJoin => opt;
    pub rules: Vec<AdapterFactsOriginRule> => req;
    pub otherwise: String => req, RULE_3;
} [opt join, req otherwise, req rules]);

deep_contracts::enumeration!(AdapterFactsHookRuleCall ["kind" => Ok(Self::Kind), "detail" => Ok(Self::Detail)]);

deep_contracts::record!(AdapterFactsHookRuleCause {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsStopCause> => req, RULE_33;
    pub otherwise: AdapterFactsStopCause => req;
} [req field, req otherwise, req values]);

deep_contracts::enumeration!(AdapterFactsHookRuleStateValuesValue ["working" => Ok(Self::Working), "waiting" => Ok(Self::Waiting), "finished" => Ok(Self::Finished)]);

deep_contracts::record!(AdapterFactsHookRuleState {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsHookRuleStateValuesValue> => req, RULE_33;
} [req field, req values]);

deep_contracts::record!(AdapterFactsHookRule {
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsHookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
    pub state: AdapterFactsHookRuleState => opt;
} [opt call, opt cause, opt data, req kind, opt origin, opt state, opt stop]);

deep_contracts::record!(AdapterFactsOperation {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
} [req conformance, req readBy]);

pub type AdapterFactsMarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsSchema;

impl Contract for AdapterFactsSchema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@1\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@1\"");
    }
}

deep_contracts::record!(AdapterFactsHookTimeouts {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub defaultMs: Option<i64> => opt, RULE_37;
    pub perHook: std::collections::BTreeMap<String, i64> => opt, RULE_39;
} [req conformance, opt defaultMs, opt perHook, req readBy]);

deep_contracts::record!(AdapterFactsContinuation {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub cap: i64 => opt, RULE_5;
    pub field: String => opt, RULE_3;
} [opt cap, req conformance, opt field, req readBy]);

deep_contracts::record!(AdapterFactsLaunchSession {
    pub readBy: String => opt, RULE_3;
    pub args: Vec<String> => req, RULE_40;
} [req args, opt readBy]);

deep_contracts::record!(AdapterFactsLaunchReadOnlyJob {
    pub readBy: String => opt, RULE_3;
    pub args: Vec<String> => req, RULE_40;
    pub prompt: String => req, RULE_3;
} [req args, req prompt, opt readBy]);

deep_contracts::record!(AdapterFactsLaunch {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub session: AdapterFactsLaunchSession => opt;
    pub readOnlyJob: AdapterFactsLaunchReadOnlyJob => opt;
} [req conformance, req readBy, opt readOnlyJob, opt session]);

deep_contracts::record!(AdapterFactsModelFamily {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub families: std::collections::BTreeMap<String, String> => req, RULE_42;
} [req conformance, req families, req readBy]);

deep_contracts::record!(AdapterFactsBilling {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub apiKeyVariables: Vec<String> => req, RULE_40;
} [req apiKeyVariables, req conformance, req readBy]);

deep_contracts::enumeration!(AdapterFactsUsageCost ["reported" => Ok(Self::Reported), "estimated" => Ok(Self::Estimated), "unpriced" => Ok(Self::Unpriced)]);

deep_contracts::record!(AdapterFactsUsage {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub cost: AdapterFactsUsageCost => req;
    pub costFrom: String => req, RULE_3;
    pub tokens: String => req, RULE_3;
} [req conformance, req cost, req costFrom, req readBy, req tokens]);

deep_contracts::record!(AdapterFactsQuestionTools {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub tools: Vec<String> => req, RULE_40;
} [req conformance, req readBy, req tools]);

deep_contracts::record!(AdapterFactsTranscripts {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub home: Vec<String> => req, RULE_43;
    pub path: String => req, RULE_3;
    pub archived: String => opt, RULE_3;
} [opt archived, req conformance, req home, req path, req readBy]);

deep_contracts::record!(AdapterFactsAppLinks {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub open: String => req, RULE_3;
} [req conformance, req open, req readBy]);

deep_contracts::record!(AdapterFactsErrorTexts {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub causes: std::collections::BTreeMap<String, AdapterFactsStopCause> => req, RULE_33;
} [req causes, req conformance, req readBy]);

deep_contracts::record!(AdapterFactsEvents {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub versions: std::collections::BTreeMap<String, std::collections::BTreeMap<String, AdapterFactsPayload>> => req, RULE_46;
} [req conformance, req readBy, req versions]);

deep_contracts::record!(AdapterFactsMapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsHookRule => opt;
    pub UserPromptSubmit: AdapterFactsHookRule => opt;
    pub PreToolUse: AdapterFactsHookRule => opt;
    pub PermissionRequest: AdapterFactsHookRule => opt;
    pub PostToolUse: AdapterFactsHookRule => opt;
    pub PostToolUseFailure: AdapterFactsHookRule => opt;
    pub Stop: AdapterFactsHookRule => opt;
    pub StopFailure: AdapterFactsHookRule => opt;
    pub SessionEnd: AdapterFactsHookRule => opt;
    pub SubagentStart: AdapterFactsHookRule => opt;
    pub SubagentStop: AdapterFactsHookRule => opt;
    pub TaskCreated: AdapterFactsHookRule => opt;
    pub TaskCompleted: AdapterFactsHookRule => opt;
    pub Notification: AdapterFactsHookRule => opt;
    pub Elicitation: AdapterFactsHookRule => opt;
    pub ElicitationResult: AdapterFactsHookRule => opt;
    pub TeammateIdle: AdapterFactsHookRule => opt;
    pub WorktreeCreate: AdapterFactsHookRule => opt;
    pub WorktreeRemove: AdapterFactsHookRule => opt;
    pub PreCompact: AdapterFactsHookRule => opt;
    pub PostCompact: AdapterFactsHookRule => opt;
    pub Interrupt: AdapterFactsHookRule => opt;
    pub sessionStart: AdapterFactsHookRule => opt;
    pub sessionEnd: AdapterFactsHookRule => opt;
    pub preToolUse: AdapterFactsHookRule => opt;
    pub postToolUse: AdapterFactsHookRule => opt;
    pub stop: AdapterFactsHookRule => opt;
} [opt Elicitation, opt ElicitationResult, opt Interrupt, opt Notification, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, req common, req conformance, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt stop]);

deep_contracts::record!(AdapterFactsToolKinds {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub tools: std::collections::BTreeMap<String, AdapterFactsToolKind> => req, RULE_47;
    pub prefixes: std::collections::BTreeMap<String, AdapterFactsToolKind> => opt, RULE_47;
    pub otherwise: AdapterFactsToolKind => req;
} [req conformance, req otherwise, opt prefixes, req readBy, req tools]);

deep_contracts::record!(AdapterFactsToolDetailMcp {
    pub tool: String => req, RULE_3;
} [req tool]);

deep_contracts::record!(AdapterFactsToolDetail {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub command: std::collections::BTreeMap<String, String> => opt, RULE_42;
    pub paths: std::collections::BTreeMap<String, String> => opt, RULE_42;
    pub mcp: AdapterFactsToolDetailMcp => opt;
} [opt command, req conformance, opt mcp, opt paths, req readBy]);

deep_contracts::record!(AdapterFactsPatch {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub tools: Vec<String> => req, RULE_40;
    pub command: String => req, RULE_3;
    pub shell: String => req, RULE_3;
} [req command, req conformance, req readBy, req shell, req tools]);

deep_contracts::record!(AdapterFactsTurnWithoutPromptMessageRole {
    pub path: String => req, RULE_3;
    pub value: String => req, RULE_3;
} [req path, req value]);

deep_contracts::record!(AdapterFactsTurnWithoutPrompt {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub payloadField: String => req, RULE_3;
    pub startedBy: Vec<String> => req, RULE_40;
    pub turnEntry: String => req, RULE_3;
    pub turnField: String => req, RULE_3;
    pub messageRole: AdapterFactsTurnWithoutPromptMessageRole => req;
    pub messageText: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, String> => req, RULE_48;
    pub otherwise: String => req, RULE_3;
} [req conformance, req messageRole, req messageText, req otherwise, req payloadField, req readBy, req startedBy, req turnEntry, req turnField, req values]);

deep_contracts::record!(AdapterFactsSignIn {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub args: Vec<String> => req, RULE_40;
    pub signedIn: String => req, RULE_3;
} [req args, req conformance, req readBy, req signedIn]);

deep_contracts::record!(AdapterFactsStopTurn {
    pub payload: String => req, RULE_3;
    pub transcript: String => req, RULE_3;
    pub elsewhere: String => opt, RULE_3;
} [opt elsewhere, req payload, req transcript]);

deep_contracts::record!(AdapterFactsStopCause2Payload {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsStopCause> => req, RULE_33;
} [req field, req values]);

deep_contracts::record!(AdapterFactsStopCause2Errors {
    pub r#match: std::collections::BTreeMap<String, deep_contracts::Value> => req "match", RULE_29;
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsStopCause> => req, RULE_33;
} [req field, req r#match "match", req values]);

deep_contracts::record!(AdapterFactsStopCause2RateLimits {
    pub r#match: std::collections::BTreeMap<String, deep_contracts::Value> => req "match", RULE_29;
    pub reached: String => req, RULE_3;
    pub windows: Vec<String> => req, RULE_40;
    pub used: String => req, RULE_3;
    pub resetsAt: String => req, RULE_3;
    pub toMs: i64 => req, RULE_5;
    pub spent: AdapterFactsStopCause => req;
    pub withoutReset: AdapterFactsStopCause => req;
} [req r#match "match", req reached, req resetsAt, req spent, req toMs, req used, req windows, req withoutReset]);

deep_contracts::record!(AdapterFactsStopCause2 {
    pub readBy: String => opt, RULE_3;
    pub payload: AdapterFactsStopCause2Payload => opt;
    pub errors: AdapterFactsStopCause2Errors => opt;
    pub rateLimits: AdapterFactsStopCause2RateLimits => opt;
    pub otherwise: AdapterFactsStopCause => req;
} [opt errors, req otherwise, opt payload, opt rateLimits, opt readBy]);

deep_contracts::enumeration!(AdapterFactsStopUsageCovers ["turn" => Ok(Self::Turn), "session" => Ok(Self::Session)]);

deep_contracts::record!(AdapterFactsStopUsageRecords {
    pub r#match: std::collections::BTreeMap<String, deep_contracts::Value> => req "match", RULE_29;
    pub has: String => req, RULE_3;
    pub skip: std::collections::BTreeMap<String, deep_contracts::Value> => opt, RULE_29;
    pub once: String => opt, RULE_3;
} [req has, req r#match "match", opt once, opt skip]);

deep_contracts::enumeration!(AdapterFactsStopUsageTake ["sum" => Ok(Self::Sum), "last" => Ok(Self::Last)]);

deep_contracts::record!(AdapterFactsStopUsageCounts {
    pub input: Vec<String> => req, RULE_40;
    pub cached: Vec<String> => req, RULE_40;
    pub output: Vec<String> => req, RULE_40;
} [req cached, req input, req output]);

deep_contracts::record!(AdapterFactsStopUsageModel {
    pub record: String => opt, RULE_3;
    pub payload: String => opt, RULE_3;
} [opt payload, opt record]);

deep_contracts::record!(AdapterFactsStopUsageContextFill {
    pub used: Vec<String> => req, RULE_40;
    pub window: String => req, RULE_3;
} [req used, req window]);

deep_contracts::record!(AdapterFactsStopUsage {
    pub readBy: String => opt, RULE_3;
    pub covers: AdapterFactsStopUsageCovers => req;
    pub records: AdapterFactsStopUsageRecords => req;
    pub take: AdapterFactsStopUsageTake => req;
    pub counts: AdapterFactsStopUsageCounts => req;
    pub exact: bool => req;
    pub model: AdapterFactsStopUsageModel => req;
    pub contextFill: AdapterFactsStopUsageContextFill => opt;
} [opt contextFill, req counts, req covers, req exact, req model, opt readBy, req records, req take]);

deep_contracts::record!(AdapterFactsStop {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub turn: AdapterFactsStopTurn => req;
    pub cause: AdapterFactsStopCause2 => req;
    pub usage: AdapterFactsStopUsage => req;
} [req cause, req conformance, req readBy, req turn, req usage]);

deep_contracts::record!(AdapterFactsTaskList {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub tool: String => req, RULE_3;
    pub items: String => req, RULE_3;
    pub text: String => req, RULE_3;
    pub status: String => req, RULE_3;
    pub open: Vec<String> => req, RULE_40;
} [req conformance, req items, req open, req readBy, req status, req text, req tool]);

deep_contracts::record!(AdapterFactsTokenizer {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub name: String => req, RULE_3;
    pub package: String => req, RULE_3;
    pub version: String => req, RULE_35;
} [req conformance, req name, req package, req readBy, req version]);

deep_contracts::record!(AdapterFactsModsSince {
    pub terminal: String => req, RULE_35;
    pub desktop: String => req, RULE_35;
} [req desktop, req terminal]);

deep_contracts::record!(AdapterFactsModsValidate {
    pub args: Vec<String> => req, RULE_40;
    pub hooks: String => req, RULE_3;
    pub calls: String => req, RULE_3;
} [req args, req calls, req hooks]);

deep_contracts::record!(AdapterFactsModsOverrides {
    pub event: String => req, RULE_3;
    pub past: String => req, RULE_3;
} [req event, req past]);

deep_contracts::enumeration!(AdapterFactsModsHoldsWhenItemCase ["managed" => Ok(Self::Managed), "login" => Ok(Self::Login), "plan" => Ok(Self::Plan), "interactive" => Ok(Self::Interactive)]);

deep_contracts::record!(AdapterFactsModsHoldsWhenItem {
    pub case: AdapterFactsModsHoldsWhenItemCase => req;
    pub text: String => req, RULE_3;
    pub subscriptionTypes: Vec<String> => opt, RULE_40;
    pub mode: String => opt, RULE_3;
    pub since: String => opt, RULE_35;
    pub tools: Vec<String> => opt, RULE_40;
} [req case, opt mode, opt since, opt subscriptionTypes, req text, opt tools]);

deep_contracts::record!(AdapterFactsMods {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub since: AdapterFactsModsSince => req;
    pub validate: AdapterFactsModsValidate => req;
    pub overrides: AdapterFactsModsOverrides => req;
    pub promptCalls: Vec<String> => req, RULE_40;
    pub holdsWhen: Vec<AdapterFactsModsHoldsWhenItem> => req;
} [req conformance, req holdsWhen, req overrides, req promptCalls, req readBy, req since, req validate]);

deep_contracts::record!(AdapterFactsContextOutputEventsValue {
    pub additionalContext: AdapterFactsReach => req;
    pub systemMessage: AdapterFactsReach => req;
    pub stdout: AdapterFactsReach => req;
    pub stderr: AdapterFactsReach => req;
    pub stderrOnBlock: AdapterFactsReach => req;
} [req additionalContext, req stderr, req stderrOnBlock, req stdout, req systemMessage]);

deep_contracts::record!(AdapterFactsContextOutput {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub capChars: i64 => req, RULE_49;
    pub previewChars: i64 => req, RULE_49;
    pub versions: Vec<String> => req, RULE_36;
    pub source: String => req, RULE_3;
    pub events: std::collections::BTreeMap<String, AdapterFactsContextOutputEventsValue> => req, RULE_51;
} [req capChars, req conformance, req events, req previewChars, req readBy, req source, req versions]);

deep_contracts::enumeration!(AdapterFactsEntriesMcpFormat ["json" => Ok(Self::Json), "toml" => Ok(Self::Toml)]);

deep_contracts::record!(AdapterFactsEntriesMcpTransportsStdio {
    pub r#type: String => opt "type", RULE_52;
    pub fields: Vec<String> => req, RULE_54;
    pub names: std::collections::BTreeMap<String, String> => opt, RULE_55;
    pub commandArray: bool => opt;
} [opt commandArray, req fields, opt names, opt r#type "type"]);

deep_contracts::record!(AdapterFactsEntriesMcpTransports {
    pub stdio: AdapterFactsEntriesMcpTransportsStdio => opt;
    pub http: AdapterFactsEntriesMcpTransportsStdio => opt;
} [opt http, opt stdio]);

deep_contracts::enumeration!(AdapterFactsEntriesMcpRefusedItemTransport ["stdio" => Ok(Self::Stdio), "http" => Ok(Self::Http)]);

deep_contracts::record!(AdapterFactsEntriesMcpRefusedItem {
    pub transport: AdapterFactsEntriesMcpRefusedItemTransport => req;
    pub field: String => req, RULE_52;
    pub reason: String => opt, RULE_6;
} [req field, opt reason, req transport]);

deep_contracts::record!(AdapterFactsEntriesMcp {
    pub file: String => req, RULE_6;
    pub format: AdapterFactsEntriesMcpFormat => req;
    pub key: String => req, RULE_53;
    pub perProject: String => opt, RULE_53;
    pub transports: AdapterFactsEntriesMcpTransports => req;
    pub refused: Vec<AdapterFactsEntriesMcpRefusedItem> => req, RULE_56;
    pub list: Vec<String> => opt, RULE_54;
} [req file, req format, req key, opt list, opt perProject, req refused, req transports]);

deep_contracts::record!(AdapterFactsEntriesSkills {
    pub write: String => req, RULE_6;
    pub readFrom: Vec<String> => req, RULE_54;
} [req readFrom, req write]);

deep_contracts::record!(AdapterFactsEntries {
    pub readBy: String => opt, RULE_6;
    pub name: String => req, RULE_52;
    pub home: String => opt, RULE_6;
    pub mcp: AdapterFactsEntriesMcp => opt;
    pub skills: AdapterFactsEntriesSkills => opt;
} [opt home, opt mcp, req name, opt readBy, opt skills]);

deep_contracts::record!(AdapterFactsDaemonPicksUpValue {
    pub hooks_json: bool => req "hooks.json";
    pub mcp_servers: bool => req;
    pub readBy: String => opt, RULE_6;
} [req hooks_json "hooks.json", req mcp_servers, opt readBy]);

deep_contracts::record!(AdapterFactsDaemon {
    pub readBy: String => opt, RULE_6;
    pub restart: Vec<String> => req, RULE_54;
    pub picksUp: std::collections::BTreeMap<String, AdapterFactsDaemonPicksUpValue> => req, RULE_57;
} [req picksUp, opt readBy, req restart]);

deep_contracts::record!(AdapterFacts {
    pub schema: AdapterFactsSchema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsLaunch => req;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsMapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req modelFamily, opt mods, opt patch, req questionTools, opt readUsage, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV10Text = String;

pub type AdapterFactsV10Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV10Texts = Vec<String>;

pub type AdapterFactsV10Version = String;

pub type AdapterFactsV10TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV10DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV10FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV10Payload = AdapterFactsPayload;

pub type AdapterFactsV10ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV10StopCause = AdapterFactsStopCause;

pub type AdapterFactsV10CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV10OriginRule = AdapterFactsOriginRule;

deep_contracts::record!(AdapterFactsV10HookRuleBy {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsV10ValueRule> => req, RULE_33;
} [req field, req values]);

deep_contracts::record!(AdapterFactsV10HookRule {
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsHookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
    pub by: AdapterFactsV10HookRuleBy => opt;
} [opt by, opt call, opt cause, opt data, req kind, opt origin, opt stop]);

deep_contracts::record!(AdapterFactsV10ValueRule {
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsHookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
} [opt call, opt cause, opt data, req kind, opt origin, opt stop]);

pub type AdapterFactsV10Operation = AdapterFactsOperation;

pub type AdapterFactsV10MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV10Schema;

impl Contract for AdapterFactsV10Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@10\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@10\"");
    }
}

deep_contracts::record!(AdapterFactsV10Continuation {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub cap: i64 => opt, RULE_5;
    pub field: String => opt, RULE_3;
    pub hook: String => opt, RULE_3;
} [opt cap, req conformance, opt field, opt hook, req readBy]);

deep_contracts::record!(AdapterFactsV10Transcripts {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub home: Vec<String> => req, RULE_43;
    pub path: String => req, RULE_3;
} [req conformance, req home, req path, req readBy]);

deep_contracts::record!(AdapterFactsV10Events {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub versions: std::collections::BTreeMap<String, std::collections::BTreeMap<String, AdapterFactsPayload>> => req, RULE_60;
} [req conformance, req readBy, req versions]);

deep_contracts::record!(AdapterFactsV10Mapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsV10HookRule => opt;
    pub UserPromptSubmit: AdapterFactsV10HookRule => opt;
    pub PreToolUse: AdapterFactsV10HookRule => opt;
    pub PermissionRequest: AdapterFactsV10HookRule => opt;
    pub PostToolUse: AdapterFactsV10HookRule => opt;
    pub PostToolUseFailure: AdapterFactsV10HookRule => opt;
    pub Stop: AdapterFactsV10HookRule => opt;
    pub StopFailure: AdapterFactsV10HookRule => opt;
    pub SessionEnd: AdapterFactsV10HookRule => opt;
    pub SubagentStart: AdapterFactsV10HookRule => opt;
    pub SubagentStop: AdapterFactsV10HookRule => opt;
    pub TaskCreated: AdapterFactsV10HookRule => opt;
    pub TaskCompleted: AdapterFactsV10HookRule => opt;
    pub TeammateIdle: AdapterFactsV10HookRule => opt;
    pub WorktreeCreate: AdapterFactsV10HookRule => opt;
    pub WorktreeRemove: AdapterFactsV10HookRule => opt;
    pub PreCompact: AdapterFactsV10HookRule => opt;
    pub PostCompact: AdapterFactsV10HookRule => opt;
    pub Interrupt: AdapterFactsV10HookRule => opt;
    pub sessionStart: AdapterFactsV10HookRule => opt;
    pub sessionEnd: AdapterFactsV10HookRule => opt;
    pub preToolUse: AdapterFactsV10HookRule => opt;
    pub postToolUse: AdapterFactsV10HookRule => opt;
    pub stop: AdapterFactsV10HookRule => opt;
    pub session_start: AdapterFactsV10HookRule => opt;
    pub session_shutdown: AdapterFactsV10HookRule => opt;
    pub input: AdapterFactsV10HookRule => opt;
    pub tool_call: AdapterFactsV10HookRule => opt;
    pub tool_result: AdapterFactsV10HookRule => opt;
    pub agent_start: AdapterFactsV10HookRule => opt;
    pub agent_end: AdapterFactsV10HookRule => opt;
    pub agent_before_settle: AdapterFactsV10HookRule => opt;
    pub agent_settled: AdapterFactsV10HookRule => opt;
    pub agent_turn_before: AdapterFactsV10HookRule => opt "agent.turn.before";
    pub agent_turn_after: AdapterFactsV10HookRule => opt "agent.turn.after";
    pub agent_permission_before: AdapterFactsV10HookRule => opt "agent.permission.before";
    pub agent_permission_after: AdapterFactsV10HookRule => opt "agent.permission.after";
} [opt Interrupt, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, opt agent_permission_after "agent.permission.after", opt agent_permission_before "agent.permission.before", opt agent_turn_after "agent.turn.after", opt agent_turn_before "agent.turn.before", opt agent_before_settle, opt agent_end, opt agent_settled, opt agent_start, req common, req conformance, opt input, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt session_shutdown, opt session_start, opt stop, opt tool_call, opt tool_result]);

deep_contracts::record!(AdapterFactsV10Install {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub source: String => req, RULE_3;
} [req conformance, req readBy, req source]);

deep_contracts::enumeration!(AdapterFactsV10ProvidersValueHooks ["own" => Ok(Self::Own), "plugin" => Ok(Self::Plugin)]);

deep_contracts::record!(AdapterFactsV10ProvidersValue {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub hooks: AdapterFactsV10ProvidersValueHooks => req;
    pub bridge: String => opt, RULE_62;
    pub permissions: String => opt, RULE_3;
    pub modelCheck: String => opt, RULE_3;
    pub timeouts: std::collections::BTreeMap<String, i64> => opt, RULE_65;
} [opt bridge, req conformance, req hooks, opt modelCheck, opt permissions, req readBy, opt timeouts]);

deep_contracts::record!(AdapterFactsV10 {
    pub schema: AdapterFactsV10Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsV10Continuation => req;
    pub launch: AdapterFactsLaunch => req;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsV10Transcripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV10Events => req;
    pub mapping: AdapterFactsV10Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub install: AdapterFactsV10Install => opt;
    pub providers: std::collections::BTreeMap<String, AdapterFactsV10ProvidersValue> => opt, RULE_67;
} [req agent, req appLinks, req billing, opt classifyStop, req continuation, req errorTexts, req events, req hookTimeouts, opt install, req launch, req mapping, req modelFamily, opt patch, opt providers, req questionTools, opt readUsage, req schema, opt signIn, opt skills, opt stop, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV11Text = String;

pub type AdapterFactsV11Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV11Texts = Vec<String>;

pub type AdapterFactsV11Version = String;

pub type AdapterFactsV11TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV11DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV11FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV11Payload = AdapterFactsPayload;

pub type AdapterFactsV11ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV11StopCause = AdapterFactsStopCause;

pub type AdapterFactsV11CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV11OriginRule = AdapterFactsOriginRule;

deep_contracts::record!(AdapterFactsV11HookRuleBy {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsV11ValueRule> => req, RULE_33;
} [req field, req values]);

deep_contracts::record!(AdapterFactsV11HookRule {
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsHookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
    pub by: AdapterFactsV11HookRuleBy => opt;
} [opt by, opt call, opt cause, opt data, req kind, opt origin, opt stop]);

pub type AdapterFactsV11ValueRule = AdapterFactsV10ValueRule;

pub type AdapterFactsV11Operation = AdapterFactsOperation;

pub type AdapterFactsV11MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV11Schema;

impl Contract for AdapterFactsV11Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@11\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@11\"");
    }
}

deep_contracts::record!(AdapterFactsV11Mapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsV11HookRule => opt;
    pub UserPromptSubmit: AdapterFactsV11HookRule => opt;
    pub PreToolUse: AdapterFactsV11HookRule => opt;
    pub PermissionRequest: AdapterFactsV11HookRule => opt;
    pub PostToolUse: AdapterFactsV11HookRule => opt;
    pub PostToolUseFailure: AdapterFactsV11HookRule => opt;
    pub Stop: AdapterFactsV11HookRule => opt;
    pub StopFailure: AdapterFactsV11HookRule => opt;
    pub SessionEnd: AdapterFactsV11HookRule => opt;
    pub SubagentStart: AdapterFactsV11HookRule => opt;
    pub SubagentStop: AdapterFactsV11HookRule => opt;
    pub TaskCreated: AdapterFactsV11HookRule => opt;
    pub TaskCompleted: AdapterFactsV11HookRule => opt;
    pub TeammateIdle: AdapterFactsV11HookRule => opt;
    pub WorktreeCreate: AdapterFactsV11HookRule => opt;
    pub WorktreeRemove: AdapterFactsV11HookRule => opt;
    pub PreCompact: AdapterFactsV11HookRule => opt;
    pub PostCompact: AdapterFactsV11HookRule => opt;
    pub Interrupt: AdapterFactsV11HookRule => opt;
    pub sessionStart: AdapterFactsV11HookRule => opt;
    pub sessionEnd: AdapterFactsV11HookRule => opt;
    pub preToolUse: AdapterFactsV11HookRule => opt;
    pub postToolUse: AdapterFactsV11HookRule => opt;
    pub stop: AdapterFactsV11HookRule => opt;
    pub session_start: AdapterFactsV11HookRule => opt;
    pub session_shutdown: AdapterFactsV11HookRule => opt;
    pub input: AdapterFactsV11HookRule => opt;
    pub tool_call: AdapterFactsV11HookRule => opt;
    pub tool_result: AdapterFactsV11HookRule => opt;
    pub agent_start: AdapterFactsV11HookRule => opt;
    pub agent_end: AdapterFactsV11HookRule => opt;
    pub agent_before_settle: AdapterFactsV11HookRule => opt;
    pub agent_settled: AdapterFactsV11HookRule => opt;
    pub agent_turn_before: AdapterFactsV11HookRule => opt "agent.turn.before";
    pub agent_turn_after: AdapterFactsV11HookRule => opt "agent.turn.after";
    pub agent_permission_before: AdapterFactsV11HookRule => opt "agent.permission.before";
    pub agent_permission_after: AdapterFactsV11HookRule => opt "agent.permission.after";
} [opt Interrupt, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, opt agent_permission_after "agent.permission.after", opt agent_permission_before "agent.permission.before", opt agent_turn_after "agent.turn.after", opt agent_turn_before "agent.turn.before", opt agent_before_settle, opt agent_end, opt agent_settled, opt agent_start, req common, req conformance, opt input, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt session_shutdown, opt session_start, opt stop, opt tool_call, opt tool_result]);

deep_contracts::record!(AdapterFactsV11Process {
    pub readBy: String => req, RULE_3;
    pub binary: String => req, RULE_3;
    pub commandLines: Vec<String> => opt, RULE_40;
} [req binary, opt commandLines, req readBy]);

deep_contracts::record!(AdapterFactsV11ProvidersValueModes {
    pub asks: Vec<String> => req, RULE_40;
    pub approvesOwnCalls: Vec<String> => req, RULE_40;
} [req approvesOwnCalls, req asks]);

deep_contracts::record!(AdapterFactsV11ProvidersValue {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub hooks: AdapterFactsV10ProvidersValueHooks => req;
    pub bridge: String => opt, RULE_62;
    pub permissions: String => opt, RULE_3;
    pub modes: AdapterFactsV11ProvidersValueModes => opt;
    pub modelCheck: String => opt, RULE_3;
    pub timeouts: std::collections::BTreeMap<String, i64> => opt, RULE_65;
} [opt bridge, req conformance, req hooks, opt modelCheck, opt modes, opt permissions, req readBy, opt timeouts]);

deep_contracts::record!(AdapterFactsV11 {
    pub schema: AdapterFactsV11Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsV10Continuation => req;
    pub launch: AdapterFactsLaunch => req;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsV10Transcripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV10Events => req;
    pub mapping: AdapterFactsV11Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub install: AdapterFactsV10Install => opt;
    pub providers: std::collections::BTreeMap<String, AdapterFactsV11ProvidersValue> => opt, RULE_67;
} [req agent, req appLinks, req billing, opt classifyStop, req continuation, req errorTexts, req events, req hookTimeouts, opt install, req launch, req mapping, req modelFamily, opt patch, opt process, opt providers, req questionTools, opt readUsage, req schema, opt signIn, opt skills, opt stop, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV12Text = String;

pub type AdapterFactsV12Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV12Texts = Vec<String>;

pub type AdapterFactsV12Version = String;

pub type AdapterFactsV12Reach = AdapterFactsReach;

pub type AdapterFactsV12TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV12DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV12FieldTypes = std::collections::BTreeMap<String, String>;

deep_contracts::record!(AdapterFactsV12Payload {
    pub required: std::collections::BTreeMap<String, String> => req, RULE_26;
    pub optional: std::collections::BTreeMap<String, String> => req, RULE_26;
    pub tools: std::collections::BTreeMap<String, std::collections::BTreeMap<String, String>> => opt, RULE_28;
    pub values: std::collections::BTreeMap<String, Vec<String>> => opt, RULE_68;
} [req optional, req required, opt tools, opt values]);

pub type AdapterFactsV12ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV12StopCause = AdapterFactsStopCause;

pub type AdapterFactsV12CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

deep_contracts::record!(AdapterFactsV12OriginRule {
    pub prompt: String => opt, RULE_3;
    pub r#match: std::collections::BTreeMap<String, deep_contracts::Value> => opt "match", RULE_29;
    pub from: String => req, RULE_3;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_70;
} [opt data, req from, opt r#match "match", opt prompt]);

deep_contracts::record!(AdapterFactsV12HookRuleOrigin {
    pub join: AdapterFactsHookRuleOriginJoin => opt;
    pub rules: Vec<AdapterFactsV12OriginRule> => req;
    pub otherwise: String => req, RULE_3;
} [opt join, req otherwise, req rules]);

deep_contracts::record!(AdapterFactsV12HookRule {
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsV12HookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
    pub state: AdapterFactsHookRuleState => opt;
} [opt call, opt cause, opt data, req kind, opt origin, opt state, opt stop]);

pub type AdapterFactsV12Operation = AdapterFactsOperation;

pub type AdapterFactsV12MarkerMap = std::collections::BTreeMap<String, String>;

deep_contracts::enumeration!(AdapterFactsV12RetryCause ["overloaded" => Ok(Self::Overloaded), "rate_limited" => Ok(Self::RateLimited), "server_error" => Ok(Self::ServerError), "connection" => Ok(Self::Connection), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryHome {
    pub dir: String => req, RULE_3;
    pub env: String => opt, RULE_3;
} [req dir, opt env]);

deep_contracts::enumeration!(AdapterFactsV12RuleLoadEntryWalkFrom ["root" => Ok(Self::Root), "project" => Ok(Self::Project)]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryWalk {
    pub from: AdapterFactsV12RuleLoadEntryWalkFrom => req;
    pub markers: Vec<String> => opt, RULE_40;
    pub markersKey: String => opt, RULE_3;
} [req from, opt markers, opt markersKey]);

deep_contracts::enumeration!(AdapterFactsV12RuleLoadEntrySetsItemPick ["all" => Ok(Self::All), "first" => Ok(Self::First)]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntrySetsItem {
    pub name: String => req, RULE_3;
    pub files: Vec<String> => req, RULE_43;
    pub pick: AdapterFactsV12RuleLoadEntrySetsItemPick => req;
    pub moreKey: String => opt, RULE_3;
} [req files, opt moreKey, req name, req pick]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntrySetting {
    pub name: String => req, RULE_3;
    pub file: String => req, RULE_3;
    pub keys: Vec<String> => req, RULE_43;
    pub default: String => req, RULE_3;
} [req default, req file, req keys, req name]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryModesValue {
    pub sets: Vec<String> => req, RULE_40;
    pub shadows: std::collections::BTreeMap<String, String> => opt, RULE_71;
    pub user: bool => req;
} [req sets, opt shadows, req user]);

deep_contracts::enumeration!(AdapterFactsV12RuleLoadEntryCapPer ["file" => Ok(Self::File), "project" => Ok(Self::Project)]);

deep_contracts::enumeration!(AdapterFactsV12RuleLoadEntryCapPast ["cut" => Ok(Self::Cut), "skipped" => Ok(Self::Skipped)]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryCap {
    pub maxBytes: i64 => req, RULE_5;
    pub per: AdapterFactsV12RuleLoadEntryCapPer => req;
    pub past: AdapterFactsV12RuleLoadEntryCapPast => req;
    pub key: String => opt, RULE_3;
    pub file: String => opt, RULE_3;
} [opt file, opt key, req maxBytes, req past, req per]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryMemoryIndex {
    pub file: String => req, RULE_3;
    pub maxLines: i64 => req, RULE_5;
    pub maxBytes: i64 => req, RULE_5;
} [req file, req maxBytes, req maxLines]);

deep_contracts::enumeration!(AdapterFactsV12RuleLoadEntryStopsItemCause ["untrusted" => Ok(Self::Untrusted)]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryStopsItem {
    pub cause: AdapterFactsV12RuleLoadEntryStopsItemCause => req;
    pub file: String => req, RULE_3;
    pub key: String => req, RULE_3;
    pub value: String => req, RULE_3;
} [req cause, req file, req key, req value]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntryLoadEvent {
    pub hook: String => req, RULE_3;
    pub file: String => req, RULE_3;
    pub reason: String => opt, RULE_3;
    pub silent: Vec<String> => opt, RULE_40;
} [req file, req hook, opt reason, opt silent]);

deep_contracts::record!(AdapterFactsV12RuleLoadEntry {
    pub versions: Vec<String> => req, RULE_36;
    pub source: String => req, RULE_3;
    pub home: AdapterFactsV12RuleLoadEntryHome => req;
    pub walk: AdapterFactsV12RuleLoadEntryWalk => req;
    pub sets: Vec<AdapterFactsV12RuleLoadEntrySetsItem> => req;
    pub user: AdapterFactsV12RuleLoadEntrySetsItem => req;
    pub setting: Option<AdapterFactsV12RuleLoadEntrySetting> => req;
    pub modes: std::collections::BTreeMap<String, AdapterFactsV12RuleLoadEntryModesValue> => req, RULE_72;
    pub cap: Option<AdapterFactsV12RuleLoadEntryCap> => req;
    pub memoryIndex: Option<AdapterFactsV12RuleLoadEntryMemoryIndex> => req;
    pub stops: Vec<AdapterFactsV12RuleLoadEntryStopsItem> => req;
    pub loadEvent: Option<AdapterFactsV12RuleLoadEntryLoadEvent> => req;
} [req cap, req home, req loadEvent, req memoryIndex, req modes, req sets, req setting, req source, req stops, req user, req versions, req walk]);

deep_contracts::record!(AdapterFactsV12ToolResultEntryResult {
    pub chars: i64 => opt, RULE_5;
    pub tokens: i64 => opt, RULE_5;
    pub bytes: i64 => opt, RULE_5;
    pub past: String => req, RULE_3;
} [opt bytes, opt chars, req past, opt tokens]);

deep_contracts::record!(AdapterFactsV12ToolResultEntry {
    pub versions: Vec<String> => req, RULE_36;
    pub result: AdapterFactsV12ToolResultEntryResult => req;
    pub error: AdapterFactsV12ToolResultEntryResult => req;
    pub source: String => req, RULE_3;
} [req error, req result, req source, req versions]);

deep_contracts::record!(AdapterFactsV12McpHandshakeEntry {
    pub versions: Vec<String> => req, RULE_36;
    pub revision: String => req, RULE_74;
    pub request: String => req, RULE_76;
} [req request, req revision, req versions]);

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV12Schema;

impl Contract for AdapterFactsV12Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@12\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@12\"");
    }
}

deep_contracts::record!(AdapterFactsV12RoutesNetwork {
    pub readBy: String => req, RULE_3;
    pub measured: String => req, RULE_3;
    pub hookOverheadMs: i64 => req, RULE_5;
    pub failOpenMs: i64 => req, RULE_5;
} [req failOpenMs, req hookOverheadMs, req measured, req readBy]);

deep_contracts::record!(AdapterFactsV12Routes {
    pub network: AdapterFactsV12RoutesNetwork => req;
} [req network]);

deep_contracts::record!(AdapterFactsV12LaunchStartedSkippingBy {
    pub readBy: String => opt, RULE_3;
    pub versions: std::collections::BTreeMap<String, Vec<String>> => req, RULE_77;
} [opt readBy, req versions]);

deep_contracts::record!(AdapterFactsV12LaunchStartedTrust {
    pub readBy: String => opt, RULE_3;
    pub file: String => req, RULE_3;
    pub homeFile: String => req, RULE_3;
    pub set: String => req, RULE_3;
} [req file, req homeFile, opt readBy, req set]);

deep_contracts::record!(AdapterFactsV12LaunchStarted {
    pub readBy: String => opt, RULE_3;
    pub args: Vec<String> => req, RULE_40;
    pub asks: String => req, RULE_3;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_42;
    pub skipping: Vec<String> => req, RULE_40;
    pub skippingBy: AdapterFactsV12LaunchStartedSkippingBy => opt;
    pub nested: Vec<String> => req, RULE_40;
    pub home: String => req, RULE_3;
    pub defaultHome: String => req, RULE_3;
    pub trust: AdapterFactsV12LaunchStartedTrust => opt;
} [req args, req asks, req defaultHome, req home, req modes, req nested, opt readBy, req skipping, opt skippingBy, opt trust]);

deep_contracts::record!(AdapterFactsV12Launch {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub session: AdapterFactsLaunchSession => opt;
    pub readOnlyJob: AdapterFactsLaunchReadOnlyJob => opt;
    pub started: AdapterFactsV12LaunchStarted => opt;
} [req conformance, req readBy, opt readOnlyJob, opt session, opt started]);

deep_contracts::record!(AdapterFactsV12SandboxVersionsValueWalls {
    pub writes: String => opt, RULE_3;
    pub credentials: String => opt, RULE_3;
    pub network: String => opt, RULE_3;
} [opt credentials, opt network, opt writes]);

deep_contracts::record!(AdapterFactsV12SandboxVersionsValueWayOut {
    pub call: String => req, RULE_3;
    pub setting: String => req, RULE_3;
    pub off: bool => req;
} [req call, req off, req setting]);

deep_contracts::record!(AdapterFactsV12SandboxVersionsValue {
    pub settings: String => opt, RULE_3;
    pub args: Vec<String> => opt, RULE_40;
    pub modes: std::collections::BTreeMap<String, String> => opt, RULE_42;
    pub walls: AdapterFactsV12SandboxVersionsValueWalls => req;
    pub wayOut: AdapterFactsV12SandboxVersionsValueWayOut => req;
} [opt args, opt modes, opt settings, req walls, req wayOut]);

deep_contracts::record!(AdapterFactsV12Sandbox {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub versions: std::collections::BTreeMap<String, AdapterFactsV12SandboxVersionsValue> => req, RULE_79;
} [req conformance, req readBy, req versions]);

deep_contracts::record!(AdapterFactsV12Events {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub versions: std::collections::BTreeMap<String, std::collections::BTreeMap<String, AdapterFactsV12Payload>> => req, RULE_46;
} [req conformance, req readBy, req versions]);

deep_contracts::record!(AdapterFactsV12Mapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsV12HookRule => opt;
    pub UserPromptSubmit: AdapterFactsV12HookRule => opt;
    pub PreToolUse: AdapterFactsV12HookRule => opt;
    pub PermissionRequest: AdapterFactsV12HookRule => opt;
    pub PostToolUse: AdapterFactsV12HookRule => opt;
    pub PostToolUseFailure: AdapterFactsV12HookRule => opt;
    pub Stop: AdapterFactsV12HookRule => opt;
    pub StopFailure: AdapterFactsV12HookRule => opt;
    pub SessionEnd: AdapterFactsV12HookRule => opt;
    pub SubagentStart: AdapterFactsV12HookRule => opt;
    pub SubagentStop: AdapterFactsV12HookRule => opt;
    pub TaskCreated: AdapterFactsV12HookRule => opt;
    pub TaskCompleted: AdapterFactsV12HookRule => opt;
    pub Notification: AdapterFactsV12HookRule => opt;
    pub Elicitation: AdapterFactsV12HookRule => opt;
    pub ElicitationResult: AdapterFactsV12HookRule => opt;
    pub TeammateIdle: AdapterFactsV12HookRule => opt;
    pub WorktreeCreate: AdapterFactsV12HookRule => opt;
    pub WorktreeRemove: AdapterFactsV12HookRule => opt;
    pub PreCompact: AdapterFactsV12HookRule => opt;
    pub PostCompact: AdapterFactsV12HookRule => opt;
    pub Interrupt: AdapterFactsV12HookRule => opt;
    pub sessionStart: AdapterFactsV12HookRule => opt;
    pub sessionEnd: AdapterFactsV12HookRule => opt;
    pub preToolUse: AdapterFactsV12HookRule => opt;
    pub postToolUse: AdapterFactsV12HookRule => opt;
    pub stop: AdapterFactsV12HookRule => opt;
} [opt Elicitation, opt ElicitationResult, opt Interrupt, opt Notification, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, req common, req conformance, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt stop]);

deep_contracts::record!(AdapterFactsV12StopCause2Payload {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsStopCause> => req, RULE_33;
    pub reasons: std::collections::BTreeMap<String, String> => opt, RULE_42;
} [req field, opt reasons, req values]);

deep_contracts::record!(AdapterFactsV12StopCause2 {
    pub readBy: String => opt, RULE_3;
    pub payload: AdapterFactsV12StopCause2Payload => opt;
    pub errors: AdapterFactsStopCause2Errors => opt;
    pub rateLimits: AdapterFactsStopCause2RateLimits => opt;
    pub otherwise: AdapterFactsStopCause => req;
} [opt errors, req otherwise, opt payload, opt rateLimits, opt readBy]);

deep_contracts::record!(AdapterFactsV12Stop {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub turn: AdapterFactsStopTurn => req;
    pub cause: AdapterFactsV12StopCause2 => req;
    pub usage: AdapterFactsStopUsage => req;
} [req cause, req conformance, req readBy, req turn, req usage]);

deep_contracts::record!(AdapterFactsV12JobResultVersionsValue {
    pub stops: std::collections::BTreeMap<String, AdapterFactsStopCause> => req, RULE_33;
} [req stops]);

deep_contracts::record!(AdapterFactsV12JobResult {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub field: String => req, RULE_3;
    pub versions: std::collections::BTreeMap<String, AdapterFactsV12JobResultVersionsValue> => req, RULE_57;
    pub source: String => req, RULE_3;
} [req conformance, req field, req readBy, req source, req versions]);

deep_contracts::record!(AdapterFactsV12RetriesCause {
    pub fields: Vec<String> => req, RULE_40;
    pub values: std::collections::BTreeMap<String, AdapterFactsV12RetryCause> => req, RULE_33;
    pub otherwise: AdapterFactsV12RetryCause => req;
} [req fields, req otherwise, req values]);

deep_contracts::record!(AdapterFactsV12Retries {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub r#match: std::collections::BTreeMap<String, deep_contracts::Value> => req "match", RULE_29;
    pub attempt: String => req, RULE_3;
    pub max: String => req, RULE_3;
    pub at: String => req, RULE_3;
    pub id: String => req, RULE_3;
    pub cause: AdapterFactsV12RetriesCause => req;
    pub reply: std::collections::BTreeMap<String, deep_contracts::Value> => req, RULE_29;
    pub source: String => req, RULE_3;
} [req at, req attempt, req cause, req conformance, req id, req r#match "match", req max, req readBy, req reply, req source]);

deep_contracts::record!(AdapterFactsV12RuleLoad {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub entries: Vec<AdapterFactsV12RuleLoadEntry> => req, RULE_80;
} [req conformance, req entries, req readBy]);

deep_contracts::record!(AdapterFactsV12ToolResultTokenizer {
    pub name: String => req, RULE_3;
    pub package: String => req, RULE_3;
    pub version: String => req, RULE_35;
    pub readBy: String => req, RULE_3;
} [req name, req package, req readBy, req version]);

deep_contracts::record!(AdapterFactsV12ToolResult {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub tokenizer: AdapterFactsV12ToolResultTokenizer => req;
    pub entries: Vec<AdapterFactsV12ToolResultEntry> => req, RULE_80;
} [req conformance, req entries, req readBy, req tokenizer]);

deep_contracts::enumeration!(AdapterFactsV12ToolLoadingEntriesItemWay ["whole" => Ok(Self::Whole), "search" => Ok(Self::Search), "unread" => Ok(Self::Unread)]);

deep_contracts::record!(AdapterFactsV12ToolLoadingEntriesItemMark {
    pub field: String => req, RULE_3;
    pub key: String => req, RULE_3;
    pub value: bool => req;
} [req field, req key, req value]);

deep_contracts::record!(AdapterFactsV12ToolLoadingEntriesItem {
    pub versions: Vec<String> => req, RULE_36;
    pub way: AdapterFactsV12ToolLoadingEntriesItemWay => req;
    pub instructionsCutChars: Option<i64> => req, RULE_81;
    pub mark: Option<AdapterFactsV12ToolLoadingEntriesItemMark> => req;
    pub source: String => req, RULE_3;
} [req instructionsCutChars, req mark, req source, req versions, req way]);

deep_contracts::record!(AdapterFactsV12ToolLoading {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub entries: Vec<AdapterFactsV12ToolLoadingEntriesItem> => req, RULE_80;
} [req conformance, req entries, req readBy]);

deep_contracts::record!(AdapterFactsV12McpHandshake {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub entries: Vec<AdapterFactsV12McpHandshakeEntry> => req, RULE_80;
} [req conformance, req entries, req readBy]);

deep_contracts::record!(AdapterFactsV12 {
    pub schema: AdapterFactsV12Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV12Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV12Events => req;
    pub mapping: AdapterFactsV12Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsV12Stop => opt;
    pub jobResult: AdapterFactsV12JobResult => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV12RuleLoad => req;
    pub toolResult: AdapterFactsV12ToolResult => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
    pub mcpHandshake: AdapterFactsV12McpHandshake => req;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, opt jobResult, req launch, req mapping, req mcpHandshake, req modelFamily, opt mods, opt patch, opt process, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolLoading, req toolResult, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV13Text = String;

pub type AdapterFactsV13Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV13Texts = Vec<String>;

pub type AdapterFactsV13Version = String;

pub type AdapterFactsV13TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV13DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV13FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV13Payload = AdapterFactsPayload;

pub type AdapterFactsV13ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV13StopCause = AdapterFactsStopCause;

pub type AdapterFactsV13CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV13OriginRule = AdapterFactsOriginRule;

deep_contracts::enumeration!(AdapterFactsV13HookRuleMoment ["SessionStart" => Ok(Self::SessionStart), "UserPromptSubmit" => Ok(Self::UserPromptSubmit), "PreToolUse" => Ok(Self::PreToolUse), "PostToolUse" => Ok(Self::PostToolUse), "Stop" => Ok(Self::Stop), "SessionEnd" => Ok(Self::SessionEnd), "PermissionRequest" => Ok(Self::PermissionRequest)]);

deep_contracts::record!(AdapterFactsV13HookRuleBy {
    pub field: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, AdapterFactsV13ValueRule> => req, RULE_33;
} [req field, req values]);

deep_contracts::record!(AdapterFactsV13HookRule {
    pub moment: AdapterFactsV13HookRuleMoment => opt;
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsHookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
    pub by: AdapterFactsV13HookRuleBy => opt;
} [opt by, opt call, opt cause, opt data, req kind, opt moment, opt origin, opt stop]);

pub type AdapterFactsV13ValueRule = AdapterFactsV10ValueRule;

pub type AdapterFactsV13Operation = AdapterFactsOperation;

pub type AdapterFactsV13MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV13Schema;

impl Contract for AdapterFactsV13Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@13\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@13\"");
    }
}

deep_contracts::record!(AdapterFactsV13Mapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsV13HookRule => opt;
    pub UserPromptSubmit: AdapterFactsV13HookRule => opt;
    pub PreToolUse: AdapterFactsV13HookRule => opt;
    pub PermissionRequest: AdapterFactsV13HookRule => opt;
    pub PostToolUse: AdapterFactsV13HookRule => opt;
    pub PostToolUseFailure: AdapterFactsV13HookRule => opt;
    pub Stop: AdapterFactsV13HookRule => opt;
    pub StopFailure: AdapterFactsV13HookRule => opt;
    pub SessionEnd: AdapterFactsV13HookRule => opt;
    pub SubagentStart: AdapterFactsV13HookRule => opt;
    pub SubagentStop: AdapterFactsV13HookRule => opt;
    pub TaskCreated: AdapterFactsV13HookRule => opt;
    pub TaskCompleted: AdapterFactsV13HookRule => opt;
    pub TeammateIdle: AdapterFactsV13HookRule => opt;
    pub WorktreeCreate: AdapterFactsV13HookRule => opt;
    pub WorktreeRemove: AdapterFactsV13HookRule => opt;
    pub PreCompact: AdapterFactsV13HookRule => opt;
    pub PostCompact: AdapterFactsV13HookRule => opt;
    pub Interrupt: AdapterFactsV13HookRule => opt;
    pub sessionStart: AdapterFactsV13HookRule => opt;
    pub sessionEnd: AdapterFactsV13HookRule => opt;
    pub preToolUse: AdapterFactsV13HookRule => opt;
    pub postToolUse: AdapterFactsV13HookRule => opt;
    pub stop: AdapterFactsV13HookRule => opt;
    pub session_start: AdapterFactsV13HookRule => opt;
    pub session_shutdown: AdapterFactsV13HookRule => opt;
    pub input: AdapterFactsV13HookRule => opt;
    pub tool_call: AdapterFactsV13HookRule => opt;
    pub tool_result: AdapterFactsV13HookRule => opt;
    pub agent_start: AdapterFactsV13HookRule => opt;
    pub agent_end: AdapterFactsV13HookRule => opt;
    pub agent_before_settle: AdapterFactsV13HookRule => opt;
    pub agent_settled: AdapterFactsV13HookRule => opt;
    pub agent_turn_before: AdapterFactsV13HookRule => opt "agent.turn.before";
    pub agent_turn_after: AdapterFactsV13HookRule => opt "agent.turn.after";
    pub agent_permission_before: AdapterFactsV13HookRule => opt "agent.permission.before";
    pub agent_permission_after: AdapterFactsV13HookRule => opt "agent.permission.after";
} [opt Interrupt, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, opt agent_permission_after "agent.permission.after", opt agent_permission_before "agent.permission.before", opt agent_turn_after "agent.turn.after", opt agent_turn_before "agent.turn.before", opt agent_before_settle, opt agent_end, opt agent_settled, opt agent_start, req common, req conformance, opt input, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt session_shutdown, opt session_start, opt stop, opt tool_call, opt tool_result]);

deep_contracts::record!(AdapterFactsV13ProvidersValue {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub hooks: AdapterFactsV10ProvidersValueHooks => req;
    pub bridge: String => opt, RULE_62;
    pub permissions: String => opt, RULE_3;
    pub modes: AdapterFactsV11ProvidersValueModes => opt;
    pub steer: bool => opt;
    pub modelCheck: String => opt, RULE_3;
    pub timeouts: std::collections::BTreeMap<String, i64> => opt, RULE_65;
} [opt bridge, req conformance, req hooks, opt modelCheck, opt modes, opt permissions, req readBy, opt steer, opt timeouts]);

deep_contracts::record!(AdapterFactsV13 {
    pub schema: AdapterFactsV13Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsV10Continuation => req;
    pub launch: AdapterFactsLaunch => req;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsV10Transcripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV10Events => req;
    pub mapping: AdapterFactsV13Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub install: AdapterFactsV10Install => opt;
    pub providers: std::collections::BTreeMap<String, AdapterFactsV13ProvidersValue> => opt, RULE_67;
} [req agent, req appLinks, req billing, opt classifyStop, req continuation, req errorTexts, req events, req hookTimeouts, opt install, req launch, req mapping, req modelFamily, opt patch, opt process, opt providers, req questionTools, opt readUsage, req schema, opt signIn, opt skills, opt stop, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV14Text = String;

pub type AdapterFactsV14Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV14Texts = Vec<String>;

pub type AdapterFactsV14Version = String;

pub type AdapterFactsV14Reach = AdapterFactsReach;

pub type AdapterFactsV14TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV14DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV14FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV14Payload = AdapterFactsV12Payload;

pub type AdapterFactsV14ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV14StopCause = AdapterFactsStopCause;

pub type AdapterFactsV14CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV14OriginRule = AdapterFactsV12OriginRule;

pub type AdapterFactsV14HookRule = AdapterFactsV12HookRule;

pub type AdapterFactsV14Operation = AdapterFactsOperation;

pub type AdapterFactsV14MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV14RetryCause = AdapterFactsV12RetryCause;

pub type AdapterFactsV14RuleLoadEntry = AdapterFactsV12RuleLoadEntry;

pub type AdapterFactsV14ToolResultEntry = AdapterFactsV12ToolResultEntry;

pub type AdapterFactsV14McpHandshakeEntry = AdapterFactsV12McpHandshakeEntry;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV14Schema;

impl Contract for AdapterFactsV14Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@14\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@14\"");
    }
}

deep_contracts::record!(AdapterFactsV14StopCause2SpentWindow {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub errors: Vec<String> => req, RULE_40;
    pub share: i64 => req, RULE_82;
} [req conformance, req errors, req readBy, req share]);

deep_contracts::record!(AdapterFactsV14StopCause2 {
    pub readBy: String => opt, RULE_3;
    pub payload: AdapterFactsV12StopCause2Payload => opt;
    pub errors: AdapterFactsStopCause2Errors => opt;
    pub rateLimits: AdapterFactsStopCause2RateLimits => opt;
    pub spentWindow: AdapterFactsV14StopCause2SpentWindow => opt;
    pub otherwise: AdapterFactsStopCause => req;
} [opt errors, req otherwise, opt payload, opt rateLimits, opt readBy, opt spentWindow]);

deep_contracts::record!(AdapterFactsV14Stop {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub turn: AdapterFactsStopTurn => req;
    pub cause: AdapterFactsV14StopCause2 => req;
    pub usage: AdapterFactsStopUsage => req;
} [req cause, req conformance, req readBy, req turn, req usage]);

deep_contracts::record!(AdapterFactsV14 {
    pub schema: AdapterFactsV14Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV12Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV12Events => req;
    pub mapping: AdapterFactsV12Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsV14Stop => opt;
    pub jobResult: AdapterFactsV12JobResult => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV12RuleLoad => req;
    pub toolResult: AdapterFactsV12ToolResult => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
    pub mcpHandshake: AdapterFactsV12McpHandshake => req;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, opt jobResult, req launch, req mapping, req mcpHandshake, req modelFamily, opt mods, opt patch, opt process, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolLoading, req toolResult, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV15Text = String;

pub type AdapterFactsV15Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV15Texts = Vec<String>;

pub type AdapterFactsV15Version = String;

pub type AdapterFactsV15Reach = AdapterFactsReach;

pub type AdapterFactsV15TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV15DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV15FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV15Payload = AdapterFactsV12Payload;

pub type AdapterFactsV15ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV15StopCause = AdapterFactsStopCause;

pub type AdapterFactsV15CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV15OriginRule = AdapterFactsV12OriginRule;

pub type AdapterFactsV15HookRule = AdapterFactsV12HookRule;

pub type AdapterFactsV15Operation = AdapterFactsOperation;

pub type AdapterFactsV15MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV15RetryCause = AdapterFactsV12RetryCause;

pub type AdapterFactsV15RuleLoadEntry = AdapterFactsV12RuleLoadEntry;

pub type AdapterFactsV15ToolResultEntry = AdapterFactsV12ToolResultEntry;

pub type AdapterFactsV15McpHandshakeEntry = AdapterFactsV12McpHandshakeEntry;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV15Schema;

impl Contract for AdapterFactsV15Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@15\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@15\"");
    }
}

deep_contracts::record!(AdapterFactsV15StopCause2DetailsValuesValueItem {
    pub contains: String => req, RULE_3;
    pub cause: AdapterFactsStopCause => req;
} [req cause, req contains]);

deep_contracts::record!(AdapterFactsV15StopCause2Details {
    pub payload: String => req, RULE_3;
    pub errors: String => req, RULE_3;
    pub values: std::collections::BTreeMap<String, Vec<AdapterFactsV15StopCause2DetailsValuesValueItem>> => req, RULE_83;
} [req errors, req payload, req values]);

deep_contracts::record!(AdapterFactsV15StopCause2 {
    pub readBy: String => opt, RULE_3;
    pub payload: AdapterFactsV12StopCause2Payload => opt;
    pub errors: AdapterFactsStopCause2Errors => opt;
    pub details: AdapterFactsV15StopCause2Details => opt;
    pub rateLimits: AdapterFactsStopCause2RateLimits => opt;
    pub spentWindow: AdapterFactsV14StopCause2SpentWindow => opt;
    pub otherwise: AdapterFactsStopCause => req;
} [opt details, opt errors, req otherwise, opt payload, opt rateLimits, opt readBy, opt spentWindow]);

deep_contracts::record!(AdapterFactsV15Stop {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub turn: AdapterFactsStopTurn => req;
    pub cause: AdapterFactsV15StopCause2 => req;
    pub usage: AdapterFactsStopUsage => req;
} [req cause, req conformance, req readBy, req turn, req usage]);

deep_contracts::record!(AdapterFactsV15 {
    pub schema: AdapterFactsV15Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV12Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV12Events => req;
    pub mapping: AdapterFactsV12Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsV15Stop => opt;
    pub jobResult: AdapterFactsV12JobResult => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV12RuleLoad => req;
    pub toolResult: AdapterFactsV12ToolResult => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
    pub mcpHandshake: AdapterFactsV12McpHandshake => req;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, opt jobResult, req launch, req mapping, req mcpHandshake, req modelFamily, opt mods, opt patch, opt process, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolLoading, req toolResult, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV16Text = String;

pub type AdapterFactsV16Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV16Texts = Vec<String>;

pub type AdapterFactsV16Version = String;

pub type AdapterFactsV16Reach = AdapterFactsReach;

pub type AdapterFactsV16TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV16DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV16FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV16Payload = AdapterFactsV12Payload;

pub type AdapterFactsV16ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV16StopCause = AdapterFactsStopCause;

pub type AdapterFactsV16CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV16OriginRule = AdapterFactsV12OriginRule;

pub type AdapterFactsV16HookRule = AdapterFactsV12HookRule;

pub type AdapterFactsV16Operation = AdapterFactsOperation;

pub type AdapterFactsV16MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV16RetryCause = AdapterFactsV12RetryCause;

deep_contracts::enumeration!(AdapterFactsV16RuleLoadEntryGlobCaseMatch ["insensitive" => Ok(Self::Insensitive), "sensitive" => Ok(Self::Sensitive)]);

deep_contracts::record!(AdapterFactsV16RuleLoadEntryGlobCase {
    pub r#match: AdapterFactsV16RuleLoadEntryGlobCaseMatch => req "match";
    pub from: String => req, RULE_35;
} [req from, req r#match "match"]);

deep_contracts::record!(AdapterFactsV16RuleLoadEntry {
    pub versions: Vec<String> => req, RULE_36;
    pub source: String => req, RULE_3;
    pub home: AdapterFactsV12RuleLoadEntryHome => req;
    pub walk: AdapterFactsV12RuleLoadEntryWalk => req;
    pub sets: Vec<AdapterFactsV12RuleLoadEntrySetsItem> => req;
    pub user: AdapterFactsV12RuleLoadEntrySetsItem => req;
    pub setting: Option<AdapterFactsV12RuleLoadEntrySetting> => req;
    pub modes: std::collections::BTreeMap<String, AdapterFactsV12RuleLoadEntryModesValue> => req, RULE_72;
    pub cap: Option<AdapterFactsV12RuleLoadEntryCap> => req;
    pub memoryIndex: Option<AdapterFactsV12RuleLoadEntryMemoryIndex> => req;
    pub stops: Vec<AdapterFactsV12RuleLoadEntryStopsItem> => req;
    pub globCase: AdapterFactsV16RuleLoadEntryGlobCase => opt;
    pub loadEvent: Option<AdapterFactsV12RuleLoadEntryLoadEvent> => req;
} [req cap, opt globCase, req home, req loadEvent, req memoryIndex, req modes, req sets, req setting, req source, req stops, req user, req versions, req walk]);

pub type AdapterFactsV16ToolResultEntry = AdapterFactsV12ToolResultEntry;

pub type AdapterFactsV16McpHandshakeEntry = AdapterFactsV12McpHandshakeEntry;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV16Schema;

impl Contract for AdapterFactsV16Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@16\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@16\"");
    }
}

deep_contracts::record!(AdapterFactsV16LaunchResume {
    pub readBy: String => req, RULE_3;
    pub args: Vec<String> => req, RULE_40;
} [req args, req readBy]);

deep_contracts::record!(AdapterFactsV16Launch {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub session: AdapterFactsLaunchSession => opt;
    pub resume: AdapterFactsV16LaunchResume => opt;
    pub readOnlyJob: AdapterFactsLaunchReadOnlyJob => opt;
    pub started: AdapterFactsV12LaunchStarted => opt;
} [req conformance, req readBy, opt readOnlyJob, opt resume, opt session, opt started]);

deep_contracts::record!(AdapterFactsV16QuestionTools {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub tools: Vec<String> => req, RULE_40;
    pub hook: String => opt, RULE_3;
} [req conformance, opt hook, req readBy, req tools]);

deep_contracts::record!(AdapterFactsV16SignIn {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub args: Vec<String> => req, RULE_40;
    pub files: Vec<String> => opt, RULE_86;
    pub signedIn: String => req, RULE_3;
} [req args, req conformance, opt files, req readBy, req signedIn]);

deep_contracts::record!(AdapterFactsV16RuleLoad {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub entries: Vec<AdapterFactsV16RuleLoadEntry> => req, RULE_80;
} [req conformance, req entries, req readBy]);

deep_contracts::record!(AdapterFactsV16ToolListChangedEntriesItem {
    pub versions: Vec<String> => req, RULE_36;
    pub rereads: Option<bool> => req;
    pub modelReadsResources: Option<bool> => req;
    pub source: String => req, RULE_3;
} [req modelReadsResources, req rereads, req source, req versions]);

deep_contracts::record!(AdapterFactsV16ToolListChanged {
    pub readBy: String => req, RULE_3;
    pub client: Option<String> => req, RULE_87;
    pub entries: Vec<AdapterFactsV16ToolListChangedEntriesItem> => req, RULE_80;
} [req client, req entries, req readBy]);

deep_contracts::record!(AdapterFactsV16 {
    pub schema: AdapterFactsV16Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV16Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsV16QuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV12Events => req;
    pub mapping: AdapterFactsV12Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsV16SignIn => opt;
    pub stop: AdapterFactsV15Stop => opt;
    pub jobResult: AdapterFactsV12JobResult => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV16RuleLoad => req;
    pub toolResult: AdapterFactsV12ToolResult => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
    pub mcpHandshake: AdapterFactsV12McpHandshake => req;
    pub toolListChanged: AdapterFactsV16ToolListChanged => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, opt jobResult, req launch, req mapping, req mcpHandshake, req modelFamily, opt mods, opt patch, opt process, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolListChanged, opt toolLoading, req toolResult, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV2Text = String;

pub type AdapterFactsV2Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV2Texts = Vec<String>;

pub type AdapterFactsV2Version = String;

pub type AdapterFactsV2TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV2DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV2FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV2Payload = AdapterFactsPayload;

pub type AdapterFactsV2ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV2StopCause = AdapterFactsStopCause;

pub type AdapterFactsV2CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV2OriginRule = AdapterFactsOriginRule;

deep_contracts::record!(AdapterFactsV2HookRule {
    pub moment: AdapterFactsV13HookRuleMoment => opt;
    pub kind: String => req, RULE_20;
    pub data: std::collections::BTreeMap<String, String> => opt, RULE_31;
    pub origin: AdapterFactsHookRuleOrigin => opt;
    pub call: AdapterFactsHookRuleCall => opt;
    pub stop: bool => opt;
    pub cause: AdapterFactsHookRuleCause => opt;
} [opt call, opt cause, opt data, req kind, opt moment, opt origin, opt stop]);

pub type AdapterFactsV2Operation = AdapterFactsOperation;

pub type AdapterFactsV2MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV2Schema;

impl Contract for AdapterFactsV2Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@2\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@2\"");
    }
}

deep_contracts::record!(AdapterFactsV2Transcripts {
    pub readBy: String => req, RULE_3;
    pub anywhere: bool => opt;
    pub conformance: String => req, RULE_3;
    pub home: Vec<String> => req, RULE_43;
    pub path: String => req, RULE_3;
} [opt anywhere, req conformance, req home, req path, req readBy]);

deep_contracts::record!(AdapterFactsV2Mapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsV2HookRule => opt;
    pub UserPromptSubmit: AdapterFactsV2HookRule => opt;
    pub PreToolUse: AdapterFactsV2HookRule => opt;
    pub PermissionRequest: AdapterFactsV2HookRule => opt;
    pub PostToolUse: AdapterFactsV2HookRule => opt;
    pub PostToolUseFailure: AdapterFactsV2HookRule => opt;
    pub Stop: AdapterFactsV2HookRule => opt;
    pub StopFailure: AdapterFactsV2HookRule => opt;
    pub SessionEnd: AdapterFactsV2HookRule => opt;
    pub SubagentStart: AdapterFactsV2HookRule => opt;
    pub SubagentStop: AdapterFactsV2HookRule => opt;
    pub TaskCreated: AdapterFactsV2HookRule => opt;
    pub TaskCompleted: AdapterFactsV2HookRule => opt;
    pub TeammateIdle: AdapterFactsV2HookRule => opt;
    pub WorktreeCreate: AdapterFactsV2HookRule => opt;
    pub WorktreeRemove: AdapterFactsV2HookRule => opt;
    pub PreCompact: AdapterFactsV2HookRule => opt;
    pub PostCompact: AdapterFactsV2HookRule => opt;
    pub Interrupt: AdapterFactsV2HookRule => opt;
    pub sessionStart: AdapterFactsV2HookRule => opt;
    pub sessionEnd: AdapterFactsV2HookRule => opt;
    pub preToolUse: AdapterFactsV2HookRule => opt;
    pub postToolUse: AdapterFactsV2HookRule => opt;
    pub stop: AdapterFactsV2HookRule => opt;
    pub session_start: AdapterFactsV2HookRule => opt;
    pub session_shutdown: AdapterFactsV2HookRule => opt;
    pub input: AdapterFactsV2HookRule => opt;
    pub tool_call: AdapterFactsV2HookRule => opt;
    pub tool_result: AdapterFactsV2HookRule => opt;
    pub agent_start: AdapterFactsV2HookRule => opt;
    pub agent_end: AdapterFactsV2HookRule => opt;
    pub agent_before_settle: AdapterFactsV2HookRule => opt;
    pub agent_settled: AdapterFactsV2HookRule => opt;
} [opt Interrupt, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, opt agent_before_settle, opt agent_end, opt agent_settled, opt agent_start, req common, req conformance, opt input, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt session_shutdown, opt session_start, opt stop, opt tool_call, opt tool_result]);

deep_contracts::record!(AdapterFactsV2 {
    pub schema: AdapterFactsV2Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsV10Continuation => req;
    pub launch: AdapterFactsLaunch => req;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsV2Transcripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsV2Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub install: AdapterFactsV10Install => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub toolListChanged: AdapterFactsV16ToolListChanged => opt;
} [req agent, req appLinks, req billing, opt classifyStop, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, opt install, req launch, req mapping, req modelFamily, opt patch, req questionTools, opt readUsage, req schema, opt signIn, opt skills, opt stop, opt toolDetail, req toolKinds, opt toolListChanged, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV3Text = String;

pub type AdapterFactsV3Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV3Texts = Vec<String>;

pub type AdapterFactsV3Version = String;

pub type AdapterFactsV3TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV3DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV3FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV3Payload = AdapterFactsPayload;

pub type AdapterFactsV3ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV3StopCause = AdapterFactsStopCause;

pub type AdapterFactsV3CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV3OriginRule = AdapterFactsOriginRule;

pub type AdapterFactsV3HookRule = AdapterFactsV10ValueRule;

pub type AdapterFactsV3Operation = AdapterFactsOperation;

pub type AdapterFactsV3MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV3Schema;

impl Contract for AdapterFactsV3Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@3\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@3\"");
    }
}

deep_contracts::record!(AdapterFactsV3Mapping {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub common: std::collections::BTreeMap<String, String> => req, RULE_31;
    pub SessionStart: AdapterFactsV10ValueRule => opt;
    pub UserPromptSubmit: AdapterFactsV10ValueRule => opt;
    pub PreToolUse: AdapterFactsV10ValueRule => opt;
    pub PermissionRequest: AdapterFactsV10ValueRule => opt;
    pub PostToolUse: AdapterFactsV10ValueRule => opt;
    pub PostToolUseFailure: AdapterFactsV10ValueRule => opt;
    pub Stop: AdapterFactsV10ValueRule => opt;
    pub StopFailure: AdapterFactsV10ValueRule => opt;
    pub SessionEnd: AdapterFactsV10ValueRule => opt;
    pub SubagentStart: AdapterFactsV10ValueRule => opt;
    pub SubagentStop: AdapterFactsV10ValueRule => opt;
    pub TaskCreated: AdapterFactsV10ValueRule => opt;
    pub TaskCompleted: AdapterFactsV10ValueRule => opt;
    pub TeammateIdle: AdapterFactsV10ValueRule => opt;
    pub WorktreeCreate: AdapterFactsV10ValueRule => opt;
    pub WorktreeRemove: AdapterFactsV10ValueRule => opt;
    pub PreCompact: AdapterFactsV10ValueRule => opt;
    pub PostCompact: AdapterFactsV10ValueRule => opt;
    pub Interrupt: AdapterFactsV10ValueRule => opt;
    pub sessionStart: AdapterFactsV10ValueRule => opt;
    pub sessionEnd: AdapterFactsV10ValueRule => opt;
    pub preToolUse: AdapterFactsV10ValueRule => opt;
    pub postToolUse: AdapterFactsV10ValueRule => opt;
    pub stop: AdapterFactsV10ValueRule => opt;
    pub session_start: AdapterFactsV10ValueRule => opt;
    pub session_shutdown: AdapterFactsV10ValueRule => opt;
    pub input: AdapterFactsV10ValueRule => opt;
    pub tool_call: AdapterFactsV10ValueRule => opt;
    pub tool_result: AdapterFactsV10ValueRule => opt;
    pub agent_start: AdapterFactsV10ValueRule => opt;
    pub agent_end: AdapterFactsV10ValueRule => opt;
    pub agent_before_settle: AdapterFactsV10ValueRule => opt;
    pub agent_settled: AdapterFactsV10ValueRule => opt;
    pub agent_turn_before: AdapterFactsV10ValueRule => opt "agent.turn.before";
    pub agent_turn_after: AdapterFactsV10ValueRule => opt "agent.turn.after";
    pub agent_permission_before: AdapterFactsV10ValueRule => opt "agent.permission.before";
    pub agent_permission_after: AdapterFactsV10ValueRule => opt "agent.permission.after";
} [opt Interrupt, opt PermissionRequest, opt PostCompact, opt PostToolUse, opt PostToolUseFailure, opt PreCompact, opt PreToolUse, opt SessionEnd, opt SessionStart, opt Stop, opt StopFailure, opt SubagentStart, opt SubagentStop, opt TaskCompleted, opt TaskCreated, opt TeammateIdle, opt UserPromptSubmit, opt WorktreeCreate, opt WorktreeRemove, opt agent_permission_after "agent.permission.after", opt agent_permission_before "agent.permission.before", opt agent_turn_after "agent.turn.after", opt agent_turn_before "agent.turn.before", opt agent_before_settle, opt agent_end, opt agent_settled, opt agent_start, req common, req conformance, opt input, opt postToolUse, opt preToolUse, req readBy, opt sessionEnd, opt sessionStart, opt session_shutdown, opt session_start, opt stop, opt tool_call, opt tool_result]);

deep_contracts::record!(AdapterFactsV3 {
    pub schema: AdapterFactsV3Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsV10Continuation => req;
    pub launch: AdapterFactsLaunch => req;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsV10Transcripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsV10Events => req;
    pub mapping: AdapterFactsV3Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub install: AdapterFactsV10Install => opt;
    pub providers: std::collections::BTreeMap<String, AdapterFactsV10ProvidersValue> => opt, RULE_67;
} [req agent, req appLinks, req billing, opt classifyStop, req continuation, req errorTexts, req events, req hookTimeouts, opt install, req launch, req mapping, req modelFamily, opt patch, opt providers, req questionTools, opt readUsage, req schema, opt signIn, opt skills, opt stop, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV4Text = String;

pub type AdapterFactsV4Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV4Texts = Vec<String>;

pub type AdapterFactsV4Version = String;

pub type AdapterFactsV4TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV4DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV4FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV4Payload = AdapterFactsPayload;

pub type AdapterFactsV4ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV4StopCause = AdapterFactsStopCause;

pub type AdapterFactsV4CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV4OriginRule = AdapterFactsOriginRule;

pub type AdapterFactsV4HookRule = AdapterFactsHookRule;

pub type AdapterFactsV4Operation = AdapterFactsOperation;

pub type AdapterFactsV4MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV4Schema;

impl Contract for AdapterFactsV4Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@4\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@4\"");
    }
}

deep_contracts::record!(AdapterFactsV4LaunchStarted {
    pub readBy: String => opt, RULE_3;
    pub args: Vec<String> => req, RULE_40;
    pub asks: String => req, RULE_3;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_42;
    pub skipping: Vec<String> => req, RULE_40;
    pub nested: Vec<String> => req, RULE_40;
    pub home: String => req, RULE_3;
    pub defaultHome: String => req, RULE_3;
    pub trust: AdapterFactsV12LaunchStartedTrust => opt;
} [req args, req asks, req defaultHome, req home, req modes, req nested, opt readBy, req skipping, opt trust]);

deep_contracts::record!(AdapterFactsV4Launch {
    pub readBy: String => req, RULE_3;
    pub conformance: String => req, RULE_3;
    pub session: AdapterFactsLaunchSession => opt;
    pub readOnlyJob: AdapterFactsLaunchReadOnlyJob => opt;
    pub started: AdapterFactsV4LaunchStarted => opt;
} [req conformance, req readBy, opt readOnlyJob, opt session, opt started]);

deep_contracts::record!(AdapterFactsV4 {
    pub schema: AdapterFactsV4Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV4Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsMapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
} [req agent, req appLinks, req billing, opt classifyStop, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req modelFamily, opt mods, opt patch, req questionTools, opt readUsage, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV5Text = String;

pub type AdapterFactsV5Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV5Texts = Vec<String>;

pub type AdapterFactsV5Version = String;

pub type AdapterFactsV5Reach = AdapterFactsReach;

pub type AdapterFactsV5TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV5DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV5FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV5Payload = AdapterFactsPayload;

pub type AdapterFactsV5ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV5StopCause = AdapterFactsStopCause;

pub type AdapterFactsV5CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV5OriginRule = AdapterFactsOriginRule;

pub type AdapterFactsV5HookRule = AdapterFactsHookRule;

pub type AdapterFactsV5Operation = AdapterFactsOperation;

pub type AdapterFactsV5MarkerMap = std::collections::BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV5Schema;

impl Contract for AdapterFactsV5Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@5\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@5\"");
    }
}

deep_contracts::record!(AdapterFactsV5 {
    pub schema: AdapterFactsV5Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV4Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsMapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req modelFamily, opt mods, opt patch, req questionTools, opt readUsage, opt routes, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV6Text = String;

pub type AdapterFactsV6Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV6Texts = Vec<String>;

pub type AdapterFactsV6Version = String;

pub type AdapterFactsV6Reach = AdapterFactsReach;

pub type AdapterFactsV6TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV6DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV6FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV6Payload = AdapterFactsPayload;

pub type AdapterFactsV6ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV6StopCause = AdapterFactsStopCause;

pub type AdapterFactsV6CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV6OriginRule = AdapterFactsOriginRule;

pub type AdapterFactsV6HookRule = AdapterFactsHookRule;

pub type AdapterFactsV6Operation = AdapterFactsOperation;

pub type AdapterFactsV6MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV6RetryCause = AdapterFactsV12RetryCause;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV6Schema;

impl Contract for AdapterFactsV6Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@6\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@6\"");
    }
}

deep_contracts::record!(AdapterFactsV6 {
    pub schema: AdapterFactsV6Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV4Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsMapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req modelFamily, opt mods, opt patch, req questionTools, opt readUsage, opt retries, opt routes, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV7Text = String;

pub type AdapterFactsV7Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV7Texts = Vec<String>;

pub type AdapterFactsV7Version = String;

pub type AdapterFactsV7Reach = AdapterFactsReach;

pub type AdapterFactsV7TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV7DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV7FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV7Payload = AdapterFactsPayload;

pub type AdapterFactsV7ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV7StopCause = AdapterFactsStopCause;

pub type AdapterFactsV7CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV7OriginRule = AdapterFactsOriginRule;

pub type AdapterFactsV7HookRule = AdapterFactsHookRule;

pub type AdapterFactsV7Operation = AdapterFactsOperation;

pub type AdapterFactsV7MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV7RetryCause = AdapterFactsV12RetryCause;

pub type AdapterFactsV7RuleLoadEntry = AdapterFactsV12RuleLoadEntry;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV7Schema;

impl Contract for AdapterFactsV7Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@7\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@7\"");
    }
}

deep_contracts::record!(AdapterFactsV7 {
    pub schema: AdapterFactsV7Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV4Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsMapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV12RuleLoad => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req modelFamily, opt mods, opt patch, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolLoading, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV8Text = String;

pub type AdapterFactsV8Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV8Texts = Vec<String>;

pub type AdapterFactsV8Version = String;

pub type AdapterFactsV8Reach = AdapterFactsReach;

pub type AdapterFactsV8TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV8DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV8FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV8Payload = AdapterFactsPayload;

pub type AdapterFactsV8ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV8StopCause = AdapterFactsStopCause;

pub type AdapterFactsV8CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV8OriginRule = AdapterFactsOriginRule;

pub type AdapterFactsV8HookRule = AdapterFactsHookRule;

pub type AdapterFactsV8Operation = AdapterFactsOperation;

pub type AdapterFactsV8MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV8RetryCause = AdapterFactsV12RetryCause;

pub type AdapterFactsV8RuleLoadEntry = AdapterFactsV12RuleLoadEntry;

pub type AdapterFactsV8ToolResultEntry = AdapterFactsV12ToolResultEntry;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV8Schema;

impl Contract for AdapterFactsV8Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@8\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@8\"");
    }
}

deep_contracts::record!(AdapterFactsV8 {
    pub schema: AdapterFactsV8Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV4Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsQuestionTools => req;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsMapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub signIn: AdapterFactsSignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV12RuleLoad => req;
    pub toolResult: AdapterFactsV12ToolResult => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req modelFamily, opt mods, opt patch, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolLoading, req toolResult, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
pub type AdapterFactsV9Text = String;

pub type AdapterFactsV9Match = std::collections::BTreeMap<String, deep_contracts::Value>;

pub type AdapterFactsV9Texts = Vec<String>;

pub type AdapterFactsV9Version = String;

pub type AdapterFactsV9Reach = AdapterFactsReach;

pub type AdapterFactsV9TextMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV9DataTemplate = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV9FieldTypes = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV9Payload = AdapterFactsPayload;

pub type AdapterFactsV9ToolKind = AdapterFactsToolKind;

pub type AdapterFactsV9StopCause = AdapterFactsStopCause;

pub type AdapterFactsV9CauseMap = std::collections::BTreeMap<String, AdapterFactsStopCause>;

pub type AdapterFactsV9OriginRule = AdapterFactsV12OriginRule;

pub type AdapterFactsV9HookRule = AdapterFactsV12HookRule;

pub type AdapterFactsV9Operation = AdapterFactsOperation;

pub type AdapterFactsV9MarkerMap = std::collections::BTreeMap<String, String>;

pub type AdapterFactsV9RetryCause = AdapterFactsV12RetryCause;

pub type AdapterFactsV9RuleLoadEntry = AdapterFactsV12RuleLoadEntry;

pub type AdapterFactsV9ToolResultEntry = AdapterFactsV12ToolResultEntry;

pub type AdapterFactsV9McpHandshakeEntry = AdapterFactsV12McpHandshakeEntry;

#[derive(Debug, Clone, PartialEq)]
pub struct AdapterFactsV9Schema;

impl Contract for AdapterFactsV9Schema {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"adapter.facts@9\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"adapter.facts@9\"");
    }
}

deep_contracts::record!(AdapterFactsV9SlashCommands {
    pub readBy: String => req, RULE_3;
    pub commands: Vec<String> => req, RULE_40;
} [req commands, req readBy]);

deep_contracts::record!(AdapterFactsV9 {
    pub schema: AdapterFactsV9Schema => req;
    pub versions: Vec<String> => req, RULE_36;
    pub agent: String => req, RULE_18;
    pub hookTimeouts: AdapterFactsHookTimeouts => req;
    pub routes: AdapterFactsV12Routes => opt;
    pub continuation: AdapterFactsContinuation => req;
    pub launch: AdapterFactsV16Launch => req;
    pub sandbox: AdapterFactsV12Sandbox => opt;
    pub modelFamily: AdapterFactsModelFamily => req;
    pub billing: AdapterFactsBilling => req;
    pub usage: AdapterFactsUsage => req;
    pub questionTools: AdapterFactsV16QuestionTools => req;
    pub slashCommands: AdapterFactsV9SlashCommands => opt;
    pub transcripts: AdapterFactsTranscripts => req;
    pub appLinks: AdapterFactsAppLinks => req;
    pub errorTexts: AdapterFactsErrorTexts => req;
    pub events: AdapterFactsEvents => req;
    pub mapping: AdapterFactsV12Mapping => req;
    pub toolKinds: AdapterFactsToolKinds => req;
    pub toolDetail: AdapterFactsToolDetail => opt;
    pub patch: AdapterFactsPatch => opt;
    pub turnWithoutPrompt: AdapterFactsTurnWithoutPrompt => opt;
    pub process: AdapterFactsV11Process => opt;
    pub signIn: AdapterFactsV16SignIn => opt;
    pub stop: AdapterFactsStop => opt;
    pub readUsage: AdapterFactsOperation => opt;
    pub taskList: AdapterFactsTaskList => opt;
    pub tokenizer: AdapterFactsTokenizer => opt;
    pub mods: AdapterFactsMods => opt;
    pub contextOutput: AdapterFactsContextOutput => opt;
    pub classifyStop: AdapterFactsOperation => opt;
    pub skills: AdapterFactsOperation => opt;
    pub entries: AdapterFactsEntries => opt;
    pub daemon: AdapterFactsDaemon => opt;
    pub retries: AdapterFactsV12Retries => opt;
    pub ruleLoad: AdapterFactsV12RuleLoad => req;
    pub toolResult: AdapterFactsV12ToolResult => req;
    pub toolLoading: AdapterFactsV12ToolLoading => opt;
    pub mcpHandshake: AdapterFactsV12McpHandshake => req;
    pub toolListChanged: AdapterFactsV16ToolListChanged => opt;
} [req agent, req appLinks, req billing, opt classifyStop, opt contextOutput, req continuation, opt daemon, opt entries, req errorTexts, req events, req hookTimeouts, req launch, req mapping, req mcpHandshake, req modelFamily, opt mods, opt patch, opt process, req questionTools, opt readUsage, opt retries, opt routes, req ruleLoad, opt sandbox, req schema, opt signIn, opt skills, opt slashCommands, opt stop, opt taskList, opt tokenizer, opt toolDetail, req toolKinds, opt toolListChanged, opt toolLoading, req toolResult, req transcripts, opt turnWithoutPrompt, req usage, req versions]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(AdapterUnsupportedValueItem ["startTurn" => Ok(Self::StartTurn), "steer" => Ok(Self::Steer), "followUp" => Ok(Self::FollowUp), "interrupt" => Ok(Self::Interrupt), "respond" => Ok(Self::Respond), "history" => Ok(Self::History)]);

pub type AdapterUnsupported = std::collections::BTreeMap<String, Vec<AdapterUnsupportedValueItem>>;
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AgentReachKind;

impl Contract for AgentReachKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"agent.reach\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"agent.reach\"");
    }
}

deep_contracts::enumeration!(AgentReachDataState ["waiting" => Ok(Self::Waiting), "unreachable" => Ok(Self::Unreachable), "reached" => Ok(Self::Reached)]);

deep_contracts::record!(AgentReachData {
    pub agent: String => req, RULE_88;
    pub name: String => req, RULE_6;
    pub state: AgentReachDataState => req;
    pub code: String => opt, RULE_89;
    pub why: String => opt, RULE_6;
    pub fix: String => opt, RULE_6;
} [req agent, opt code, opt fix, req name, req state, opt why]);

deep_contracts::record!(AgentReach {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AgentReachKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentReachData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopKind;

impl Contract for AgentStopKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"agent.stop\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"agent.stop\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopWriter;

impl Contract for AgentStopWriter {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"hook\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"hook\"");
    }
}

deep_contracts::record!(AgentStopData {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
} [req did_work, req turn]);

deep_contracts::record!(AgentStop {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AgentStopKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentStopData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AgentStopV2Turn = i64;

deep_contracts::record!(AgentStopV2UsageValue {
    pub covers: AdapterFactsStopUsageCovers => req;
    pub model: Option<String> => req, RULE_14;
    pub input: AgentStopV2Count => req;
    pub cached: AgentStopV2Count => req;
    pub output: AgentStopV2Count => req;
    pub context_fill: Option<f64> => req, RULE_93;
    pub cost: AgentStopV2Cost => req;
} [req cached, req context_fill, req cost, req covers, req input, req model, req output]);

pub type AgentStopV2Usage = Option<AgentStopV2UsageValue>;

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2CountValueTrueExact;

impl Contract for AgentStopV2CountValueTrueExact {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "true").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("true");
    }
}

deep_contracts::record!(AgentStopV2CountValueTrue {
    pub value: i64 => req, RULE_4;
    pub exact: AgentStopV2CountValueTrueExact => req;
} [req exact, req value]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2CountValueFalseExact;

impl Contract for AgentStopV2CountValueFalseExact {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "false").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("false");
    }
}

deep_contracts::record!(AgentStopV2CountValueFalse {
    pub value: i64 => req, RULE_5;
    pub exact: AgentStopV2CountValueFalseExact => req;
} [req exact, req value]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV2CountValue {
    True(AgentStopV2CountValueTrue),
    False(AgentStopV2CountValueFalse),
}

impl Contract for AgentStopV2CountValue {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "exact")?.as_str() {
            "true" => Ok(Self::True(<AgentStopV2CountValueTrue as Contract>::read(node, at)?)),
            "false" => Ok(Self::False(<AgentStopV2CountValueFalse as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/exact")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::True(inner) => inner.write_json(out),
            Self::False(inner) => inner.write_json(out),
        }
    }
}

pub type AgentStopV2Count = Option<AgentStopV2CountValue>;

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2CostReportedBasis;

impl Contract for AgentStopV2CostReportedBasis {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"reported\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"reported\"");
    }
}

deep_contracts::record!(AgentStopV2CostReported {
    pub usd: f64 => req, RULE_63;
    pub basis: AgentStopV2CostReportedBasis => req;
} [req basis, req usd]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2CostEstimatedBasis;

impl Contract for AgentStopV2CostEstimatedBasis {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"estimated\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"estimated\"");
    }
}

deep_contracts::record!(AgentStopV2CostEstimated {
    pub usd: f64 => req, RULE_63;
    pub basis: AgentStopV2CostEstimatedBasis => req;
    pub rate_card: String => req, RULE_6;
} [req basis, req rate_card, req usd]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2CostUnpricedUsd;

impl Contract for AgentStopV2CostUnpricedUsd {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "null").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("null");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2CostUnpricedBasis;

impl Contract for AgentStopV2CostUnpricedBasis {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"unpriced\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"unpriced\"");
    }
}

deep_contracts::record!(AgentStopV2CostUnpriced {
    pub usd: AgentStopV2CostUnpricedUsd => req;
    pub basis: AgentStopV2CostUnpricedBasis => req;
} [req basis, req usd]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV2Cost {
    Reported(AgentStopV2CostReported),
    Estimated(AgentStopV2CostEstimated),
    Unpriced(AgentStopV2CostUnpriced),
}

impl Contract for AgentStopV2Cost {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "basis")?.as_str() {
            "\"reported\"" => Ok(Self::Reported(<AgentStopV2CostReported as Contract>::read(node, at)?)),
            "\"estimated\"" => Ok(Self::Estimated(<AgentStopV2CostEstimated as Contract>::read(node, at)?)),
            "\"unpriced\"" => Ok(Self::Unpriced(<AgentStopV2CostUnpriced as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/basis")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Reported(inner) => inner.write_json(out),
            Self::Estimated(inner) => inner.write_json(out),
            Self::Unpriced(inner) => inner.write_json(out),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2V;

impl Contract for AgentStopV2V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "2").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("2");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataSignInRequiredCause;

impl Contract for AgentStopV2DataSignInRequiredCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"sign_in_required\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"sign_in_required\"");
    }
}

deep_contracts::record!(AgentStopV2DataSignInRequired {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataSignInRequiredCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataTokenRefreshFailedCause;

impl Contract for AgentStopV2DataTokenRefreshFailedCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"token_refresh_failed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"token_refresh_failed\"");
    }
}

deep_contracts::record!(AgentStopV2DataTokenRefreshFailed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataTokenRefreshFailedCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataPlanWindowSpentCause;

impl Contract for AgentStopV2DataPlanWindowSpentCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"plan_window_spent\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"plan_window_spent\"");
    }
}

deep_contracts::record!(AgentStopV2DataPlanWindowSpent {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataPlanWindowSpentCause => req;
    pub plan_resets: i64 => req, RULE_4;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req plan_resets, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataRateLimitedCause;

impl Contract for AgentStopV2DataRateLimitedCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"rate_limited\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"rate_limited\"");
    }
}

deep_contracts::record!(AgentStopV2DataRateLimited {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataRateLimitedCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataRefusalCause;

impl Contract for AgentStopV2DataRefusalCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"refusal\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"refusal\"");
    }
}

deep_contracts::record!(AgentStopV2DataRefusal {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataRefusalCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataMaxTurnsCause;

impl Contract for AgentStopV2DataMaxTurnsCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"max_turns\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"max_turns\"");
    }
}

deep_contracts::record!(AgentStopV2DataMaxTurns {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataMaxTurnsCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataContextOverflowCause;

impl Contract for AgentStopV2DataContextOverflowCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"context_overflow\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"context_overflow\"");
    }
}

deep_contracts::record!(AgentStopV2DataContextOverflow {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataContextOverflowCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataToolSchemaRejectedCause;

impl Contract for AgentStopV2DataToolSchemaRejectedCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"tool_schema_rejected\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"tool_schema_rejected\"");
    }
}

deep_contracts::record!(AgentStopV2DataToolSchemaRejected {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataToolSchemaRejectedCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataAgentCrashedCause;

impl Contract for AgentStopV2DataAgentCrashedCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"agent_crashed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"agent_crashed\"");
    }
}

deep_contracts::record!(AgentStopV2DataAgentCrashed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataAgentCrashedCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataTimedOutCause;

impl Contract for AgentStopV2DataTimedOutCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"timed_out\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"timed_out\"");
    }
}

deep_contracts::record!(AgentStopV2DataTimedOut {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataTimedOutCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV2DataUnknownCause;

impl Contract for AgentStopV2DataUnknownCause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"unknown\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"unknown\"");
    }
}

deep_contracts::record!(AgentStopV2DataUnknown {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataUnknownCause => req;
    pub usage: Option<AgentStopV2UsageValue> => req;
} [req cause, req did_work, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV2Data {
    SignInRequired(AgentStopV2DataSignInRequired),
    TokenRefreshFailed(AgentStopV2DataTokenRefreshFailed),
    PlanWindowSpent(AgentStopV2DataPlanWindowSpent),
    RateLimited(AgentStopV2DataRateLimited),
    Refusal(AgentStopV2DataRefusal),
    MaxTurns(AgentStopV2DataMaxTurns),
    ContextOverflow(AgentStopV2DataContextOverflow),
    ToolSchemaRejected(AgentStopV2DataToolSchemaRejected),
    AgentCrashed(AgentStopV2DataAgentCrashed),
    TimedOut(AgentStopV2DataTimedOut),
    Unknown(AgentStopV2DataUnknown),
}

impl Contract for AgentStopV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "cause")?.as_str() {
            "\"sign_in_required\"" => Ok(Self::SignInRequired(<AgentStopV2DataSignInRequired as Contract>::read(node, at)?)),
            "\"token_refresh_failed\"" => Ok(Self::TokenRefreshFailed(<AgentStopV2DataTokenRefreshFailed as Contract>::read(node, at)?)),
            "\"plan_window_spent\"" => Ok(Self::PlanWindowSpent(<AgentStopV2DataPlanWindowSpent as Contract>::read(node, at)?)),
            "\"rate_limited\"" => Ok(Self::RateLimited(<AgentStopV2DataRateLimited as Contract>::read(node, at)?)),
            "\"refusal\"" => Ok(Self::Refusal(<AgentStopV2DataRefusal as Contract>::read(node, at)?)),
            "\"max_turns\"" => Ok(Self::MaxTurns(<AgentStopV2DataMaxTurns as Contract>::read(node, at)?)),
            "\"context_overflow\"" => Ok(Self::ContextOverflow(<AgentStopV2DataContextOverflow as Contract>::read(node, at)?)),
            "\"tool_schema_rejected\"" => Ok(Self::ToolSchemaRejected(<AgentStopV2DataToolSchemaRejected as Contract>::read(node, at)?)),
            "\"agent_crashed\"" => Ok(Self::AgentCrashed(<AgentStopV2DataAgentCrashed as Contract>::read(node, at)?)),
            "\"timed_out\"" => Ok(Self::TimedOut(<AgentStopV2DataTimedOut as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<AgentStopV2DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/cause")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::SignInRequired(inner) => inner.write_json(out),
            Self::TokenRefreshFailed(inner) => inner.write_json(out),
            Self::PlanWindowSpent(inner) => inner.write_json(out),
            Self::RateLimited(inner) => inner.write_json(out),
            Self::Refusal(inner) => inner.write_json(out),
            Self::MaxTurns(inner) => inner.write_json(out),
            Self::ContextOverflow(inner) => inner.write_json(out),
            Self::ToolSchemaRejected(inner) => inner.write_json(out),
            Self::AgentCrashed(inner) => inner.write_json(out),
            Self::TimedOut(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AgentStopV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: AgentStopKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentStopV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AgentStopV3Turn = i64;

deep_contracts::record!(AgentStopV3UsageValue {
    pub covers: AdapterFactsStopUsageCovers => req;
    pub model: Option<String> => req, RULE_14;
    pub input: AgentStopV3Count => req;
    pub cached: AgentStopV3Count => req;
    pub output: AgentStopV3Count => req;
    pub context_fill: Option<f64> => req, RULE_93;
    pub cost: AgentStopV3Cost => req;
} [req cached, req context_fill, req cost, req covers, req input, req model, req output]);

pub type AgentStopV3Usage = Option<AgentStopV3UsageValue>;

pub type AgentStopV3Count = Option<AgentStopV2CountValue>;

pub type AgentStopV3Cost = AgentStopV2Cost;

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV3LoopLoopingState;

impl Contract for AgentStopV3LoopLoopingState {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"looping\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"looping\"");
    }
}

deep_contracts::record!(AgentStopV3LoopLooping {
    pub state: AgentStopV3LoopLoopingState => req;
    pub due: Option<i64> => req, RULE_94;
} [req due, req state]);

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV3LoopNoneLeftState;

impl Contract for AgentStopV3LoopNoneLeftState {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"none_left\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"none_left\"");
    }
}

deep_contracts::record!(AgentStopV3LoopNoneLeft {
    pub state: AgentStopV3LoopNoneLeftState => req;
} [req state]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV3Loop {
    Looping(AgentStopV3LoopLooping),
    NoneLeft(AgentStopV3LoopNoneLeft),
}

impl Contract for AgentStopV3Loop {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "state")?.as_str() {
            "\"looping\"" => Ok(Self::Looping(<AgentStopV3LoopLooping as Contract>::read(node, at)?)),
            "\"none_left\"" => Ok(Self::NoneLeft(<AgentStopV3LoopNoneLeft as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/state")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Looping(inner) => inner.write_json(out),
            Self::NoneLeft(inner) => inner.write_json(out),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV3V;

impl Contract for AgentStopV3V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "3").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("3");
    }
}

deep_contracts::enumeration!(AgentStopV3DataSignInRequiredOutcome ["finished" => Ok(Self::Finished), "failed" => Ok(Self::Failed)]);

deep_contracts::enumeration!(AgentStopV3DataSignInRequiredOwner ["agent" => Ok(Self::Agent), "you" => Ok(Self::You), "service" => Ok(Self::Service)]);

deep_contracts::record!(AgentStopV3DataSignInRequired {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataSignInRequiredCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataTokenRefreshFailed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataTokenRefreshFailedCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataPlanWindowSpent {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataPlanWindowSpentCause => req;
    pub plan_resets: i64 => req, RULE_4;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, req plan_resets, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataRateLimited {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataRateLimitedCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataRefusal {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataRefusalCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataMaxTurns {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataMaxTurnsCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataContextOverflow {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataContextOverflowCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataToolSchemaRejected {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataToolSchemaRejectedCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataAgentCrashed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataAgentCrashedCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataTimedOut {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataTimedOutCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV3DataUnknown {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub cause: AgentStopV2DataUnknownCause => req;
    pub usage: Option<AgentStopV3UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV3Data {
    SignInRequired(AgentStopV3DataSignInRequired),
    TokenRefreshFailed(AgentStopV3DataTokenRefreshFailed),
    PlanWindowSpent(AgentStopV3DataPlanWindowSpent),
    RateLimited(AgentStopV3DataRateLimited),
    Refusal(AgentStopV3DataRefusal),
    MaxTurns(AgentStopV3DataMaxTurns),
    ContextOverflow(AgentStopV3DataContextOverflow),
    ToolSchemaRejected(AgentStopV3DataToolSchemaRejected),
    AgentCrashed(AgentStopV3DataAgentCrashed),
    TimedOut(AgentStopV3DataTimedOut),
    Unknown(AgentStopV3DataUnknown),
}

impl Contract for AgentStopV3Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "cause")?.as_str() {
            "\"sign_in_required\"" => Ok(Self::SignInRequired(<AgentStopV3DataSignInRequired as Contract>::read(node, at)?)),
            "\"token_refresh_failed\"" => Ok(Self::TokenRefreshFailed(<AgentStopV3DataTokenRefreshFailed as Contract>::read(node, at)?)),
            "\"plan_window_spent\"" => Ok(Self::PlanWindowSpent(<AgentStopV3DataPlanWindowSpent as Contract>::read(node, at)?)),
            "\"rate_limited\"" => Ok(Self::RateLimited(<AgentStopV3DataRateLimited as Contract>::read(node, at)?)),
            "\"refusal\"" => Ok(Self::Refusal(<AgentStopV3DataRefusal as Contract>::read(node, at)?)),
            "\"max_turns\"" => Ok(Self::MaxTurns(<AgentStopV3DataMaxTurns as Contract>::read(node, at)?)),
            "\"context_overflow\"" => Ok(Self::ContextOverflow(<AgentStopV3DataContextOverflow as Contract>::read(node, at)?)),
            "\"tool_schema_rejected\"" => Ok(Self::ToolSchemaRejected(<AgentStopV3DataToolSchemaRejected as Contract>::read(node, at)?)),
            "\"agent_crashed\"" => Ok(Self::AgentCrashed(<AgentStopV3DataAgentCrashed as Contract>::read(node, at)?)),
            "\"timed_out\"" => Ok(Self::TimedOut(<AgentStopV3DataTimedOut as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<AgentStopV3DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/cause")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::SignInRequired(inner) => inner.write_json(out),
            Self::TokenRefreshFailed(inner) => inner.write_json(out),
            Self::PlanWindowSpent(inner) => inner.write_json(out),
            Self::RateLimited(inner) => inner.write_json(out),
            Self::Refusal(inner) => inner.write_json(out),
            Self::MaxTurns(inner) => inner.write_json(out),
            Self::ContextOverflow(inner) => inner.write_json(out),
            Self::ToolSchemaRejected(inner) => inner.write_json(out),
            Self::AgentCrashed(inner) => inner.write_json(out),
            Self::TimedOut(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AgentStopV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: AgentStopKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentStopV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AgentStopV4Turn = i64;

deep_contracts::record!(AgentStopV4UsageValue {
    pub covers: AdapterFactsStopUsageCovers => req;
    pub model: Option<String> => req, RULE_14;
    pub input: AgentStopV4Count => req;
    pub cached: AgentStopV4Count => req;
    pub output: AgentStopV4Count => req;
    pub context_fill: Option<f64> => req, RULE_93;
    pub cost: AgentStopV4Cost => req;
} [req cached, req context_fill, req cost, req covers, req input, req model, req output]);

pub type AgentStopV4Usage = Option<AgentStopV4UsageValue>;

pub type AgentStopV4Count = Option<AgentStopV2CountValue>;

pub type AgentStopV4Cost = AgentStopV2Cost;

pub type AgentStopV4Loop = AgentStopV3Loop;

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV4V;

impl Contract for AgentStopV4V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "4").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("4");
    }
}

deep_contracts::record!(AgentStopV4DataSignInRequired {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataSignInRequiredCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataTokenRefreshFailed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataTokenRefreshFailedCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataPlanWindowSpent {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataPlanWindowSpentCause => req;
    pub plan_resets: i64 => req, RULE_4;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, req plan_resets, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataRateLimited {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataRateLimitedCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataRefusal {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataRefusalCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataMaxTurns {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataMaxTurnsCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataContextOverflow {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataContextOverflowCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataToolSchemaRejected {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataToolSchemaRejectedCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataAgentCrashed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataAgentCrashedCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataTimedOut {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataTimedOutCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV4DataUnknown {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataUnknownCause => req;
    pub usage: Option<AgentStopV4UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV4Data {
    SignInRequired(AgentStopV4DataSignInRequired),
    TokenRefreshFailed(AgentStopV4DataTokenRefreshFailed),
    PlanWindowSpent(AgentStopV4DataPlanWindowSpent),
    RateLimited(AgentStopV4DataRateLimited),
    Refusal(AgentStopV4DataRefusal),
    MaxTurns(AgentStopV4DataMaxTurns),
    ContextOverflow(AgentStopV4DataContextOverflow),
    ToolSchemaRejected(AgentStopV4DataToolSchemaRejected),
    AgentCrashed(AgentStopV4DataAgentCrashed),
    TimedOut(AgentStopV4DataTimedOut),
    Unknown(AgentStopV4DataUnknown),
}

impl Contract for AgentStopV4Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "cause")?.as_str() {
            "\"sign_in_required\"" => Ok(Self::SignInRequired(<AgentStopV4DataSignInRequired as Contract>::read(node, at)?)),
            "\"token_refresh_failed\"" => Ok(Self::TokenRefreshFailed(<AgentStopV4DataTokenRefreshFailed as Contract>::read(node, at)?)),
            "\"plan_window_spent\"" => Ok(Self::PlanWindowSpent(<AgentStopV4DataPlanWindowSpent as Contract>::read(node, at)?)),
            "\"rate_limited\"" => Ok(Self::RateLimited(<AgentStopV4DataRateLimited as Contract>::read(node, at)?)),
            "\"refusal\"" => Ok(Self::Refusal(<AgentStopV4DataRefusal as Contract>::read(node, at)?)),
            "\"max_turns\"" => Ok(Self::MaxTurns(<AgentStopV4DataMaxTurns as Contract>::read(node, at)?)),
            "\"context_overflow\"" => Ok(Self::ContextOverflow(<AgentStopV4DataContextOverflow as Contract>::read(node, at)?)),
            "\"tool_schema_rejected\"" => Ok(Self::ToolSchemaRejected(<AgentStopV4DataToolSchemaRejected as Contract>::read(node, at)?)),
            "\"agent_crashed\"" => Ok(Self::AgentCrashed(<AgentStopV4DataAgentCrashed as Contract>::read(node, at)?)),
            "\"timed_out\"" => Ok(Self::TimedOut(<AgentStopV4DataTimedOut as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<AgentStopV4DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/cause")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::SignInRequired(inner) => inner.write_json(out),
            Self::TokenRefreshFailed(inner) => inner.write_json(out),
            Self::PlanWindowSpent(inner) => inner.write_json(out),
            Self::RateLimited(inner) => inner.write_json(out),
            Self::Refusal(inner) => inner.write_json(out),
            Self::MaxTurns(inner) => inner.write_json(out),
            Self::ContextOverflow(inner) => inner.write_json(out),
            Self::ToolSchemaRejected(inner) => inner.write_json(out),
            Self::AgentCrashed(inner) => inner.write_json(out),
            Self::TimedOut(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AgentStopV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: AgentStopKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentStopV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AgentStopV5Turn = i64;

deep_contracts::record!(AgentStopV5UsageValue {
    pub covers: AdapterFactsStopUsageCovers => req;
    pub model: Option<String> => req, RULE_14;
    pub input: AgentStopV5Count => req;
    pub cached: AgentStopV5Count => req;
    pub output: AgentStopV5Count => req;
    pub context_fill: Option<f64> => req, RULE_93;
    pub cost: AgentStopV5Cost => req;
} [req cached, req context_fill, req cost, req covers, req input, req model, req output]);

pub type AgentStopV5Usage = Option<AgentStopV5UsageValue>;

pub type AgentStopV5Count = Option<AgentStopV2CountValue>;

pub type AgentStopV5Cost = AgentStopV2Cost;

pub type AgentStopV5Loop = AgentStopV3Loop;

#[derive(Debug, Clone, PartialEq)]
pub struct AgentStopV5V;

impl Contract for AgentStopV5V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "5").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("5");
    }
}

deep_contracts::record!(AgentStopV5DataSignInRequired {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataSignInRequiredCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataTokenRefreshFailed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataTokenRefreshFailedCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataPlanWindowSpent {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataPlanWindowSpentCause => req;
    pub plan_resets: i64 => req, RULE_4;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, req plan_resets, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataRateLimited {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataRateLimitedCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataRefusal {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataRefusalCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataMaxTurns {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataMaxTurnsCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataContextOverflow {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataContextOverflowCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataToolSchemaRejected {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataToolSchemaRejectedCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataAgentCrashed {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataAgentCrashedCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataTimedOut {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataTimedOutCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

deep_contracts::record!(AgentStopV5DataUnknown {
    pub turn: i64 => req, RULE_4;
    pub did_work: bool => req;
    pub claim: bool => req;
    pub cause: AgentStopV2DataUnknownCause => req;
    pub usage: Option<AgentStopV5UsageValue> => req;
    pub outcome: AgentStopV3DataSignInRequiredOutcome => req;
    pub child: String => opt, RULE_6;
    pub signature: String => opt, RULE_96;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub r#loop: AgentStopV3Loop => opt "loop";
} [req cause, opt child, req claim, req did_work, opt r#loop "loop", req outcome, opt owner, opt signature, req turn, req usage]);

#[derive(Debug, Clone, PartialEq)]
pub enum AgentStopV5Data {
    SignInRequired(AgentStopV5DataSignInRequired),
    TokenRefreshFailed(AgentStopV5DataTokenRefreshFailed),
    PlanWindowSpent(AgentStopV5DataPlanWindowSpent),
    RateLimited(AgentStopV5DataRateLimited),
    Refusal(AgentStopV5DataRefusal),
    MaxTurns(AgentStopV5DataMaxTurns),
    ContextOverflow(AgentStopV5DataContextOverflow),
    ToolSchemaRejected(AgentStopV5DataToolSchemaRejected),
    AgentCrashed(AgentStopV5DataAgentCrashed),
    TimedOut(AgentStopV5DataTimedOut),
    Unknown(AgentStopV5DataUnknown),
}

impl Contract for AgentStopV5Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "cause")?.as_str() {
            "\"sign_in_required\"" => Ok(Self::SignInRequired(<AgentStopV5DataSignInRequired as Contract>::read(node, at)?)),
            "\"token_refresh_failed\"" => Ok(Self::TokenRefreshFailed(<AgentStopV5DataTokenRefreshFailed as Contract>::read(node, at)?)),
            "\"plan_window_spent\"" => Ok(Self::PlanWindowSpent(<AgentStopV5DataPlanWindowSpent as Contract>::read(node, at)?)),
            "\"rate_limited\"" => Ok(Self::RateLimited(<AgentStopV5DataRateLimited as Contract>::read(node, at)?)),
            "\"refusal\"" => Ok(Self::Refusal(<AgentStopV5DataRefusal as Contract>::read(node, at)?)),
            "\"max_turns\"" => Ok(Self::MaxTurns(<AgentStopV5DataMaxTurns as Contract>::read(node, at)?)),
            "\"context_overflow\"" => Ok(Self::ContextOverflow(<AgentStopV5DataContextOverflow as Contract>::read(node, at)?)),
            "\"tool_schema_rejected\"" => Ok(Self::ToolSchemaRejected(<AgentStopV5DataToolSchemaRejected as Contract>::read(node, at)?)),
            "\"agent_crashed\"" => Ok(Self::AgentCrashed(<AgentStopV5DataAgentCrashed as Contract>::read(node, at)?)),
            "\"timed_out\"" => Ok(Self::TimedOut(<AgentStopV5DataTimedOut as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<AgentStopV5DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/cause")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::SignInRequired(inner) => inner.write_json(out),
            Self::TokenRefreshFailed(inner) => inner.write_json(out),
            Self::PlanWindowSpent(inner) => inner.write_json(out),
            Self::RateLimited(inner) => inner.write_json(out),
            Self::Refusal(inner) => inner.write_json(out),
            Self::MaxTurns(inner) => inner.write_json(out),
            Self::ContextOverflow(inner) => inner.write_json(out),
            Self::ToolSchemaRejected(inner) => inner.write_json(out),
            Self::AgentCrashed(inner) => inner.write_json(out),
            Self::TimedOut(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AgentStopV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: AgentStopKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentStopV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AgentsSyncedKind;

impl Contract for AgentsSyncedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"agents.synced\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"agents.synced\"");
    }
}

deep_contracts::enumeration!(AgentsSyncedDataItemKind ["server" => Ok(Self::Server), "skill" => Ok(Self::Skill)]);

deep_contracts::record!(AgentsSyncedDataItemServerScope {
    pub repos: Vec<String> => req, RULE_99;
} [req repos]);

deep_contracts::record!(AgentsSyncedDataItemServer {
    pub name: String => req, RULE_6;
    pub transport: AdapterFactsEntriesMcpRefusedItemTransport => req, RULE_15;
    pub command: String => opt, RULE_6;
    pub args: Vec<String> => opt, RULE_99;
    pub env: std::collections::BTreeMap<String, String> => opt, RULE_55;
    pub url: String => opt, RULE_6;
    pub headers: std::collections::BTreeMap<String, String> => opt, RULE_55;
    pub secrets: Vec<String> => opt, RULE_54;
    pub scope: AgentsSyncedDataItemServerScope => opt;
} [opt args, opt command, opt env, opt headers, req name, opt scope, opt secrets, req transport, opt url]);

deep_contracts::record!(AgentsSyncedDataItemSkillFilesItem {
    pub rel: String => req, RULE_6;
    pub mode: i64 => req, RULE_101;
    pub sha: String => req, RULE_100;
} [req mode, req rel, req sha]);

deep_contracts::record!(AgentsSyncedDataItemSkill {
    pub name: String => req, RULE_6;
    pub repo: String => req, RULE_6;
    pub commit: String => req, RULE_6;
    pub path: String => req, RULE_6;
    pub digest: String => req, RULE_100;
    pub files: Vec<AgentsSyncedDataItemSkillFilesItem> => req, RULE_102;
    pub license: String => req, RULE_6;
    pub scripts: Vec<String> => req, RULE_103;
    pub findings: Vec<String> => req, RULE_103;
} [req commit, req digest, req files, req findings, req license, req name, req path, req repo, req scripts]);

deep_contracts::record!(AgentsSyncedDataItem {
    pub kind: AgentsSyncedDataItemKind => req, RULE_15;
    pub server: AgentsSyncedDataItemServer => opt;
    pub skill: AgentsSyncedDataItemSkill => opt;
} [req kind, opt server, opt skill]);

deep_contracts::record!(AgentsSyncedData {
    pub sync: String => req, RULE_98;
    pub item: AgentsSyncedDataItem => req;
    pub agents: Vec<String> => req, RULE_104;
} [req agents, req item, req sync]);

deep_contracts::record!(AgentsSynced {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AgentsSyncedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AgentsSyncedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AnswerRefusedV;

impl Contract for AnswerRefusedV {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "1").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("1");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AnswerRefusedKind;

impl Contract for AnswerRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"answer.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"answer.refused\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AnswerRefusedWriter;

impl Contract for AnswerRefusedWriter {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"core\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"core\"");
    }
}

deep_contracts::enumeration!(AnswerRefusedDataOutcome ["answered" => Ok(Self::Answered), "decided_for_you" => Ok(Self::DecidedForYou), "escalated" => Ok(Self::Escalated), "defaulted" => Ok(Self::Defaulted), "unanswerable" => Ok(Self::Unanswerable), "cancelled" => Ok(Self::Cancelled), "superseded" => Ok(Self::Superseded), "moot" => Ok(Self::Moot), "unanswered" => Ok(Self::Unanswered)]);

deep_contracts::enumeration!(AnswerRefusedDataVia ["card" => Ok(Self::Card), "inbox" => Ok(Self::Inbox)]);

deep_contracts::record!(AnswerRefusedData {
    pub outcome: AnswerRefusedDataOutcome => req;
    pub closed_at: i64 => req, RULE_4;
    pub via: AnswerRefusedDataVia => req;
    pub option: Option<String> => req, RULE_14;
} [req closed_at, req option, req outcome, req via]);

deep_contracts::record!(AnswerRefused {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: AnswerRefusedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AnswerRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ApprovalHeldKind;

impl Contract for ApprovalHeldKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"approval.held\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"approval.held\"");
    }
}

deep_contracts::record!(ApprovalHeldData {
    pub until: i64 => req, RULE_4;
    pub steps: Vec<String> => req, RULE_107;
} [req steps, req until]);

deep_contracts::record!(ApprovalHeld {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ApprovalHeldKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ApprovalHeldData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ApprovalStartedKind;

impl Contract for ApprovalStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"approval.started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"approval.started\"");
    }
}

deep_contracts::record!(ApprovalStartedData {
    pub steps: Vec<String> => req, RULE_107;
} [req steps]);

deep_contracts::record!(ApprovalStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ApprovalStartedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ApprovalStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ApprovalWithdrawnKind;

impl Contract for ApprovalWithdrawnKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"approval.withdrawn\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"approval.withdrawn\"");
    }
}

deep_contracts::record!(ApprovalWithdrawnData {
    pub steps: Vec<String> => req, RULE_107;
    pub restarted: bool => req;
} [req restarted, req steps]);

deep_contracts::record!(ApprovalWithdrawn {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ApprovalWithdrawnKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ApprovalWithdrawnData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ArchiveQuietKind;

impl Contract for ArchiveQuietKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"archive.quiet\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"archive.quiet\"");
    }
}

deep_contracts::record!(ArchiveQuietData {
    pub agent: String => req, RULE_6;
    pub last: i64 => req, RULE_4;
} [req agent, req last]);

deep_contracts::record!(ArchiveQuiet {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ArchiveQuietKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ArchiveQuietData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredKind;

impl Contract for AskAnsweredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.answered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.answered\"");
    }
}

deep_contracts::enumeration!(AskAnsweredDataDecision ["allow" => Ok(Self::Allow), "deny" => Ok(Self::Deny), "none" => Ok(Self::None)]);

deep_contracts::record!(AskAnsweredData {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
} [req answer, req decision, req plan_hash]);

deep_contracts::record!(AskAnswered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredV2PinnedToCommitKind;

impl Contract for AskAnsweredV2PinnedToCommitKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"commit\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"commit\"");
    }
}

deep_contracts::record!(AskAnsweredV2PinnedToCommit {
    pub kind: AskAnsweredV2PinnedToCommitKind => req;
    pub r#ref: String => req "ref", RULE_112;
} [req kind, req r#ref "ref"]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredV2PinnedToDocRevisionKind;

impl Contract for AskAnsweredV2PinnedToDocRevisionKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"doc_revision\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"doc_revision\"");
    }
}

deep_contracts::record!(AskAnsweredV2PinnedToDocRevision {
    pub kind: AskAnsweredV2PinnedToDocRevisionKind => req;
    pub r#ref: String => req "ref", RULE_6;
} [req kind, req r#ref "ref"]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredV2PinnedToEvidenceKind;

impl Contract for AskAnsweredV2PinnedToEvidenceKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"evidence\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"evidence\"");
    }
}

deep_contracts::record!(AskAnsweredV2PinnedToEvidence {
    pub kind: AskAnsweredV2PinnedToEvidenceKind => req;
    pub r#ref: String => req "ref", RULE_100;
} [req kind, req r#ref "ref"]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskAnsweredV2PinnedTo {
    Commit(AskAnsweredV2PinnedToCommit),
    DocRevision(AskAnsweredV2PinnedToDocRevision),
    Evidence(AskAnsweredV2PinnedToEvidence),
}

impl Contract for AskAnsweredV2PinnedTo {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"commit\"" => Ok(Self::Commit(<AskAnsweredV2PinnedToCommit as Contract>::read(node, at)?)),
            "\"doc_revision\"" => Ok(Self::DocRevision(<AskAnsweredV2PinnedToDocRevision as Contract>::read(node, at)?)),
            "\"evidence\"" => Ok(Self::Evidence(<AskAnsweredV2PinnedToEvidence as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Commit(inner) => inner.write_json(out),
            Self::DocRevision(inner) => inner.write_json(out),
            Self::Evidence(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::enumeration!(AskAnsweredV2DataVia ["card" => Ok(Self::Card), "inbox" => Ok(Self::Inbox), "session" => Ok(Self::Session)]);

deep_contracts::record!(AskAnsweredV2Data {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
    pub via: AskAnsweredV2DataVia => req;
    pub verified: bool => req;
    pub on: AskAnsweredV2PinnedTo => req;
    pub token: Option<String> => req, RULE_14;
} [req answer, req decision, req on, req plan_hash, req token, req verified, req via]);

deep_contracts::record!(AskAnsweredV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskAnsweredV3PinnedTo = AskAnsweredV2PinnedTo;

deep_contracts::record!(AskAnsweredV3Data {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
    pub via: AskAnsweredV2DataVia => req;
    pub verified: bool => req;
    pub on: AskAnsweredV2PinnedTo => req;
    pub token: Option<String> => req, RULE_14;
    pub steps: Vec<i64> => opt, RULE_113;
} [req answer, req decision, req on, req plan_hash, opt steps, req token, req verified, req via]);

deep_contracts::record!(AskAnsweredV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskAnsweredV4PinnedTo = AskAnsweredV2PinnedTo;

deep_contracts::record!(AskAnsweredV4Data {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
    pub via: AskAnsweredV2DataVia => req;
    pub verified: bool => req;
    pub on: AskAnsweredV2PinnedTo => req;
    pub token: Option<String> => req, RULE_14;
    pub steps: Vec<i64> => opt, RULE_113;
    pub words: Option<String> => req, RULE_14;
    pub image: Option<String> => req, RULE_110;
} [req answer, req decision, req image, req on, req plan_hash, opt steps, req token, req verified, req via, req words]);

deep_contracts::record!(AskAnsweredV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskAnsweredV5PinnedTo = AskAnsweredV2PinnedTo;

deep_contracts::enumeration!(AskAnsweredV5DataVia ["card" => Ok(Self::Card), "inbox" => Ok(Self::Inbox), "session" => Ok(Self::Session), "channel" => Ok(Self::Channel)]);

deep_contracts::record!(AskAnsweredV5Data {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
    pub via: AskAnsweredV5DataVia => req;
    pub verified: bool => req;
    pub on: AskAnsweredV2PinnedTo => req;
    pub token: Option<String> => req, RULE_14;
    pub steps: Vec<i64> => opt, RULE_113;
    pub words: Option<String> => req, RULE_14;
    pub image: Option<String> => req, RULE_110;
} [req answer, req decision, req image, req on, req plan_hash, opt steps, req token, req verified, req via, req words]);

deep_contracts::record!(AskAnsweredV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskAnsweredV6PinnedTo = AskAnsweredV2PinnedTo;

#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredV6V;

impl Contract for AskAnsweredV6V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "6").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("6");
    }
}

deep_contracts::record!(AskAnsweredV6Data {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
    pub via: AskAnsweredV5DataVia => req;
    pub verified: bool => req;
    pub on: AskAnsweredV2PinnedTo => req;
    pub token: Option<String> => req, RULE_14;
    pub steps: Vec<i64> => opt, RULE_113;
    pub words: Option<String> => req, RULE_14;
    pub image: Option<String> => req, RULE_110;
    pub option: Option<String> => req, RULE_14;
} [req answer, req decision, req image, req on, req option, req plan_hash, opt steps, req token, req verified, req via, req words]);

deep_contracts::record!(AskAnsweredV6 {
    pub v: AskAnsweredV6V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV6Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskAnsweredV7PinnedTo = AskAnsweredV2PinnedTo;

#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredV7V;

impl Contract for AskAnsweredV7V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "7").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("7");
    }
}

deep_contracts::record!(AskAnsweredV7DataPicturesItem {
    pub sha256: String => req, RULE_100;
    pub shown: bool => req;
    pub scale: f64 => req, RULE_114;
    pub ms: i64 => req, RULE_4;
} [req ms, req scale, req sha256, req shown]);

deep_contracts::record!(AskAnsweredV7Data {
    pub answer: String => req, RULE_6;
    pub plan_hash: Option<String> => req, RULE_110;
    pub decision: AskAnsweredDataDecision => req;
    pub via: AskAnsweredV5DataVia => req;
    pub verified: bool => req;
    pub on: AskAnsweredV2PinnedTo => req;
    pub token: Option<String> => req, RULE_14;
    pub steps: Vec<i64> => opt, RULE_113;
    pub words: Option<String> => req, RULE_14;
    pub image: Option<String> => req, RULE_110;
    pub option: Option<String> => req, RULE_14;
    pub pictures: Vec<AskAnsweredV7DataPicturesItem> => opt, RULE_115;
} [req answer, req decision, req image, req on, req option, opt pictures, req plan_hash, opt steps, req token, req verified, req via, req words]);

deep_contracts::record!(AskAnsweredV7 {
    pub v: AskAnsweredV7V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV7Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskAnsweredV8PinnedTo = AskAnsweredV2PinnedTo;

#[derive(Debug, Clone, PartialEq)]
pub struct AskAnsweredV8V;

impl Contract for AskAnsweredV8V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "8").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("8");
    }
}

deep_contracts::record!(AskAnsweredV8 {
    pub v: AskAnsweredV8V => req;
    pub id: String => req, RULE_0;
    pub kind: AskAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredV7Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskBatchedKind;

impl Contract for AskBatchedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.batched\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.batched\"");
    }
}

deep_contracts::record!(AskBatchedDataAsksItem {
    pub ask: String => req, RULE_116;
    pub plan_hash: Option<String> => req, RULE_110;
} [req ask, req plan_hash]);

deep_contracts::record!(AskBatchedData {
    pub batch: String => req, RULE_6;
    pub asks: Vec<AskBatchedDataAsksItem> => req;
} [req asks, req batch]);

deep_contracts::record!(AskBatched {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskBatchedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskBatchedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskCancelledKind;

impl Contract for AskCancelledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.cancelled\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.cancelled\"");
    }
}

deep_contracts::record!(AskCancelled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskCancelledKind => req;
    pub subject: String => req, RULE_106;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskCreatedPinnedTo = AskAnsweredV2PinnedTo;

deep_contracts::record!(AskCreatedOptionsItem {
    pub id: String => req, RULE_6;
    pub label: String => req, RULE_6;
    pub decision: AskAnsweredDataDecision => req;
} [req decision, req id, req label]);

pub type AskCreatedOptions = Vec<AskCreatedOptionsItem>;

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedKind;

impl Contract for AskCreatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.created\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.created\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedDataAuthorityKind;

impl Contract for AskCreatedDataAuthorityKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"authority\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"authority\"");
    }
}

deep_contracts::record!(AskCreatedDataAuthority {
    pub kind: AskCreatedDataAuthorityKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedDataUnblockKind;

impl Contract for AskCreatedDataUnblockKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"unblock\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"unblock\"");
    }
}

deep_contracts::record!(AskCreatedDataUnblock {
    pub kind: AskCreatedDataUnblockKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub steps: Vec<String> => req, RULE_13;
    pub r#where: String => req "where", RULE_6;
    pub why: String => req, RULE_6;
    pub unblocks: Vec<String> => req, RULE_120;
    pub proves: String => req, RULE_6;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req proves, req provisional, req question, req recommended, req steps, req unblocks, req r#where "where", req why]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedDataTasteKind;

impl Contract for AskCreatedDataTasteKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"taste\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"taste\"");
    }
}

deep_contracts::record!(AskCreatedDataTaste {
    pub kind: AskCreatedDataTasteKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedDataExceptionKind;

impl Contract for AskCreatedDataExceptionKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"exception\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"exception\"");
    }
}

deep_contracts::record!(AskCreatedDataException {
    pub kind: AskCreatedDataExceptionKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedDataChoiceKind;

impl Contract for AskCreatedDataChoiceKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"choice\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"choice\"");
    }
}

deep_contracts::record!(AskCreatedDataChoice {
    pub kind: AskCreatedDataChoiceKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedDataDefinitionKind;

impl Contract for AskCreatedDataDefinitionKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"definition\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"definition\"");
    }
}

deep_contracts::record!(AskCreatedDataDefinition {
    pub kind: AskCreatedDataDefinitionKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedData {
    Authority(AskCreatedDataAuthority),
    Unblock(AskCreatedDataUnblock),
    Taste(AskCreatedDataTaste),
    Exception(AskCreatedDataException),
    Choice(AskCreatedDataChoice),
    Definition(AskCreatedDataDefinition),
}

impl Contract for AskCreatedData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedDataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedDataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedDataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedDataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedDataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedDataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskCreatedV2PinnedTo = AskAnsweredV2PinnedTo;

pub type AskCreatedV2Options = Vec<AskCreatedOptionsItem>;

deep_contracts::record!(AskCreatedV2DataTasteDroppedItem {
    pub option: String => req, RULE_6;
    pub same_as: String => req, RULE_6;
} [req option, req same_as]);

deep_contracts::record!(AskCreatedV2DataTaste {
    pub kind: AskCreatedDataTasteKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub dropped: Vec<AskCreatedV2DataTasteDroppedItem> => opt;
} [req deadline, req default, opt dropped, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV2Data {
    Authority(AskCreatedDataAuthority),
    Unblock(AskCreatedDataUnblock),
    Taste(AskCreatedV2DataTaste),
    Exception(AskCreatedDataException),
    Choice(AskCreatedDataChoice),
    Definition(AskCreatedDataDefinition),
}

impl Contract for AskCreatedV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedDataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedDataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedV2DataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedDataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedDataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedDataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskCreatedV3PinnedTo = AskAnsweredV2PinnedTo;

pub type AskCreatedV3Options = Vec<AskCreatedOptionsItem>;

deep_contracts::record!(AskCreatedV3DataUnblockThread {
    pub link: String => req, RULE_6;
    pub expect: String => req, RULE_6;
} [req expect, req link]);

deep_contracts::record!(AskCreatedV3DataUnblock {
    pub kind: AskCreatedDataUnblockKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub steps: Vec<String> => req, RULE_121;
    pub r#where: String => req "where", RULE_6;
    pub why: String => req, RULE_6;
    pub unblocks: Vec<String> => req, RULE_122;
    pub proves: String => req, RULE_6;
    pub cost_usd: f64 => opt, RULE_4;
    pub thread: AskCreatedV3DataUnblockThread => opt;
} [opt cost_usd, req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req proves, req provisional, req question, req recommended, req steps, opt thread, req unblocks, req r#where "where", req why]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV3Data {
    Authority(AskCreatedDataAuthority),
    Unblock(AskCreatedV3DataUnblock),
    Taste(AskCreatedV2DataTaste),
    Exception(AskCreatedDataException),
    Choice(AskCreatedDataChoice),
    Definition(AskCreatedDataDefinition),
}

impl Contract for AskCreatedV3Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedDataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedV3DataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedV2DataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedDataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedDataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedDataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskCreatedV4PinnedTo = AskAnsweredV2PinnedTo;

pub type AskCreatedV4Options = Vec<AskCreatedOptionsItem>;

deep_contracts::record!(AskCreatedV4SubjectEffectTarget {
    pub kind: String => req, RULE_6;
    pub r#ref: String => req "ref", RULE_6;
    pub owner: String => req, RULE_6;
} [req kind, req owner, req r#ref "ref"]);

deep_contracts::record!(AskCreatedV4SubjectEffectChange {
    pub kind: String => req, RULE_6;
    pub lines: i64 => req, RULE_4;
    pub paths: Vec<String> => req, RULE_13;
} [req kind, req lines, req paths]);

deep_contracts::record!(AskCreatedV4SubjectEffect {
    pub effect: String => req, RULE_6;
    pub target: AskCreatedV4SubjectEffectTarget => req;
    pub change: Option<AskCreatedV4SubjectEffectChange> => req;
} [req change, req effect, req target]);

deep_contracts::record!(AskCreatedV4SubjectTaste {
    pub screen: String => req, RULE_6;
    pub element: String => req, RULE_6;
} [req element, req screen]);

deep_contracts::record!(AskCreatedV4SubjectPoint {
    pub point: String => req, RULE_6;
} [req point]);

deep_contracts::record!(AskCreatedV4DataAuthority {
    pub kind: AskCreatedDataAuthorityKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectEffect => opt;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

deep_contracts::record!(AskCreatedV4DataUnblock {
    pub kind: AskCreatedDataUnblockKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub steps: Vec<String> => req, RULE_121;
    pub r#where: String => req "where", RULE_6;
    pub why: String => req, RULE_6;
    pub unblocks: Vec<String> => req, RULE_122;
    pub proves: String => req, RULE_6;
    pub cost_usd: f64 => opt, RULE_4;
} [opt cost_usd, req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req proves, req provisional, req question, req recommended, req steps, req unblocks, req r#where "where", req why]);

deep_contracts::record!(AskCreatedV4DataTaste {
    pub kind: AskCreatedDataTasteKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub dropped: Vec<AskCreatedV2DataTasteDroppedItem> => opt;
    pub subject: AskCreatedV4SubjectTaste => opt;
} [req deadline, req default, opt dropped, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

deep_contracts::record!(AskCreatedV4DataChoice {
    pub kind: AskCreatedDataChoiceKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectPoint => opt;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

deep_contracts::record!(AskCreatedV4DataDefinition {
    pub kind: AskCreatedDataDefinitionKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectPoint => opt;
} [req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV4Data {
    Authority(AskCreatedV4DataAuthority),
    Unblock(AskCreatedV4DataUnblock),
    Taste(AskCreatedV4DataTaste),
    Exception(AskCreatedDataException),
    Choice(AskCreatedV4DataChoice),
    Definition(AskCreatedV4DataDefinition),
}

impl Contract for AskCreatedV4Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedV4DataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedV4DataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedV4DataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedDataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedV4DataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedV4DataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskCreatedV5PinnedTo = AskAnsweredV2PinnedTo;

pub type AskCreatedV5Options = Vec<AskCreatedOptionsItem>;

pub type AskCreatedV5SubjectEffect = AskCreatedV4SubjectEffect;

pub type AskCreatedV5SubjectTaste = AskCreatedV4SubjectTaste;

pub type AskCreatedV5SubjectPoint = AskCreatedV4SubjectPoint;

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedV5DataAuthorityActionKind;

impl Contract for AskCreatedV5DataAuthorityActionKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"budget.issue\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"budget.issue\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedV5DataAuthorityActionScopeKind;

impl Contract for AskCreatedV5DataAuthorityActionScopeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"issue\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"issue\"");
    }
}

deep_contracts::record!(AskCreatedV5DataAuthorityActionScope {
    pub kind: AskCreatedV5DataAuthorityActionScopeKind => req;
    pub r#ref: String => req "ref", RULE_124;
} [req kind, req r#ref "ref"]);

deep_contracts::record!(AskCreatedV5DataAuthorityAction {
    pub kind: AskCreatedV5DataAuthorityActionKind => req;
    pub scope: AskCreatedV5DataAuthorityActionScope => req;
    pub runs: i64 => req, RULE_5;
    pub cap_usd: f64 => req, RULE_63;
    pub ends: i64 => req, RULE_4;
} [req cap_usd, req ends, req kind, req runs, req scope]);

deep_contracts::record!(AskCreatedV5DataAuthority {
    pub kind: AskCreatedDataAuthorityKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectEffect => opt;
    pub action: AskCreatedV5DataAuthorityAction => opt;
} [opt action, req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedV5DataExceptionActionClaimStalledKind;

impl Contract for AskCreatedV5DataExceptionActionClaimStalledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"claim.stalled\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"claim.stalled\"");
    }
}

deep_contracts::record!(AskCreatedV5DataExceptionActionClaimStalled {
    pub kind: AskCreatedV5DataExceptionActionClaimStalledKind => req;
    pub task: String => req, RULE_124;
} [req kind, req task]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskCreatedV5DataExceptionActionSwitchOffKind;

impl Contract for AskCreatedV5DataExceptionActionSwitchOffKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"switch.off\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"switch.off\"");
    }
}

deep_contracts::record!(AskCreatedV5DataExceptionActionSwitchOff {
    pub kind: AskCreatedV5DataExceptionActionSwitchOffKind => req;
    pub repo: String => req, RULE_6;
    pub name: String => req, RULE_6;
    pub deployed: String => req, RULE_6;
    pub task: String => req, RULE_124;
    pub issue: i64 => req, RULE_5;
} [req deployed, req issue, req kind, req name, req repo, req task]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV5DataExceptionAction {
    ClaimStalled(AskCreatedV5DataExceptionActionClaimStalled),
    SwitchOff(AskCreatedV5DataExceptionActionSwitchOff),
}

impl Contract for AskCreatedV5DataExceptionAction {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"claim.stalled\"" => Ok(Self::ClaimStalled(<AskCreatedV5DataExceptionActionClaimStalled as Contract>::read(node, at)?)),
            "\"switch.off\"" => Ok(Self::SwitchOff(<AskCreatedV5DataExceptionActionSwitchOff as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::ClaimStalled(inner) => inner.write_json(out),
            Self::SwitchOff(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV5DataException {
    pub kind: AskCreatedDataExceptionKind => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub action: AskCreatedV5DataExceptionAction => opt;
} [opt action, req deadline, req default, req fallback, req key, req kind, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV5Data {
    Authority(AskCreatedV5DataAuthority),
    Unblock(AskCreatedV4DataUnblock),
    Taste(AskCreatedV4DataTaste),
    Exception(AskCreatedV5DataException),
    Choice(AskCreatedV4DataChoice),
    Definition(AskCreatedV4DataDefinition),
}

impl Contract for AskCreatedV5Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedV5DataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedV4DataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedV4DataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedV5DataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedV4DataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedV4DataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(AskCreatedV6MayAnswer ["trusted_path" => Ok(Self::TrustedPath), "verified_channel" => Ok(Self::VerifiedChannel)]);

pub type AskCreatedV6PinnedTo = AskAnsweredV2PinnedTo;

pub type AskCreatedV6Options = Vec<AskCreatedOptionsItem>;

pub type AskCreatedV6SubjectEffect = AskCreatedV4SubjectEffect;

pub type AskCreatedV6SubjectTaste = AskCreatedV4SubjectTaste;

pub type AskCreatedV6SubjectPoint = AskCreatedV4SubjectPoint;

deep_contracts::record!(AskCreatedV6DataAuthority {
    pub kind: AskCreatedDataAuthorityKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectEffect => opt;
    pub action: AskCreatedV5DataAuthorityAction => opt;
} [opt action, req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

deep_contracts::record!(AskCreatedV6DataUnblock {
    pub kind: AskCreatedDataUnblockKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub steps: Vec<String> => req, RULE_121;
    pub r#where: String => req "where", RULE_6;
    pub why: String => req, RULE_6;
    pub unblocks: Vec<String> => req, RULE_122;
    pub proves: String => req, RULE_6;
    pub cost_usd: f64 => opt, RULE_4;
    pub thread: AskCreatedV3DataUnblockThread => opt;
} [opt cost_usd, req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req proves, req provisional, req question, req recommended, req steps, opt thread, req unblocks, req r#where "where", req why]);

deep_contracts::record!(AskCreatedV6DataTaste {
    pub kind: AskCreatedDataTasteKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub dropped: Vec<AskCreatedV2DataTasteDroppedItem> => opt;
    pub subject: AskCreatedV4SubjectTaste => opt;
} [req deadline, req default, opt dropped, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

deep_contracts::record!(AskCreatedV6DataException {
    pub kind: AskCreatedDataExceptionKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub action: AskCreatedV5DataExceptionAction => opt;
} [opt action, req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

deep_contracts::record!(AskCreatedV6DataChoice {
    pub kind: AskCreatedDataChoiceKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectPoint => opt;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

deep_contracts::record!(AskCreatedV6DataDefinition {
    pub kind: AskCreatedDataDefinitionKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub subject: AskCreatedV4SubjectPoint => opt;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended, opt subject]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV6Data {
    Authority(AskCreatedV6DataAuthority),
    Unblock(AskCreatedV6DataUnblock),
    Taste(AskCreatedV6DataTaste),
    Exception(AskCreatedV6DataException),
    Choice(AskCreatedV6DataChoice),
    Definition(AskCreatedV6DataDefinition),
}

impl Contract for AskCreatedV6Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedV6DataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedV6DataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedV6DataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedV6DataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedV6DataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedV6DataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV6 {
    pub v: AskAnsweredV6V => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedV6Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskCreatedV7MayAnswer = AskCreatedV6MayAnswer;

pub type AskCreatedV7PinnedTo = AskAnsweredV2PinnedTo;

pub type AskCreatedV7Options = Vec<AskCreatedOptionsItem>;

pub type AskCreatedV7SubjectEffect = AskCreatedV4SubjectEffect;

pub type AskCreatedV7SubjectTaste = AskCreatedV4SubjectTaste;

pub type AskCreatedV7SubjectPoint = AskCreatedV4SubjectPoint;

deep_contracts::record!(AskCreatedV7DataUnblockFix {
    pub recipe: String => req, RULE_6;
    pub changes: String => req, RULE_6;
} [req changes, req recipe]);

deep_contracts::record!(AskCreatedV7DataUnblock {
    pub kind: AskCreatedDataUnblockKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub steps: Vec<String> => req, RULE_121;
    pub r#where: String => req "where", RULE_6;
    pub why: String => req, RULE_6;
    pub unblocks: Vec<String> => req, RULE_122;
    pub proves: String => req, RULE_6;
    pub cost_usd: f64 => opt, RULE_4;
    pub thread: AskCreatedV3DataUnblockThread => opt;
    pub fix: AskCreatedV7DataUnblockFix => opt;
    pub bundle: String => opt, RULE_6;
} [opt bundle, opt cost_usd, req deadline, req default, req fallback, opt fix, req key, req kind, req may_answer, req options, req owner, req pinned_to, req proves, req provisional, req question, req recommended, req steps, opt thread, req unblocks, req r#where "where", req why]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskCreatedV7Data {
    Authority(AskCreatedV6DataAuthority),
    Unblock(AskCreatedV7DataUnblock),
    Taste(AskCreatedV6DataTaste),
    Exception(AskCreatedV6DataException),
    Choice(AskCreatedV6DataChoice),
    Definition(AskCreatedV6DataDefinition),
}

impl Contract for AskCreatedV7Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskCreatedV6DataAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskCreatedV7DataUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskCreatedV6DataTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskCreatedV6DataException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskCreatedV6DataChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskCreatedV6DataDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskCreatedV7 {
    pub v: AskAnsweredV7V => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskCreatedV7Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskDefaultedKind;

impl Contract for AskDefaultedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.defaulted\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.defaulted\"");
    }
}

deep_contracts::record!(AskDefaulted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskDefaultedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskEscalatedKind;

impl Contract for AskEscalatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.escalated\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.escalated\"");
    }
}

deep_contracts::record!(AskEscalated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskEscalatedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskAnsweredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskHandedKind;

impl Contract for AskHandedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.handed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.handed\"");
    }
}

deep_contracts::record!(AskHandedData {
    pub from: String => req, RULE_126;
    pub to: String => req, RULE_126;
    pub why: String => req, RULE_6;
} [req from, req to, req why]);

deep_contracts::record!(AskHanded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskHandedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskHandedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskLaterKind;

impl Contract for AskLaterKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.later\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.later\"");
    }
}

deep_contracts::enumeration!(AskLaterWriter ["app" => Ok(Self::App), "cli" => Ok(Self::Cli), "core" => Ok(Self::Core)]);

deep_contracts::record!(AskLaterData {
    pub until: i64 => req, RULE_4;
} [req until]);

deep_contracts::record!(AskLater {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskLaterKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AskLaterWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskLaterData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskMootKind;

impl Contract for AskMootKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.moot\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.moot\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct AskMootDataCheckPassedBecause;

impl Contract for AskMootDataCheckPassedBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"check_passed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"check_passed\"");
    }
}

deep_contracts::record!(AskMootDataCheckPassed {
    pub because: AskMootDataCheckPassedBecause => req;
    pub verdict: String => req, RULE_128;
} [req because, req verdict]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskMootDataAttemptReplacedBecause;

impl Contract for AskMootDataAttemptReplacedBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"attempt_replaced\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"attempt_replaced\"");
    }
}

deep_contracts::record!(AskMootDataAttemptReplaced {
    pub because: AskMootDataAttemptReplacedBecause => req;
    pub session: String => req, RULE_129;
} [req because, req session]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskMootData {
    CheckPassed(AskMootDataCheckPassed),
    AttemptReplaced(AskMootDataAttemptReplaced),
}

impl Contract for AskMootData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "because")?.as_str() {
            "\"check_passed\"" => Ok(Self::CheckPassed(<AskMootDataCheckPassed as Contract>::read(node, at)?)),
            "\"attempt_replaced\"" => Ok(Self::AttemptReplaced(<AskMootDataAttemptReplaced as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/because")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::CheckPassed(inner) => inner.write_json(out),
            Self::AttemptReplaced(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskMoot {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskMootKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskMootData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskMootV2DataWindowResetBecause;

impl Contract for AskMootV2DataWindowResetBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"window_reset\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"window_reset\"");
    }
}

deep_contracts::record!(AskMootV2DataWindowReset {
    pub because: AskMootV2DataWindowResetBecause => req;
    pub at: i64 => req, RULE_4;
} [req at, req because]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskMootV2DataThreadRepliedBecause;

impl Contract for AskMootV2DataThreadRepliedBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"thread_replied\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"thread_replied\"");
    }
}

deep_contracts::record!(AskMootV2DataThreadReplied {
    pub because: AskMootV2DataThreadRepliedBecause => req;
    pub link: String => req, RULE_6;
} [req because, req link]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskMootV2DataNetworkReachedBecause;

impl Contract for AskMootV2DataNetworkReachedBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"network_reached\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"network_reached\"");
    }
}

deep_contracts::record!(AskMootV2DataNetworkReached {
    pub because: AskMootV2DataNetworkReachedBecause => req;
    pub host: String => req, RULE_6;
} [req because, req host]);

#[derive(Debug, Clone, PartialEq)]
pub struct AskMootV2DataSignedInBecause;

impl Contract for AskMootV2DataSignedInBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"signed_in\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"signed_in\"");
    }
}

deep_contracts::record!(AskMootV2DataSignedIn {
    pub because: AskMootV2DataSignedInBecause => req;
    pub agent: String => req, RULE_6;
    pub account: Option<String> => req, RULE_16;
} [req account, req agent, req because]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskMootV2Data {
    CheckPassed(AskMootDataCheckPassed),
    AttemptReplaced(AskMootDataAttemptReplaced),
    WindowReset(AskMootV2DataWindowReset),
    ThreadReplied(AskMootV2DataThreadReplied),
    NetworkReached(AskMootV2DataNetworkReached),
    SignedIn(AskMootV2DataSignedIn),
}

impl Contract for AskMootV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "because")?.as_str() {
            "\"check_passed\"" => Ok(Self::CheckPassed(<AskMootDataCheckPassed as Contract>::read(node, at)?)),
            "\"attempt_replaced\"" => Ok(Self::AttemptReplaced(<AskMootDataAttemptReplaced as Contract>::read(node, at)?)),
            "\"window_reset\"" => Ok(Self::WindowReset(<AskMootV2DataWindowReset as Contract>::read(node, at)?)),
            "\"thread_replied\"" => Ok(Self::ThreadReplied(<AskMootV2DataThreadReplied as Contract>::read(node, at)?)),
            "\"network_reached\"" => Ok(Self::NetworkReached(<AskMootV2DataNetworkReached as Contract>::read(node, at)?)),
            "\"signed_in\"" => Ok(Self::SignedIn(<AskMootV2DataSignedIn as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/because")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::CheckPassed(inner) => inner.write_json(out),
            Self::AttemptReplaced(inner) => inner.write_json(out),
            Self::WindowReset(inner) => inner.write_json(out),
            Self::ThreadReplied(inner) => inner.write_json(out),
            Self::NetworkReached(inner) => inner.write_json(out),
            Self::SignedIn(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskMootV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: AskMootKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskMootV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskMootV3DataItemClearedBecause;

impl Contract for AskMootV3DataItemClearedBecause {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"item_cleared\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"item_cleared\"");
    }
}

deep_contracts::record!(AskMootV3DataItemCleared {
    pub because: AskMootV3DataItemClearedBecause => req;
    pub item: String => req, RULE_6;
} [req because, req item]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskMootV3Data {
    CheckPassed(AskMootDataCheckPassed),
    AttemptReplaced(AskMootDataAttemptReplaced),
    WindowReset(AskMootV2DataWindowReset),
    ThreadReplied(AskMootV2DataThreadReplied),
    NetworkReached(AskMootV2DataNetworkReached),
    SignedIn(AskMootV2DataSignedIn),
    ItemCleared(AskMootV3DataItemCleared),
}

impl Contract for AskMootV3Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "because")?.as_str() {
            "\"check_passed\"" => Ok(Self::CheckPassed(<AskMootDataCheckPassed as Contract>::read(node, at)?)),
            "\"attempt_replaced\"" => Ok(Self::AttemptReplaced(<AskMootDataAttemptReplaced as Contract>::read(node, at)?)),
            "\"window_reset\"" => Ok(Self::WindowReset(<AskMootV2DataWindowReset as Contract>::read(node, at)?)),
            "\"thread_replied\"" => Ok(Self::ThreadReplied(<AskMootV2DataThreadReplied as Contract>::read(node, at)?)),
            "\"network_reached\"" => Ok(Self::NetworkReached(<AskMootV2DataNetworkReached as Contract>::read(node, at)?)),
            "\"signed_in\"" => Ok(Self::SignedIn(<AskMootV2DataSignedIn as Contract>::read(node, at)?)),
            "\"item_cleared\"" => Ok(Self::ItemCleared(<AskMootV3DataItemCleared as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/because")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::CheckPassed(inner) => inner.write_json(out),
            Self::AttemptReplaced(inner) => inner.write_json(out),
            Self::WindowReset(inner) => inner.write_json(out),
            Self::ThreadReplied(inner) => inner.write_json(out),
            Self::NetworkReached(inner) => inner.write_json(out),
            Self::SignedIn(inner) => inner.write_json(out),
            Self::ItemCleared(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskMootV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: AskMootKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskMootV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskRoutedKind;

impl Contract for AskRoutedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.routed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.routed\"");
    }
}

deep_contracts::enumeration!(AskRoutedDataBecause ["owners" => Ok(Self::Owners), "approver" => Ok(Self::Approver), "half_deadline" => Ok(Self::HalfDeadline)]);

deep_contracts::record!(AskRoutedData {
    pub to: String => req, RULE_126;
    pub first: Option<String> => req, RULE_130;
    pub next: Option<String> => req, RULE_130;
    pub because: AskRoutedDataBecause => req;
} [req because, req first, req next, req to]);

deep_contracts::record!(AskRouted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskRoutedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskRoutedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(AskRoutedV2DataBecause ["owners" => Ok(Self::Owners), "approver" => Ok(Self::Approver), "approvers" => Ok(Self::Approvers), "half_deadline" => Ok(Self::HalfDeadline)]);

deep_contracts::record!(AskRoutedV2Data {
    pub to: String => req, RULE_126;
    pub first: Option<String> => req, RULE_130;
    pub next: Option<String> => req, RULE_130;
    pub because: AskRoutedV2DataBecause => req;
} [req because, req first, req next, req to]);

deep_contracts::record!(AskRoutedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: AskRoutedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskRoutedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type AskSourcesPinnedTo = AskAnsweredV2PinnedTo;

pub type AskSourcesOptions = Vec<AskCreatedOptionsItem>;

pub type AskSourcesAsk = AskCreatedData;

deep_contracts::enumeration!(AskSourcesItemKind ["authority" => Ok(Self::Authority), "unblock" => Ok(Self::Unblock), "taste" => Ok(Self::Taste), "exception" => Ok(Self::Exception), "choice" => Ok(Self::Choice), "definition" => Ok(Self::Definition)]);

deep_contracts::record!(AskSourcesItemFixtureAtDeadline {
    pub decision: AskAnsweredDataDecision => req;
} [req decision]);

deep_contracts::record!(AskSourcesItemFixture {
    pub ask: AskCreatedData => req;
    pub at_deadline: AskSourcesItemFixtureAtDeadline => req;
} [req ask, req at_deadline]);

deep_contracts::record!(AskSourcesItem {
    pub source: String => req, RULE_132;
    pub kind: AskSourcesItemKind => req;
    pub fixture: AskSourcesItemFixture => req;
} [req fixture, req kind, req source]);

pub type AskSources = Vec<AskSourcesItem>;
} {}}

deep_contracts::hub! {{
pub type AskSourcesV2MayAnswer = AskCreatedV6MayAnswer;

pub type AskSourcesV2PinnedTo = AskAnsweredV2PinnedTo;

pub type AskSourcesV2Options = Vec<AskCreatedOptionsItem>;

deep_contracts::record!(AskSourcesV2AskAuthority {
    pub kind: AskCreatedDataAuthorityKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

deep_contracts::record!(AskSourcesV2AskUnblock {
    pub kind: AskCreatedDataUnblockKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
    pub steps: Vec<String> => req, RULE_13;
    pub r#where: String => req "where", RULE_6;
    pub why: String => req, RULE_6;
    pub unblocks: Vec<String> => req, RULE_120;
    pub proves: String => req, RULE_6;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req proves, req provisional, req question, req recommended, req steps, req unblocks, req r#where "where", req why]);

deep_contracts::record!(AskSourcesV2AskTaste {
    pub kind: AskCreatedDataTasteKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

deep_contracts::record!(AskSourcesV2AskException {
    pub kind: AskCreatedDataExceptionKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

deep_contracts::record!(AskSourcesV2AskChoice {
    pub kind: AskCreatedDataChoiceKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

deep_contracts::record!(AskSourcesV2AskDefinition {
    pub kind: AskCreatedDataDefinitionKind => req;
    pub may_answer: AskCreatedV6MayAnswer => req;
    pub question: String => req, RULE_6;
    pub options: Vec<AskCreatedOptionsItem> => req;
    pub recommended: Option<String> => req, RULE_14;
    pub deadline: i64 => req, RULE_4;
    pub fallback: String => req, RULE_6;
    pub default: String => req, RULE_6;
    pub provisional: bool => req;
    pub owner: String => req, RULE_6;
    pub key: String => req, RULE_100;
    pub pinned_to: AskAnsweredV2PinnedTo => req;
} [req deadline, req default, req fallback, req key, req kind, req may_answer, req options, req owner, req pinned_to, req provisional, req question, req recommended]);

#[derive(Debug, Clone, PartialEq)]
pub enum AskSourcesV2Ask {
    Authority(AskSourcesV2AskAuthority),
    Unblock(AskSourcesV2AskUnblock),
    Taste(AskSourcesV2AskTaste),
    Exception(AskSourcesV2AskException),
    Choice(AskSourcesV2AskChoice),
    Definition(AskSourcesV2AskDefinition),
}

impl Contract for AskSourcesV2Ask {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"authority\"" => Ok(Self::Authority(<AskSourcesV2AskAuthority as Contract>::read(node, at)?)),
            "\"unblock\"" => Ok(Self::Unblock(<AskSourcesV2AskUnblock as Contract>::read(node, at)?)),
            "\"taste\"" => Ok(Self::Taste(<AskSourcesV2AskTaste as Contract>::read(node, at)?)),
            "\"exception\"" => Ok(Self::Exception(<AskSourcesV2AskException as Contract>::read(node, at)?)),
            "\"choice\"" => Ok(Self::Choice(<AskSourcesV2AskChoice as Contract>::read(node, at)?)),
            "\"definition\"" => Ok(Self::Definition(<AskSourcesV2AskDefinition as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Authority(inner) => inner.write_json(out),
            Self::Unblock(inner) => inner.write_json(out),
            Self::Taste(inner) => inner.write_json(out),
            Self::Exception(inner) => inner.write_json(out),
            Self::Choice(inner) => inner.write_json(out),
            Self::Definition(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(AskSourcesV2ItemFixture {
    pub ask: AskSourcesV2Ask => req;
    pub at_deadline: AskSourcesItemFixtureAtDeadline => req;
} [req ask, req at_deadline]);

deep_contracts::record!(AskSourcesV2Item {
    pub source: String => req, RULE_132;
    pub kind: AskSourcesItemKind => req;
    pub fixture: AskSourcesV2ItemFixture => req;
} [req fixture, req kind, req source]);

pub type AskSourcesV2 = Vec<AskSourcesV2Item>;
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskSupersededKind;

impl Contract for AskSupersededKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.superseded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.superseded\"");
    }
}

deep_contracts::record!(AskSupersededData {
    pub by: String => req, RULE_116;
} [req by]);

deep_contracts::record!(AskSuperseded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskSupersededKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskSupersededData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AskUnanswerableKind;

impl Contract for AskUnanswerableKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ask.unanswerable\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ask.unanswerable\"");
    }
}

deep_contracts::enumeration!(AskUnanswerableDataBecause ["session_gone" => Ok(Self::SessionGone), "session_ended" => Ok(Self::SessionEnded)]);

deep_contracts::record!(AskUnanswerableData {
    pub because: AskUnanswerableDataBecause => req;
    pub session: String => req, RULE_129;
    pub ended_at: i64 => req, RULE_4;
} [req because, req ended_at, req session]);

deep_contracts::record!(AskUnanswerable {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskUnanswerableKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AskUnanswerableData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct AttemptStartedKind;

impl Contract for AttemptStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"attempt.started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"attempt.started\"");
    }
}

deep_contracts::record!(AttemptStartedData {
    pub issue: String => req, RULE_6;
    pub branch: String => req, RULE_6;
    pub commit: String => req, RULE_112;
    pub base: String => req, RULE_112;
} [req base, req branch, req commit, req issue]);

deep_contracts::record!(AttemptStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AttemptStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: AttemptStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct BriefDraftedKind;

impl Contract for BriefDraftedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"brief.drafted\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"brief.drafted\"");
    }
}

deep_contracts::enumeration!(BriefDraftedDataBriefMakes ["document" => Ok(Self::Document), "deck" => Ok(Self::Deck), "film" => Ok(Self::Film), "plan" => Ok(Self::Plan), "budget" => Ok(Self::Budget), "report" => Ok(Self::Report), "site" => Ok(Self::Site), "game" => Ok(Self::Game), "app" => Ok(Self::App)]);

deep_contracts::enumeration!(BriefDraftedDataBriefLinesItemField ["makes" => Ok(Self::Makes), "for" => Ok(Self::For), "holds" => Ok(Self::Holds), "leaves_out" => Ok(Self::LeavesOut), "proves" => Ok(Self::Proves), "goes" => Ok(Self::Goes), "fact" => Ok(Self::Fact)]);

deep_contracts::record!(BriefDraftedDataBriefLinesItemCitesItem {
    pub at: String => req, RULE_6;
    pub quote: String => req, RULE_6;
} [req at, req quote]);

deep_contracts::record!(BriefDraftedDataBriefLinesItem {
    pub id: String => req, RULE_6;
    pub field: BriefDraftedDataBriefLinesItemField => req;
    pub text: String => req, RULE_6;
    pub cites: Vec<BriefDraftedDataBriefLinesItemCitesItem> => req;
    pub default: bool => opt;
} [req cites, opt default, req field, req id, req text]);

deep_contracts::enumeration!(BriefDraftedDataBriefPromisesItemKind ["document" => Ok(Self::Document), "data" => Ok(Self::Data), "message" => Ok(Self::Message), "money" => Ok(Self::Money), "code" => Ok(Self::Code), "taste" => Ok(Self::Taste)]);

deep_contracts::record!(BriefDraftedDataBriefPromisesItem {
    pub line: String => req, RULE_6;
    pub kind: BriefDraftedDataBriefPromisesItemKind => req;
    pub recommended: String => opt, RULE_15;
} [req kind, req line, opt recommended]);

deep_contracts::record!(BriefDraftedDataBriefTasksItem {
    pub title: String => req, RULE_6;
    pub serves: Vec<String> => req, RULE_13;
    pub criteria: Vec<String> => req, RULE_13;
    pub blocked_by: Vec<String> => req, RULE_13;
} [req blocked_by, req criteria, req serves, req title]);

deep_contracts::record!(BriefDraftedDataBriefLeftOutItem {
    pub title: String => req, RULE_15;
    pub why: String => req, RULE_15;
} [req title, req why]);

deep_contracts::record!(BriefDraftedDataBriefHeldItem {
    pub does: String => req, RULE_6;
    pub usd: f64 => req, RULE_4;
    pub due: Option<String> => req, RULE_16;
    pub at: String => req, RULE_15;
} [req at, req does, req due, req usd]);

deep_contracts::record!(BriefDraftedDataBrief {
    pub makes: BriefDraftedDataBriefMakes => req;
    pub software: bool => req;
    pub lines: Vec<BriefDraftedDataBriefLinesItem> => req;
    pub promises: Vec<BriefDraftedDataBriefPromisesItem> => req;
    pub tasks: Vec<BriefDraftedDataBriefTasksItem> => req;
    pub left_out: Vec<BriefDraftedDataBriefLeftOutItem> => req;
    pub held: Vec<BriefDraftedDataBriefHeldItem> => req;
    pub fits: Option<String> => req, RULE_16;
    pub every: Option<String> => req, RULE_137;
} [req every, req fits, req held, req left_out, req lines, req makes, req promises, req software, req tasks]);

deep_contracts::record!(BriefDraftedData {
    pub key: String => req, RULE_100;
    pub ask: String => req, RULE_134;
    pub heading: String => req, RULE_15;
    pub brief: BriefDraftedDataBrief => req;
} [req ask, req brief, req heading, req key]);

deep_contracts::record!(BriefDrafted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: BriefDraftedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BriefDraftedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(BriefDraftedV2DataBriefWakePlanted {
    pub name: String => req, RULE_6;
    pub before: String => req, RULE_15;
    pub after: String => req, RULE_15;
} [req after, req before, req name]);

deep_contracts::record!(BriefDraftedV2DataBriefWake {
    pub test: String => req, RULE_15;
    pub planted: BriefDraftedV2DataBriefWakePlanted => req;
    pub twin: BriefDraftedV2DataBriefWakePlanted => req;
} [req planted, req test, req twin]);

deep_contracts::record!(BriefDraftedV2DataBrief {
    pub makes: BriefDraftedDataBriefMakes => req;
    pub software: bool => req;
    pub lines: Vec<BriefDraftedDataBriefLinesItem> => req;
    pub promises: Vec<BriefDraftedDataBriefPromisesItem> => req;
    pub tasks: Vec<BriefDraftedDataBriefTasksItem> => req;
    pub left_out: Vec<BriefDraftedDataBriefLeftOutItem> => req;
    pub held: Vec<BriefDraftedDataBriefHeldItem> => req;
    pub fits: Option<String> => req, RULE_16;
    pub every: Option<String> => req, RULE_140;
    pub watch: String => opt, RULE_6;
    pub wake: BriefDraftedV2DataBriefWake => opt;
} [req every, req fits, req held, req left_out, req lines, req makes, req promises, req software, req tasks, opt wake, opt watch]);

deep_contracts::record!(BriefDraftedV2Data {
    pub key: String => req, RULE_100;
    pub ask: String => req, RULE_134;
    pub heading: String => req, RULE_15;
    pub brief: BriefDraftedV2DataBrief => req;
} [req ask, req brief, req heading, req key]);

deep_contracts::record!(BriefDraftedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: BriefDraftedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BriefDraftedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(BriefDraftedV3DataBriefCost {
    pub dry_usd: f64 => req, RULE_141;
    pub run_usd: f64 => req, RULE_141;
    pub month_usd: f64 => req, RULE_141;
} [req dry_usd, req month_usd, req run_usd]);

deep_contracts::record!(BriefDraftedV3DataBrief {
    pub makes: BriefDraftedDataBriefMakes => req;
    pub software: bool => req;
    pub lines: Vec<BriefDraftedDataBriefLinesItem> => req;
    pub promises: Vec<BriefDraftedDataBriefPromisesItem> => req;
    pub tasks: Vec<BriefDraftedDataBriefTasksItem> => req;
    pub left_out: Vec<BriefDraftedDataBriefLeftOutItem> => req;
    pub held: Vec<BriefDraftedDataBriefHeldItem> => req;
    pub fits: Option<String> => req, RULE_16;
    pub every: Option<String> => req, RULE_140;
    pub watch: String => opt, RULE_6;
    pub wake: BriefDraftedV2DataBriefWake => opt;
    pub cost: BriefDraftedV3DataBriefCost => opt;
} [opt cost, req every, req fits, req held, req left_out, req lines, req makes, req promises, req software, req tasks, opt wake, opt watch]);

deep_contracts::record!(BriefDraftedV3Data {
    pub key: String => req, RULE_100;
    pub ask: String => req, RULE_134;
    pub heading: String => req, RULE_15;
    pub brief: BriefDraftedV3DataBrief => req;
} [req ask, req brief, req heading, req key]);

deep_contracts::record!(BriefDraftedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: BriefDraftedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BriefDraftedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct BriefMadeKind;

impl Contract for BriefMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"brief.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"brief.made\"");
    }
}

deep_contracts::enumeration!(BriefMadeDataStep ["asked" => Ok(Self::Asked), "refused" => Ok(Self::Refused), "made" => Ok(Self::Made), "entered" => Ok(Self::Entered), "applied" => Ok(Self::Applied), "held" => Ok(Self::Held), "repeated" => Ok(Self::Repeated)]);

deep_contracts::record!(BriefMadeData {
    pub step: BriefMadeDataStep => req;
    pub key: String => req, RULE_100;
    pub heading: String => opt, RULE_15;
    pub words: String => opt, RULE_15;
    pub links: Vec<String> => opt, RULE_142;
    pub files: Vec<String> => opt, RULE_142;
    pub reason: String => opt, RULE_15;
    pub project: String => opt, RULE_15;
    pub folder: String => opt, RULE_15;
    pub repo: String => opt, RULE_15;
    pub clone: String => opt, RULE_15;
    pub there: bool => opt;
    pub title: String => opt, RULE_15;
    pub number: i64 => opt, RULE_5;
    pub tasks: Vec<i64> => opt, RULE_143;
    pub index: i64 => opt, RULE_4;
    pub ask: String => opt, RULE_134;
    pub round: i64 => opt, RULE_5;
} [opt ask, opt clone, opt files, opt folder, opt heading, opt index, req key, opt links, opt number, opt project, opt reason, opt repo, opt round, req step, opt tasks, opt there, opt title, opt words]);

deep_contracts::record!(BriefMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: BriefMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BriefMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(BriefMadeV2DataAttachedItem {
    pub path: String => req, RULE_15;
    pub sha256: String => req, RULE_100;
    pub size: i64 => req, RULE_4;
    pub excerpt: String => req, RULE_100;
} [req excerpt, req path, req sha256, req size]);

deep_contracts::record!(BriefMadeV2Data {
    pub step: BriefMadeDataStep => req;
    pub key: String => req, RULE_100;
    pub heading: String => opt, RULE_15;
    pub words: String => opt, RULE_15;
    pub links: Vec<String> => opt, RULE_142;
    pub files: Vec<String> => opt, RULE_142;
    pub attached: Vec<BriefMadeV2DataAttachedItem> => opt;
    pub reason: String => opt, RULE_15;
    pub project: String => opt, RULE_15;
    pub folder: String => opt, RULE_15;
    pub repo: String => opt, RULE_15;
    pub clone: String => opt, RULE_15;
    pub there: bool => opt;
    pub title: String => opt, RULE_15;
    pub number: i64 => opt, RULE_5;
    pub tasks: Vec<i64> => opt, RULE_143;
    pub index: i64 => opt, RULE_4;
    pub ask: String => opt, RULE_134;
    pub round: i64 => opt, RULE_5;
} [opt ask, opt attached, opt clone, opt files, opt folder, opt heading, opt index, req key, opt links, opt number, opt project, opt reason, opt repo, opt round, req step, opt tasks, opt there, opt title, opt words]);

deep_contracts::record!(BriefMadeV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: BriefMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BriefMadeV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct BriefUncitedKind;

impl Contract for BriefUncitedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"brief.uncited\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"brief.uncited\"");
    }
}

deep_contracts::record!(BriefUncitedData {
    pub job: String => req, RULE_145;
    pub sentence: String => req, RULE_6;
} [req job, req sentence]);

deep_contracts::record!(BriefUncited {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: BriefUncitedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BriefUncitedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct BuildRolledBackKind;

impl Contract for BuildRolledBackKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"build.rolled_back\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"build.rolled_back\"");
    }
}

deep_contracts::record!(BuildRolledBackData {
    pub commit: String => req, RULE_112;
    pub restored: String => req, RULE_6;
    pub why: String => req, RULE_15;
} [req commit, req restored, req why]);

deep_contracts::record!(BuildRolledBack {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: BuildRolledBackKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: BuildRolledBackData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CallOverrunKind;

impl Contract for CallOverrunKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"call.overrun\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"call.overrun\"");
    }
}

deep_contracts::enumeration!(CallOverrunDataDeadline ["attached" => Ok(Self::Attached), "recorded" => Ok(Self::Recorded), "none" => Ok(Self::None)]);

deep_contracts::record!(CallOverrunData {
    pub call: String => req, RULE_6;
    pub kind: String => req, RULE_6;
    pub command: Option<String> => req, RULE_16;
    pub expected_ms: i64 => req, RULE_4;
    pub ran_ms: i64 => req, RULE_4;
    pub deadline: CallOverrunDataDeadline => req;
} [req call, req command, req deadline, req expected_ms, req kind, req ran_ms]);

deep_contracts::record!(CallOverrun {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CallOverrunKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CallOverrunData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CapabilityRefusedKind;

impl Contract for CapabilityRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"capability.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"capability.refused\"");
    }
}

deep_contracts::enumeration!(CapabilityRefusedDataBroke ["grant" => Ok(Self::Grant), "quota" => Ok(Self::Quota), "schema" => Ok(Self::Schema)]);

deep_contracts::record!(CapabilityRefusedData {
    pub call: String => req, RULE_147;
    pub broke: CapabilityRefusedDataBroke => req;
    pub clause: String => req, RULE_6;
    pub digest: String => req, RULE_100;
} [req broke, req call, req clause, req digest]);

deep_contracts::record!(CapabilityRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CapabilityRefusedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CapabilityRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CardTakenOverKind;

impl Contract for CardTakenOverKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"card.taken_over\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"card.taken_over\"");
    }
}

deep_contracts::record!(CardTakenOverData {
    pub device: String => req, RULE_149;
    pub revision: i64 => req, RULE_150;
} [req device, req revision]);

deep_contracts::record!(CardTakenOver {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: CardTakenOverKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CardTakenOverData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CardUsedKind;

impl Contract for CardUsedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"card.used\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"card.used\"");
    }
}

deep_contracts::enumeration!(CardUsedDataRow ["presented" => Ok(Self::Presented), "armed" => Ok(Self::Armed), "answered" => Ok(Self::Answered), "undone" => Ok(Self::Undone), "changed" => Ok(Self::Changed), "refused" => Ok(Self::Refused)]);

deep_contracts::record!(CardUsedData {
    pub row: CardUsedDataRow => req;
    pub seq: i64 => req, RULE_4;
    pub kind: String => req, RULE_15;
    pub at: i64 => req, RULE_4;
} [req at, req kind, req row, req seq]);

deep_contracts::record!(CardUsed {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: CardUsedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CardUsedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CardRuleSetKind;

impl Contract for CardRuleSetKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"card_rule.set\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"card_rule.set\"");
    }
}

deep_contracts::record!(CardRuleSetData {
    pub seller: String => req, RULE_6;
    pub max_usd: f64 => req, RULE_4;
    pub card: String => req, RULE_152;
    pub via: AnswerRefusedDataVia => req;
} [req card, req max_usd, req seller, req via]);

deep_contracts::record!(CardRuleSet {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: CardRuleSetKind => req;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CardRuleSetData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ChannelAnsweredKind;

impl Contract for ChannelAnsweredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"channel.answered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"channel.answered\"");
    }
}

deep_contracts::enumeration!(ChannelAnsweredDataProof ["device" => Ok(Self::Device), "account_link" => Ok(Self::AccountLink)]);

deep_contracts::record!(ChannelAnsweredData {
    pub channel: String => req, RULE_154;
    pub thread_key: String => req, RULE_6;
    pub answer: String => req, RULE_6;
    pub proof: ChannelAnsweredDataProof => req;
} [req answer, req channel, req proof, req thread_key]);

deep_contracts::record!(ChannelAnswered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ChannelAnsweredKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ChannelAnsweredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ChannelConflictKind;

impl Contract for ChannelConflictKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"channel.conflict\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"channel.conflict\"");
    }
}

deep_contracts::record!(ChannelConflictData {
    pub channel: String => req, RULE_154;
    pub conflict: String => req, RULE_6;
} [req channel, req conflict]);

deep_contracts::record!(ChannelConflict {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ChannelConflictKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ChannelConflictData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ChannelDeliveredKind;

impl Contract for ChannelDeliveredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"channel.delivered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"channel.delivered\"");
    }
}

deep_contracts::enumeration!(ChannelDeliveredDataItemAnswerable ["answer" => Ok(Self::Answer), "view" => Ok(Self::View), "cancel" => Ok(Self::Cancel), "closed" => Ok(Self::Closed)]);

deep_contracts::record!(ChannelDeliveredDataItemOptionsItem {
    pub id: String => req, RULE_6;
    pub label: String => req, RULE_6;
} [req id, req label]);

deep_contracts::record!(ChannelDeliveredDataItemPlanStepsItem {
    pub does: String => req, RULE_6;
    pub changes: Vec<String> => req, RULE_13;
    pub undo: String => req, RULE_6;
    pub public: bool => req;
    pub cost: f64 => req, RULE_4;
} [req changes, req cost, req does, req public, req undo]);

deep_contracts::record!(ChannelDeliveredDataItemPlan {
    pub hash: String => req, RULE_100;
    pub steps: Vec<ChannelDeliveredDataItemPlanStepsItem> => req;
} [req hash, req steps]);

deep_contracts::record!(ChannelDeliveredDataItemUnpaired {
    pub device: String => req, RULE_6;
    pub by: String => req, RULE_6;
} [req by, req device]);

deep_contracts::record!(ChannelDeliveredDataItem {
    pub thread_key: String => req, RULE_6;
    pub summary: String => req, RULE_157;
    pub link: String => req, RULE_159;
    pub answerable: ChannelDeliveredDataItemAnswerable => req;
    pub options: Vec<ChannelDeliveredDataItemOptionsItem> => req, RULE_160;
    pub plan: ChannelDeliveredDataItemPlan => opt;
    pub revision: i64 => req, RULE_5;
    pub hub: String => req, RULE_6;
    pub refused: Option<String> => req, RULE_14;
    pub unpaired: ChannelDeliveredDataItemUnpaired => opt;
} [req answerable, req hub, req link, req options, opt plan, req refused, req revision, req summary, req thread_key, opt unpaired]);

deep_contracts::enumeration!(ChannelDeliveredDataOutcome ["delivered" => Ok(Self::Delivered), "stalled" => Ok(Self::Stalled), "timed_out" => Ok(Self::TimedOut), "conflict" => Ok(Self::Conflict)]);

deep_contracts::record!(ChannelDeliveredData {
    pub channel: String => req, RULE_154;
    pub thread_key: String => req, RULE_6;
    pub item: ChannelDeliveredDataItem => req;
    pub outcome: ChannelDeliveredDataOutcome => req;
    pub ack: Option<String> => req, RULE_14;
} [req ack, req channel, req item, req outcome, req thread_key]);

deep_contracts::record!(ChannelDelivered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ChannelDeliveredKind => req;
    pub subject: String => req, RULE_156;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ChannelDeliveredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ChannelRefusedKind;

impl Contract for ChannelRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"channel.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"channel.refused\"");
    }
}

deep_contracts::enumeration!(ChannelRefusedDataField ["device" => Ok(Self::Device), "ask" => Ok(Self::Ask), "revision" => Ok(Self::Revision), "card_hash" => Ok(Self::CardHash), "plan_hash" => Ok(Self::PlanHash), "hub" => Ok(Self::Hub), "at" => Ok(Self::At), "signature" => Ok(Self::Signature), "answer" => Ok(Self::Answer), "account_link_id" => Ok(Self::AccountLinkId), "method" => Ok(Self::Method), "once" => Ok(Self::Once), "params" => Ok(Self::Params)]);

deep_contracts::record!(ChannelRefusedData {
    pub channel: String => req, RULE_154;
    pub thread_key: String => req, RULE_6;
    pub answer: String => req, RULE_157;
    pub field: ChannelRefusedDataField => opt;
    pub reason: String => req, RULE_6;
} [req answer, req channel, opt field, req reason, req thread_key]);

deep_contracts::record!(ChannelRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ChannelRefusedKind => req;
    pub subject: String => opt, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ChannelRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(CheckCode ["exit_masked" => Ok(Self::ExitMasked), "no_tests_ran" => Ok(Self::NoTestsRan), "crashed_before_first_assertion" => Ok(Self::CrashedBeforeFirstAssertion), "reported_after_deadline" => Ok(Self::ReportedAfterDeadline), "output_dropped" => Ok(Self::OutputDropped), "type_error_as_assertion" => Ok(Self::TypeErrorAsAssertion)]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CheckHeldKind;

impl Contract for CheckHeldKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"check.held\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"check.held\"");
    }
}

deep_contracts::record!(CheckHeldData {
    pub session: String => req, RULE_129;
    pub claim: String => req, RULE_162;
    pub check: String => req, RULE_6;
    pub snapshot: String => req, RULE_6;
    pub held_at: i64 => req, RULE_4;
    pub reason: String => req, RULE_6;
    pub started_at: Option<i64> => req, RULE_94;
    pub started_by: Option<String> => req, RULE_14;
    pub replaced_by: Option<String> => req, RULE_14;
} [req check, req claim, req held_at, req reason, req replaced_by, req session, req snapshot, req started_at, req started_by]);

deep_contracts::record!(CheckHeld {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CheckHeldKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CheckHeldData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CheckSuggestedKind;

impl Contract for CheckSuggestedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"check.suggested\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"check.suggested\"");
    }
}

deep_contracts::record!(CheckSuggestedData {
    pub task_ref: String => req, RULE_124;
    pub record: String => req, RULE_165;
    pub repo: String => opt, RULE_6;
    pub check: String => req, RULE_6;
    pub mechanism: String => req, RULE_6;
    pub condition: String => req, RULE_6;
    pub keywords: Vec<String> => req, RULE_166;
} [req check, req condition, req keywords, req mechanism, req record, opt repo, req task_ref]);

deep_contracts::record!(CheckSuggested {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CheckSuggestedKind => req;
    pub subject: String => req, RULE_163;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CheckSuggestedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(CheckKind ["validity" => Ok(Self::Validity), "command" => Ok(Self::Command), "journey" => Ok(Self::Journey), "review" => Ok(Self::Review), "numbers" => Ok(Self::Numbers), "docs" => Ok(Self::Docs), "draft" => Ok(Self::Draft), "narrowing" => Ok(Self::Narrowing), "document" => Ok(Self::Document), "physics_golden" => Ok(Self::PhysicsGolden), "media" => Ok(Self::Media)]);

deep_contracts::enumeration!(CheckOracle ["code" => Ok(Self::Code), "model" => Ok(Self::Model), "person" => Ok(Self::Person)]);

deep_contracts::record!(Check {
    pub kind: CheckKind => req;
    pub runner: String => req, RULE_3;
    pub inputs: Vec<String> => req, RULE_40;
    pub depth: String => req, RULE_3;
    pub oracle: CheckOracle => req;
    pub contract: Option<String> => req, RULE_87;
} [req contract, req depth, req inputs, req kind, req oracle, req runner]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CiArchivedKind;

impl Contract for CiArchivedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ci.archived\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ci.archived\"");
    }
}

deep_contracts::record!(CiArchivedDataLogsItem {
    pub job: String => req, RULE_170;
    pub evidence: String => req, RULE_100;
} [req evidence, req job]);

deep_contracts::record!(CiArchivedData {
    pub repo: String => req, RULE_168;
    pub run: String => req, RULE_170;
    pub result: String => req, RULE_6;
    pub logs: Vec<CiArchivedDataLogsItem> => req, RULE_171;
} [req logs, req repo, req result, req run]);

deep_contracts::record!(CiArchived {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CiArchivedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CiArchivedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ClaimMadeKind;

impl Contract for ClaimMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"claim.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"claim.made\"");
    }
}

deep_contracts::enumeration!(ClaimMadeDataScope ["session" => Ok(Self::Session), "child" => Ok(Self::Child), "task" => Ok(Self::Task)]);

deep_contracts::record!(ClaimMadeData {
    pub task_ref: String => req, RULE_124;
    pub attempt: i64 => req, RULE_172;
    pub commit: String => req, RULE_112;
    pub scope: ClaimMadeDataScope => req;
} [req attempt, req commit, req scope, req task_ref]);

deep_contracts::record!(ClaimMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ClaimMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ClaimMadeV2DataPredictionsItemExpects ["passed" => Ok(Self::Passed), "failed" => Ok(Self::Failed)]);

deep_contracts::record!(ClaimMadeV2DataPredictionsItem {
    pub check: String => req, RULE_6;
    pub expects: ClaimMadeV2DataPredictionsItemExpects => req;
    pub at: i64 => req, RULE_4;
} [req at, req check, req expects]);

deep_contracts::record!(ClaimMadeV2Data {
    pub task_ref: String => req, RULE_124;
    pub attempt: i64 => req, RULE_172;
    pub commit: String => req, RULE_112;
    pub scope: ClaimMadeDataScope => req;
    pub predictions: Vec<ClaimMadeV2DataPredictionsItem> => req;
} [req attempt, req commit, req predictions, req scope, req task_ref]);

deep_contracts::record!(ClaimMadeV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: ClaimMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimMadeV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ClaimMadeV3Data {
    pub task_ref: String => req, RULE_124;
    pub attempt: i64 => req, RULE_172;
    pub commit: String => req, RULE_112;
    pub scope: ClaimMadeDataScope => req;
    pub predictions: Vec<ClaimMadeV2DataPredictionsItem> => req;
    pub hash: String => req, RULE_100;
} [req attempt, req commit, req hash, req predictions, req scope, req task_ref]);

deep_contracts::record!(ClaimMadeV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: ClaimMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimMadeV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ClaimProgressKind;

impl Contract for ClaimProgressKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"claim.progress\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"claim.progress\"");
    }
}

deep_contracts::record!(ClaimProgressDataLast {
    pub items: String => req, RULE_15;
    pub passing: Vec<String> => req, RULE_13;
} [req items, req passing]);

deep_contracts::record!(ClaimProgressData {
    pub task: String => req, RULE_124;
    pub rounds: i64 => req, RULE_4;
    pub last: Option<ClaimProgressDataLast> => req;
    pub seen: Vec<String> => req, RULE_13;
    pub stalled: Option<String> => req, RULE_14;
} [req last, req rounds, req seen, req stalled, req task]);

deep_contracts::record!(ClaimProgress {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ClaimProgressKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimProgressData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ClaimSentBackKind;

impl Contract for ClaimSentBackKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"claim.sent_back\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"claim.sent_back\"");
    }
}

deep_contracts::record!(ClaimSentBackData {
    pub claim: String => req, RULE_162;
    pub verdict: String => req, RULE_128;
    pub round: i64 => req, RULE_172;
    pub to: String => req, RULE_119;
} [req claim, req round, req to, req verdict]);

deep_contracts::record!(ClaimSentBack {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ClaimSentBackKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimSentBackData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ClaimSizedKind;

impl Contract for ClaimSizedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"claim.sized\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"claim.sized\"");
    }
}

deep_contracts::record!(ClaimSizedDataLines {
    pub added: i64 => req, RULE_4;
    pub removed: i64 => req, RULE_4;
} [req added, req removed]);

deep_contracts::record!(ClaimSizedDataUsual {
    pub lines: i64 => req, RULE_4;
    pub files: i64 => req, RULE_4;
    pub n: i64 => req, RULE_4;
} [req files, req lines, req n]);

deep_contracts::record!(ClaimSizedDataBiggestItem {
    pub path: String => req, RULE_6;
    pub lines: i64 => req, RULE_4;
} [req lines, req path]);

deep_contracts::record!(ClaimSizedDataDependenciesItem {
    pub name: String => req, RULE_6;
    pub from: String => req, RULE_6;
} [req from, req name]);

deep_contracts::enumeration!(ClaimSizedDataItemsItemChange ["added" => Ok(Self::Added), "changed" => Ok(Self::Changed), "removed" => Ok(Self::Removed)]);

deep_contracts::record!(ClaimSizedDataItemsItem {
    pub doc: String => req, RULE_175;
    pub id: String => req, RULE_6;
    pub change: ClaimSizedDataItemsItemChange => req;
} [req change, req doc, req id]);

deep_contracts::record!(ClaimSizedData {
    pub claim: String => req, RULE_162;
    pub task_ref: String => req, RULE_124;
    pub kind: Option<String> => req, RULE_14;
    pub lines: ClaimSizedDataLines => req;
    pub files: i64 => req, RULE_4;
    pub usual: Option<ClaimSizedDataUsual> => req;
    pub over: bool => req;
    pub biggest: Vec<ClaimSizedDataBiggestItem> => req;
    pub dependencies: Vec<ClaimSizedDataDependenciesItem> => req;
    pub folders: Vec<ClaimSizedDataDependenciesItem> => req;
    pub resources: Vec<ClaimSizedDataDependenciesItem> => req;
    pub duplicated: i64 => req, RULE_4;
    pub unreached: Option<Vec<String>> => req, RULE_173;
    pub items: Vec<ClaimSizedDataItemsItem> => req;
    pub sent_back: Vec<String> => req, RULE_13;
    pub asked: Vec<String> => req, RULE_13;
} [req asked, req biggest, req claim, req dependencies, req duplicated, req files, req folders, req items, req kind, req lines, req over, req resources, req sent_back, req task_ref, req unreached, req usual]);

deep_contracts::record!(ClaimSized {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ClaimSizedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimSizedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ClaimStalledData {
    pub claim: String => req, RULE_162;
    pub rule: String => req, RULE_6;
} [req claim, req rule]);

deep_contracts::record!(ClaimStalled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: AskCreatedV5DataExceptionActionClaimStalledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ClaimStalledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CommandStagedKind;

impl Contract for CommandStagedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"command.staged\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"command.staged\"");
    }
}

deep_contracts::record!(CommandStagedData {
    pub call: String => req, RULE_6;
    pub command: String => req, RULE_6;
    pub folders: Vec<String> => req, RULE_99;
    pub until: i64 => req, RULE_4;
} [req call, req command, req folders, req until]);

deep_contracts::record!(CommandStaged {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CommandStagedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CommandStagedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(CommandStagedV2DataFilesItem {
    pub path: String => req, RULE_6;
    pub digest: String => req, RULE_100;
} [req digest, req path]);

deep_contracts::record!(CommandStagedV2Data {
    pub call: String => req, RULE_6;
    pub command: String => req, RULE_6;
    pub folders: Vec<String> => req, RULE_99;
    pub files: Vec<CommandStagedV2DataFilesItem> => opt;
    pub until: i64 => req, RULE_4;
} [req call, req command, opt files, req folders, req until]);

deep_contracts::record!(CommandStagedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: CommandStagedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CommandStagedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CommitMadeKind;

impl Contract for CommitMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"commit.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"commit.made\"");
    }
}

deep_contracts::record!(CommitMadeData {
    pub sha: String => req, RULE_112;
    pub worktree: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
} [req branch, req sha, req worktree]);

deep_contracts::record!(CommitMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CommitMadeKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CommitMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CommitsUnpushedKind;

impl Contract for CommitsUnpushedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"commits.unpushed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"commits.unpushed\"");
    }
}

deep_contracts::record!(CommitsUnpushedData {
    pub commits: i64 => req, RULE_176;
    pub branch: Option<String> => req, RULE_16;
    pub head: Option<String> => req, RULE_179;
} [req branch, req commits, req head]);

deep_contracts::record!(CommitsUnpushed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CommitsUnpushedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CommitsUnpushedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CompositionReopenedKind;

impl Contract for CompositionReopenedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"composition.reopened\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"composition.reopened\"");
    }
}

deep_contracts::record!(CompositionReopenedData {
    pub piece: String => req, RULE_181;
    pub provider: String => req, RULE_181;
    pub version: String => req, RULE_183;
} [req piece, req provider, req version]);

deep_contracts::record!(CompositionReopened {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CompositionReopenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub evidence: Vec<String> => opt, RULE_9;
    pub data: CompositionReopenedData => req;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CompositionTestedKind;

impl Contract for CompositionTestedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"composition.tested\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"composition.tested\"");
    }
}

deep_contracts::record!(CompositionTestedData {
    pub user: String => req, RULE_181;
    pub interface: String => req, RULE_185;
    pub provider: String => req, RULE_181;
    pub version: String => req, RULE_183;
    pub passed: bool => req;
} [req interface, req passed, req provider, req user, req version]);

deep_contracts::record!(CompositionTested {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CompositionTestedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub evidence: Vec<String> => opt, RULE_9;
    pub data: CompositionTestedData => req;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CompositionUsedKind;

impl Contract for CompositionUsedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"composition.used\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"composition.used\"");
    }
}

deep_contracts::record!(CompositionUsedData {
    pub user: String => req, RULE_181;
    pub interface: String => req, RULE_185;
    pub provider: String => req, RULE_181;
} [req interface, req provider, req user]);

deep_contracts::record!(CompositionUsed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CompositionUsedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub evidence: Vec<String> => opt, RULE_9;
    pub data: CompositionUsedData => req;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct CredentialLoadedKind;

impl Contract for CredentialLoadedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"credential.loaded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"credential.loaded\"");
    }
}

deep_contracts::enumeration!(CredentialLoadedDataBy ["value" => Ok(Self::Value), "stand-in" => Ok(Self::StandIn)]);

deep_contracts::record!(CredentialLoadedData {
    pub run: String => req, RULE_145;
    pub env: String => req, RULE_187;
    pub by: CredentialLoadedDataBy => req;
    pub hosts: Vec<String> => opt, RULE_99;
} [req by, req env, opt hosts, req run]);

deep_contracts::record!(CredentialLoaded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: CredentialLoadedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: CredentialLoadedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DeadEndRecordedKind;

impl Contract for DeadEndRecordedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"dead_end.recorded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"dead_end.recorded\"");
    }
}

deep_contracts::enumeration!(DeadEndRecordedDataStep ["recorded" => Ok(Self::Recorded), "marked wrong" => Ok(Self::MarkedWrong)]);

deep_contracts::enumeration!(DeadEndRecordedDataLinesItemOutcome ["PASS" => Ok(Self::Pass), "FAIL" => Ok(Self::Fail), "INVALID" => Ok(Self::Invalid), "BLOCKED" => Ok(Self::Blocked), "INCONCLUSIVE" => Ok(Self::Inconclusive), "pending" => Ok(Self::Pending)]);

deep_contracts::record!(DeadEndRecordedDataLinesItem {
    pub req: String => req, RULE_6;
    pub outcome: DeadEndRecordedDataLinesItemOutcome => req;
    pub line: String => req, RULE_6;
    pub evidence: Vec<String> => req, RULE_190;
    pub runs: Vec<String> => req, RULE_191;
} [req evidence, req line, req outcome, req req, req runs]);

deep_contracts::record!(DeadEndRecordedData {
    pub ask: String => req, RULE_116;
    pub step: DeadEndRecordedDataStep => req;
    pub entry: String => req, RULE_0;
    pub issue: i64 => req, RULE_5;
    pub attempt: i64 => req, RULE_5;
    pub run: String => req, RULE_145;
    pub agent: String => req, RULE_6;
    pub approach: Option<String> => req, RULE_14;
    pub lines: Vec<DeadEndRecordedDataLinesItem> => req, RULE_171;
    pub check: bool => req;
    pub by: Option<String> => req, RULE_14;
} [req agent, req approach, req ask, req attempt, req by, req check, req entry, req issue, req lines, req run, req step]);

deep_contracts::record!(DeadEndRecorded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DeadEndRecordedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DeadEndRecordedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DeadlineMovedKind;

impl Contract for DeadlineMovedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"deadline.moved\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"deadline.moved\"");
    }
}

deep_contracts::enumeration!(DeadlineMovedDataBecause ["away" => Ok(Self::Away), "notice" => Ok(Self::Notice)]);

deep_contracts::record!(DeadlineMovedData {
    pub span: i64 => req, RULE_5;
    pub deadline: i64 => req, RULE_4;
    pub because: DeadlineMovedDataBecause => req;
} [req because, req deadline, req span]);

deep_contracts::record!(DeadlineMoved {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DeadlineMovedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DeadlineMovedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DecisionAppliedKind;

impl Contract for DecisionAppliedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"decision.applied\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"decision.applied\"");
    }
}

deep_contracts::record!(DecisionAppliedData {
    pub decision: String => req, RULE_193;
    pub ask: String => req, RULE_116;
} [req ask, req decision]);

deep_contracts::record!(DecisionApplied {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DecisionAppliedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DecisionAppliedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DecisionCreatedKind;

impl Contract for DecisionCreatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"decision.created\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"decision.created\"");
    }
}

deep_contracts::record!(DecisionCreatedData {
    pub key: String => req, RULE_100;
    pub scope: String => req, RULE_195;
    pub answer: String => req, RULE_6;
    pub ask: String => req, RULE_116;
} [req answer, req ask, req key, req scope]);

deep_contracts::record!(DecisionCreated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DecisionCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DecisionCreatedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DecisionJudgedKind;

impl Contract for DecisionJudgedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"decision.judged\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"decision.judged\"");
    }
}

deep_contracts::enumeration!(DecisionJudgedDataState ["active" => Ok(Self::Active), "frozen" => Ok(Self::Frozen), "revoked" => Ok(Self::Revoked)]);

deep_contracts::enumeration!(DecisionJudgedDataVerdict ["widen" => Ok(Self::Widen), "undecided" => Ok(Self::Undecided), "FAIL" => Ok(Self::Fail)]);

deep_contracts::record!(DecisionJudgedDataRule {
    pub cases: i64 => req, RULE_4;
    pub broke: i64 => req, RULE_4;
    pub lower: f64 => req, RULE_92;
    pub upper: f64 => req, RULE_92;
} [req broke, req cases, req lower, req upper]);

deep_contracts::record!(DecisionJudgedDataYours {
    pub cases: i64 => req, RULE_4;
    pub broke: i64 => req, RULE_4;
    pub upper: f64 => req, RULE_92;
} [req broke, req cases, req upper]);

deep_contracts::record!(DecisionJudgedData {
    pub decision: String => req, RULE_193;
    pub state: DecisionJudgedDataState => req;
    pub verdict: DecisionJudgedDataVerdict => req;
    pub rule: DecisionJudgedDataRule => req;
    pub yours: DecisionJudgedDataYours => req;
    pub margin: f64 => req, RULE_114;
    pub limit: f64 => req, RULE_114;
    pub more: Option<i64> => req, RULE_37;
} [req decision, req limit, req margin, req more, req rule, req state, req verdict, req yours]);

deep_contracts::record!(DecisionJudged {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DecisionJudgedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DecisionJudgedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DecisionOverruledKind;

impl Contract for DecisionOverruledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"decision.overruled\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"decision.overruled\"");
    }
}

deep_contracts::record!(DecisionOverruledData {
    pub decision: String => req, RULE_193;
} [req decision]);

deep_contracts::record!(DecisionOverruled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DecisionOverruledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DecisionOverruledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DecisionOverruledV2Data {
    pub decision: String => req, RULE_193;
    pub at: String => req, RULE_197;
} [req at, req decision]);

deep_contracts::record!(DecisionOverruledV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: DecisionOverruledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DecisionOverruledV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DecisionRevokedKind;

impl Contract for DecisionRevokedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"decision.revoked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"decision.revoked\"");
    }
}

deep_contracts::record!(DecisionRevoked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DecisionRevokedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DecisionOverruledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefaultUndoneKind;

impl Contract for DefaultUndoneKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"default.undone\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"default.undone\"");
    }
}

deep_contracts::record!(DefaultUndoneData {
    pub deadline: i64 => req, RULE_4;
} [req deadline]);

deep_contracts::record!(DefaultUndone {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DefaultUndoneKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefaultUndoneData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionCheckedKind;

impl Contract for DefinitionCheckedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"definition.checked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"definition.checked\"");
    }
}

deep_contracts::record!(DefinitionCheckedData {
    pub task_ref: String => req, RULE_124;
    pub solved: bool => req;
    pub solve: String => req, RULE_6;
    pub flags: Vec<String> => req, RULE_13;
} [req flags, req solve, req solved, req task_ref]);

deep_contracts::record!(DefinitionChecked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionCheckedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionCheckedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionDraftedKind;

impl Contract for DefinitionDraftedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"definition.drafted\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"definition.drafted\"");
    }
}

deep_contracts::record!(DefinitionDraftedDataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub checks: Vec<String> => req, RULE_13;
    pub oracle: CheckOracle => req;
    pub depth: String => req, RULE_6;
} [req checks, req depth, req id, req oracle, req text]);

deep_contracts::record!(DefinitionDraftedDataBudget {
    pub runs: i64 => req, RULE_172;
    pub cap_usd: f64 => req, RULE_4;
} [req cap_usd, req runs]);

deep_contracts::record!(DefinitionDraftedData {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionDraftedDataRequirementsItem> => req;
    pub hash: String => req, RULE_100;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req hash, req requirements, req task_ref]);

deep_contracts::record!(DefinitionDrafted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionDraftedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_199;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionDraftedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionLockedKind;

impl Contract for DefinitionLockedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"definition.locked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"definition.locked\"");
    }
}

deep_contracts::record!(DefinitionLocked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionDraftedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionLockedV10V;

impl Contract for DefinitionLockedV10V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "10").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("10");
    }
}

deep_contracts::enumeration!(DefinitionLockedV10DataRequirementsItemOnBase ["fails" => Ok(Self::Fails), "fails_sometimes" => Ok(Self::FailsSometimes), "passes" => Ok(Self::Passes)]);

deep_contracts::enumeration!(DefinitionLockedV10DataRequirementsItemAuthorRole ["you" => Ok(Self::You), "owner" => Ok(Self::Owner), "collaborator" => Ok(Self::Collaborator), "outside" => Ok(Self::Outside)]);

deep_contracts::record!(DefinitionLockedV10DataRequirementsItemAuthor {
    pub handle: String => req, RULE_6;
    pub role: DefinitionLockedV10DataRequirementsItemAuthorRole => req;
    pub automated: bool => opt;
} [opt automated, req handle, req role]);

deep_contracts::record!(DefinitionLockedV10DataRequirementsItemSurface {
    pub kind: String => req, RULE_6;
    pub routes: Vec<String> => opt, RULE_13;
    pub format: String => opt, RULE_6;
    pub name: String => opt, RULE_6;
    pub path: String => opt, RULE_6;
    pub exports: Vec<String> => opt, RULE_13;
} [opt exports, opt format, req kind, opt name, opt path, opt routes]);

deep_contracts::record!(DefinitionLockedV10DataRequirementsItemReferencesItem {
    pub path: String => req, RULE_6;
    pub sha256: String => req, RULE_100;
} [req path, req sha256]);

deep_contracts::enumeration!(DefinitionLockedV10DataRequirementsItemPaid ["live call" => Ok(Self::LiveCall), "hosted browser run" => Ok(Self::HostedBrowserRun), "model job" => Ok(Self::ModelJob)]);

deep_contracts::record!(DefinitionLockedV10DataRequirementsItemHeldOutItem {
    pub files: std::collections::BTreeMap<String, String> => req, RULE_204;
} [req files]);

deep_contracts::enumeration!(DefinitionLockedV10DataRequirementsItemSettledBy ["budget-window" => Ok(Self::BudgetWindow)]);

deep_contracts::record!(DefinitionLockedV10DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
    pub targets: Vec<String> => opt, RULE_54;
    pub paid: DefinitionLockedV10DataRequirementsItemPaid => opt;
    pub runs: i64 => opt, RULE_202;
    pub held_out: Vec<DefinitionLockedV10DataRequirementsItemHeldOutItem> => opt;
    pub timing: bool => opt;
    pub settled_by: DefinitionLockedV10DataRequirementsItemSettledBy => opt;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, opt held_out, req id, req near_misses, req on_base, req oracle, opt paid, opt references, req refuted_by, opt runs, opt settled_by, req source_line, req surface, opt targets, req text, opt timing]);

deep_contracts::record!(DefinitionLockedV10Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV10DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV10 {
    pub v: DefinitionLockedV10V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV10Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionLockedV11V;

impl Contract for DefinitionLockedV11V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "11").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("11");
    }
}

deep_contracts::enumeration!(DefinitionLockedV11DataRequirementsItemScoreBetter ["lower" => Ok(Self::Lower), "higher" => Ok(Self::Higher)]);

deep_contracts::record!(DefinitionLockedV11DataRequirementsItemScore {
    pub unit: String => req, RULE_6;
    pub better: DefinitionLockedV11DataRequirementsItemScoreBetter => req;
    pub honest_bound: Option<f64> => req, RULE_206;
} [req better, req honest_bound, req unit]);

deep_contracts::record!(DefinitionLockedV11DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
    pub targets: Vec<String> => opt, RULE_54;
    pub paid: DefinitionLockedV10DataRequirementsItemPaid => opt;
    pub runs: i64 => opt, RULE_202;
    pub held_out: Vec<DefinitionLockedV10DataRequirementsItemHeldOutItem> => opt;
    pub timing: bool => opt;
    pub settled_by: DefinitionLockedV10DataRequirementsItemSettledBy => opt;
    pub score: DefinitionLockedV11DataRequirementsItemScore => opt;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, opt held_out, req id, req near_misses, req on_base, req oracle, opt paid, opt references, req refuted_by, opt runs, opt score, opt settled_by, req source_line, req surface, opt targets, req text, opt timing]);

deep_contracts::record!(DefinitionLockedV11Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV11DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV11 {
    pub v: DefinitionLockedV11V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV11Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV2DataRequirementsItemAuthor {
    pub handle: String => req, RULE_6;
    pub role: DefinitionLockedV10DataRequirementsItemAuthorRole => req;
} [req handle, req role]);

deep_contracts::record!(DefinitionLockedV2DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV2DataRequirementsItemAuthor => req;
} [req asserts, req author, req check, req check_sha256, req depth, req id, req near_misses, req on_base, req oracle, req refuted_by, req source_line, req text]);

deep_contracts::record!(DefinitionLockedV2Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV2DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV3DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV2DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
} [req asserts, req author, req check, req check_sha256, opt deadline_ms, req depth, opt expected_ms, req id, req near_misses, req on_base, req oracle, req refuted_by, req source_line, req text]);

deep_contracts::record!(DefinitionLockedV3Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV3DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV4DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV2DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
} [req asserts, req author, req check, req check_sha256, opt deadline_ms, req depth, opt expected_ms, req id, req near_misses, req on_base, req oracle, req refuted_by, req source_line, req surface, req text]);

deep_contracts::record!(DefinitionLockedV4Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV4DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV5DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, req id, req near_misses, req on_base, req oracle, opt references, req refuted_by, req source_line, req surface, req text]);

deep_contracts::record!(DefinitionLockedV5Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV5DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV6DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
    pub targets: Vec<String> => opt, RULE_54;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, req id, req near_misses, req on_base, req oracle, opt references, req refuted_by, req source_line, req surface, opt targets, req text]);

deep_contracts::record!(DefinitionLockedV6Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV6DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV6 {
    pub v: AskAnsweredV6V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV6Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV7DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
    pub targets: Vec<String> => opt, RULE_54;
    pub paid: DefinitionLockedV10DataRequirementsItemPaid => opt;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, req id, req near_misses, req on_base, req oracle, opt paid, opt references, req refuted_by, req source_line, req surface, opt targets, req text]);

deep_contracts::record!(DefinitionLockedV7Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV7DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV7 {
    pub v: AskAnsweredV7V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV7Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionLockedV8DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
    pub targets: Vec<String> => opt, RULE_54;
    pub paid: DefinitionLockedV10DataRequirementsItemPaid => opt;
    pub runs: i64 => opt, RULE_202;
    pub held_out: Vec<DefinitionLockedV10DataRequirementsItemHeldOutItem> => opt;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, opt held_out, req id, req near_misses, req on_base, req oracle, opt paid, opt references, req refuted_by, opt runs, req source_line, req surface, opt targets, req text]);

deep_contracts::record!(DefinitionLockedV8Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV8DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV8 {
    pub v: AskAnsweredV8V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV8Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionLockedV9V;

impl Contract for DefinitionLockedV9V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "9").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("9");
    }
}

deep_contracts::record!(DefinitionLockedV9DataRequirementsItem {
    pub id: String => req, RULE_201;
    pub text: String => req, RULE_6;
    pub source_line: String => req, RULE_6;
    pub refuted_by: String => req, RULE_6;
    pub check: Option<String> => req, RULE_14;
    pub check_sha256: Option<String> => req, RULE_110;
    pub on_base: DefinitionLockedV10DataRequirementsItemOnBase => req;
    pub asserts: Vec<String> => req, RULE_13;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub near_misses: Vec<String> => req, RULE_13;
    pub author: DefinitionLockedV10DataRequirementsItemAuthor => req;
    pub expected_ms: i64 => opt, RULE_5;
    pub deadline_ms: i64 => opt, RULE_5;
    pub surface: Option<DefinitionLockedV10DataRequirementsItemSurface> => req;
    pub references: Vec<DefinitionLockedV10DataRequirementsItemReferencesItem> => opt;
    pub command: String => opt, RULE_6;
    pub criterion: String => opt, RULE_6;
    pub targets: Vec<String> => opt, RULE_54;
    pub paid: DefinitionLockedV10DataRequirementsItemPaid => opt;
    pub runs: i64 => opt, RULE_202;
    pub held_out: Vec<DefinitionLockedV10DataRequirementsItemHeldOutItem> => opt;
    pub timing: bool => opt;
} [req asserts, req author, req check, req check_sha256, opt command, opt criterion, opt deadline_ms, req depth, opt expected_ms, opt held_out, req id, req near_misses, req on_base, req oracle, opt paid, opt references, req refuted_by, opt runs, req source_line, req surface, opt targets, req text, opt timing]);

deep_contracts::record!(DefinitionLockedV9Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV9DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
} [req base_commit, req budget, req definition, req deliverables, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionLockedV9 {
    pub v: DefinitionLockedV9V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionLockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionLockedV9Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionRevisedKind;

impl Contract for DefinitionRevisedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"definition.revised\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"definition.revised\"");
    }
}

deep_contracts::record!(DefinitionRevisedData {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionDraftedDataRequirementsItem> => req;
    pub hash: String => req, RULE_100;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
    pub dispute_ask: String => req, RULE_116;
} [req base_commit, req budget, req definition, req dispute_ask, req hash, req requirements, req task_ref]);

deep_contracts::record!(DefinitionRevised {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionRevisedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionRevisedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(DefinitionRevisedV2Data {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionLockedV10DataRequirementsItem> => req;
    pub deliverables: Vec<String> => req, RULE_13;
    pub hash: String => req, RULE_100;
    pub issue_rev: String => req, RULE_6;
    pub base_commit: String => req, RULE_112;
    pub budget: Option<DefinitionDraftedDataBudget> => req;
    pub dispute_ask: String => opt, RULE_116;
    pub added: String => opt, RULE_6;
} [opt added, req base_commit, req budget, req definition, req deliverables, opt dispute_ask, req hash, req issue_rev, req requirements, req task_ref]);

deep_contracts::record!(DefinitionRevisedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionRevisedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionRevisedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DefinitionStoodInKind;

impl Contract for DefinitionStoodInKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"definition.stood_in\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"definition.stood_in\"");
    }
}

deep_contracts::record!(DefinitionStoodInDataRequirementsItemStandIn {
    pub surface: DefinitionLockedV10DataRequirementsItemSurface => req;
    pub hash: String => req, RULE_100;
} [req hash, req surface]);

deep_contracts::record!(DefinitionStoodInDataRequirementsItem {
    pub id: String => req, RULE_201;
    pub stand_in: DefinitionStoodInDataRequirementsItemStandIn => req;
} [req id, req stand_in]);

deep_contracts::record!(DefinitionStoodInData {
    pub definition: String => req, RULE_100;
    pub task_ref: String => req, RULE_124;
    pub requirements: Vec<DefinitionStoodInDataRequirementsItem> => req, RULE_80;
} [req definition, req requirements, req task_ref]);

deep_contracts::record!(DefinitionStoodIn {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DefinitionStoodInKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DefinitionStoodInData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DeliveryOutcomeKind;

impl Contract for DeliveryOutcomeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"delivery.outcome\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"delivery.outcome\"");
    }
}

deep_contracts::enumeration!(DeliveryOutcomeDataVia ["steer" => Ok(Self::Steer), "interrupt" => Ok(Self::Interrupt), "stop_hold" => Ok(Self::StopHold), "next_prompt" => Ok(Self::NextPrompt)]);

deep_contracts::enumeration!(DeliveryOutcomeDataOutcome ["delivered" => Ok(Self::Delivered), "stalled" => Ok(Self::Stalled), "timed_out" => Ok(Self::TimedOut), "replaced" => Ok(Self::Replaced)]);

deep_contracts::record!(DeliveryOutcomeData {
    pub delivery: String => req, RULE_6;
    pub via: DeliveryOutcomeDataVia => req;
    pub outcome: DeliveryOutcomeDataOutcome => req;
} [req delivery, req outcome, req via]);

deep_contracts::record!(DeliveryOutcome {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DeliveryOutcomeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DeliveryOutcomeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(DeliveryOutcomeV2DataVia ["steer" => Ok(Self::Steer), "interrupt" => Ok(Self::Interrupt), "stop_hold" => Ok(Self::StopHold), "next_prompt" => Ok(Self::NextPrompt), "on_task" => Ok(Self::OnTask)]);

deep_contracts::enumeration!(DeliveryOutcomeV2DataOutcome ["delivered" => Ok(Self::Delivered), "stalled" => Ok(Self::Stalled), "timed_out" => Ok(Self::TimedOut), "replaced" => Ok(Self::Replaced), "waiting" => Ok(Self::Waiting)]);

deep_contracts::record!(DeliveryOutcomeV2Data {
    pub delivery: String => req, RULE_6;
    pub via: DeliveryOutcomeV2DataVia => req;
    pub outcome: DeliveryOutcomeV2DataOutcome => req;
} [req delivery, req outcome, req via]);

deep_contracts::record!(DeliveryOutcomeV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: DeliveryOutcomeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DeliveryOutcomeV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::canvas! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DocPatchedV;

impl Contract for DocPatchedV {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "1").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("1");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct DocPatchedKind;

impl Contract for DocPatchedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"doc.patched\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"doc.patched\"");
    }
}

deep_contracts::enumeration!(DocPatchedDataWriter ["you" => Ok(Self::You), "shell" => Ok(Self::Shell), "record" => Ok(Self::Record), "agent" => Ok(Self::Agent), "plugin" => Ok(Self::Plugin)]);

deep_contracts::record!(DocPatchedDataAchieved {
    pub created: std::collections::BTreeMap<String, i64> => req, RULE_208;
    pub updated: i64 => req, RULE_4;
    pub deleted: std::collections::BTreeMap<String, i64> => req, RULE_208;
    pub unchanged: bool => req;
} [req created, req deleted, req unchanged, req updated]);

deep_contracts::record!(DocPatchedData {
    pub doc: String => req, RULE_175;
    pub rev: i64 => req, RULE_4;
    pub patch: String => req, RULE_0;
    pub writer: DocPatchedDataWriter => req;
    pub achieved: DocPatchedDataAchieved => req;
} [req achieved, req doc, req patch, req rev, req writer]);

deep_contracts::record!(DocPatched {
    pub v: DocPatchedV => req;
    pub id: String => req, RULE_0;
    pub kind: DocPatchedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DocPatchedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::canvas! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DocPatchedV2V;

impl Contract for DocPatchedV2V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "2").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("2");
    }
}

deep_contracts::record!(DocPatchedV2Data {
    pub doc: String => req, RULE_175;
    pub rev: i64 => req, RULE_4;
    pub patch: Option<String> => req, RULE_210;
    pub writer: DocPatchedDataWriter => req;
    pub achieved: DocPatchedDataAchieved => req;
    pub hash: String => req, RULE_100;
    pub layer: String => req, RULE_212;
    pub thread: Option<String> => req, RULE_16;
} [req achieved, req doc, req hash, req layer, req patch, req rev, req thread, req writer]);

deep_contracts::record!(DocPatchedV2 {
    pub v: DocPatchedV2V => req;
    pub id: String => req, RULE_0;
    pub kind: DocPatchedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DocPatchedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct DoctorFixedKind;

impl Contract for DoctorFixedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"doctor.fixed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"doctor.fixed\"");
    }
}

deep_contracts::enumeration!(DoctorFixedDataResult ["cleared" => Ok(Self::Cleared), "still_failing" => Ok(Self::StillFailing)]);

deep_contracts::record!(DoctorFixedData {
    pub ask: String => req, RULE_116;
    pub item: String => req, RULE_6;
    pub recipe: String => req, RULE_6;
    pub result: DoctorFixedDataResult => req;
    pub changed: Vec<String> => req, RULE_99;
} [req ask, req changed, req item, req recipe, req result]);

deep_contracts::record!(DoctorFixed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: DoctorFixedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: DoctorFixedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(DoctorItemCode ["healthy" => Ok(Self::Healthy), "binary_missing" => Ok(Self::BinaryMissing), "version_uncovered" => Ok(Self::VersionUncovered), "hooks_missing" => Ok(Self::HooksMissing), "hooks_disabled" => Ok(Self::HooksDisabled), "hooks_untrusted" => Ok(Self::HooksUntrusted), "mcp_unregistered" => Ok(Self::McpUnregistered), "statusline_missing" => Ok(Self::StatuslineMissing), "signed_out" => Ok(Self::SignedOut), "nested_session" => Ok(Self::NestedSession), "timing_relation_broken" => Ok(Self::TimingRelationBroken), "telemetry_unreadable" => Ok(Self::TelemetryUnreadable), "not_checked" => Ok(Self::NotChecked), "hub_unreachable" => Ok(Self::HubUnreachable), "disk_low" => Ok(Self::DiskLow), "ports_taken" => Ok(Self::PortsTaken), "billing_api_key" => Ok(Self::BillingApiKey), "binary_differs" => Ok(Self::BinaryDiffers), "token_expiring" => Ok(Self::TokenExpiring), "prompt_failed" => Ok(Self::PromptFailed), "deprecated_used" => Ok(Self::DeprecatedUsed), "gpu_unsupported" => Ok(Self::GpuUnsupported), "render_failed" => Ok(Self::RenderFailed), "job_failing" => Ok(Self::JobFailing), "hook_program_missing" => Ok(Self::HookProgramMissing), "notifications_off" => Ok(Self::NotificationsOff), "service_unpromoted" => Ok(Self::ServiceUnpromoted), "statusline_shadowed" => Ok(Self::StatuslineShadowed), "pack_refused" => Ok(Self::PackRefused), "polkit_action_missing" => Ok(Self::PolkitActionMissing), "hooks_modified" => Ok(Self::HooksModified), "mod_overrides_guard" => Ok(Self::ModOverridesGuard), "not_loaded" => Ok(Self::NotLoaded), "handler_set_aside" => Ok(Self::HandlerSetAside), "footprint_unknown" => Ok(Self::FootprintUnknown), "proofs_unreadable" => Ok(Self::ProofsUnreadable), "hook_outside_contract" => Ok(Self::HookOutsideContract), "source_unresolved" => Ok(Self::SourceUnresolved), "not_set_up" => Ok(Self::NotSetUp), "page_restates_sources" => Ok(Self::PageRestatesSources), "linger_off" => Ok(Self::LingerOff), "unknown" => Ok(Self::Unknown)]);

deep_contracts::enumeration!(DoctorItemLevel ["ok" => Ok(Self::Ok), "warn" => Ok(Self::Warn), "fail" => Ok(Self::Fail), "skip" => Ok(Self::Skip)]);

deep_contracts::record!(DoctorItem {
    pub code: DoctorItemCode => req;
    pub level: DoctorItemLevel => req;
    pub evidence: String => req, RULE_6;
    pub fix: String => req, RULE_6;
} [req code, req evidence, req fix, req level]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ErrorCode ["unknown_schema" => Ok(Self::UnknownSchema), "not_json" => Ok(Self::NotJson), "type" => Ok(Self::Type), "required" => Ok(Self::Required), "unlisted_field" => Ok(Self::UnlistedField), "enum" => Ok(Self::Enum), "const" => Ok(Self::Const), "pattern" => Ok(Self::Pattern), "format" => Ok(Self::Format), "length" => Ok(Self::Length), "range" => Ok(Self::Range), "union" => Ok(Self::Union), "uncatalogued_kind" => Ok(Self::UncataloguedKind), "handle_syntax" => Ok(Self::HandleSyntax), "handle_scheme" => Ok(Self::HandleScheme), "digest_algorithm" => Ok(Self::DigestAlgorithm)]);

deep_contracts::record!(Error {
    pub code: ErrorCode => req;
    pub retryable: bool => req;
    pub remediation: String => req, RULE_3;
    pub path: String => req;
    pub actual: String => req, RULE_15;
    pub evidence: Vec<String> => req, RULE_213;
} [req actual, req code, req evidence, req path, req remediation, req retryable]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ErrorV2Code ["unknown_schema" => Ok(Self::UnknownSchema), "not_json" => Ok(Self::NotJson), "type" => Ok(Self::Type), "required" => Ok(Self::Required), "unlisted_field" => Ok(Self::UnlistedField), "enum" => Ok(Self::Enum), "const" => Ok(Self::Const), "pattern" => Ok(Self::Pattern), "format" => Ok(Self::Format), "length" => Ok(Self::Length), "range" => Ok(Self::Range), "union" => Ok(Self::Union), "uncatalogued_kind" => Ok(Self::UncataloguedKind), "handle_syntax" => Ok(Self::HandleSyntax), "handle_scheme" => Ok(Self::HandleScheme), "digest_algorithm" => Ok(Self::DigestAlgorithm), "role" => Ok(Self::Role), "credential" => Ok(Self::Credential), "unknown_method" => Ok(Self::UnknownMethod), "not_found" => Ok(Self::NotFound), "unconfirmed" => Ok(Self::Unconfirmed), "unbound" => Ok(Self::Unbound), "unavailable" => Ok(Self::Unavailable), "too_large" => Ok(Self::TooLarge)]);

deep_contracts::record!(ErrorV2 {
    pub code: ErrorV2Code => req;
    pub retryable: bool => req;
    pub remediation: String => req, RULE_3;
    pub path: String => req;
    pub actual: String => req, RULE_15;
    pub evidence: Vec<String> => req, RULE_213;
} [req actual, req code, req evidence, req path, req remediation, req retryable]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ErrorV3Code ["unknown_schema" => Ok(Self::UnknownSchema), "not_json" => Ok(Self::NotJson), "type" => Ok(Self::Type), "required" => Ok(Self::Required), "unlisted_field" => Ok(Self::UnlistedField), "enum" => Ok(Self::Enum), "const" => Ok(Self::Const), "pattern" => Ok(Self::Pattern), "format" => Ok(Self::Format), "length" => Ok(Self::Length), "range" => Ok(Self::Range), "union" => Ok(Self::Union), "uncatalogued_kind" => Ok(Self::UncataloguedKind), "handle_syntax" => Ok(Self::HandleSyntax), "handle_scheme" => Ok(Self::HandleScheme), "digest_algorithm" => Ok(Self::DigestAlgorithm), "role" => Ok(Self::Role), "credential" => Ok(Self::Credential), "unknown_method" => Ok(Self::UnknownMethod), "not_found" => Ok(Self::NotFound), "unconfirmed" => Ok(Self::Unconfirmed), "unbound" => Ok(Self::Unbound), "unavailable" => Ok(Self::Unavailable), "too_large" => Ok(Self::TooLarge), "fell_behind" => Ok(Self::FellBehind)]);

deep_contracts::record!(ErrorV3 {
    pub code: ErrorV3Code => req;
    pub retryable: bool => req;
    pub remediation: String => req, RULE_3;
    pub path: String => req;
    pub actual: String => req, RULE_15;
    pub evidence: Vec<String> => req, RULE_213;
} [req actual, req code, req evidence, req path, req remediation, req retryable]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ErrorV4Code ["unknown_schema" => Ok(Self::UnknownSchema), "not_json" => Ok(Self::NotJson), "type" => Ok(Self::Type), "required" => Ok(Self::Required), "unlisted_field" => Ok(Self::UnlistedField), "enum" => Ok(Self::Enum), "const" => Ok(Self::Const), "pattern" => Ok(Self::Pattern), "format" => Ok(Self::Format), "length" => Ok(Self::Length), "range" => Ok(Self::Range), "union" => Ok(Self::Union), "uncatalogued_kind" => Ok(Self::UncataloguedKind), "handle_syntax" => Ok(Self::HandleSyntax), "handle_scheme" => Ok(Self::HandleScheme), "digest_algorithm" => Ok(Self::DigestAlgorithm), "role" => Ok(Self::Role), "credential" => Ok(Self::Credential), "unknown_method" => Ok(Self::UnknownMethod), "not_found" => Ok(Self::NotFound), "unconfirmed" => Ok(Self::Unconfirmed), "unbound" => Ok(Self::Unbound), "unavailable" => Ok(Self::Unavailable), "too_large" => Ok(Self::TooLarge), "fell_behind" => Ok(Self::FellBehind), "unknown_field" => Ok(Self::UnknownField)]);

deep_contracts::record!(ErrorV4 {
    pub code: ErrorV4Code => req;
    pub retryable: bool => req;
    pub remediation: String => req, RULE_3;
    pub path: String => req;
    pub actual: String => req, RULE_15;
    pub evidence: Vec<String> => req, RULE_213;
} [req actual, req code, req evidence, req path, req remediation, req retryable]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ErrorV5Code ["unknown_schema" => Ok(Self::UnknownSchema), "not_json" => Ok(Self::NotJson), "type" => Ok(Self::Type), "required" => Ok(Self::Required), "unlisted_field" => Ok(Self::UnlistedField), "enum" => Ok(Self::Enum), "const" => Ok(Self::Const), "pattern" => Ok(Self::Pattern), "format" => Ok(Self::Format), "length" => Ok(Self::Length), "range" => Ok(Self::Range), "union" => Ok(Self::Union), "uncatalogued_kind" => Ok(Self::UncataloguedKind), "handle_syntax" => Ok(Self::HandleSyntax), "handle_scheme" => Ok(Self::HandleScheme), "digest_algorithm" => Ok(Self::DigestAlgorithm), "role" => Ok(Self::Role), "credential" => Ok(Self::Credential), "unknown_method" => Ok(Self::UnknownMethod), "not_found" => Ok(Self::NotFound), "unconfirmed" => Ok(Self::Unconfirmed), "unbound" => Ok(Self::Unbound), "unavailable" => Ok(Self::Unavailable), "too_large" => Ok(Self::TooLarge), "fell_behind" => Ok(Self::FellBehind), "unknown_field" => Ok(Self::UnknownField), "missing_field" => Ok(Self::MissingField), "not_ready" => Ok(Self::NotReady)]);

deep_contracts::record!(ErrorV5 {
    pub code: ErrorV5Code => req;
    pub retryable: bool => req;
    pub remediation: String => req, RULE_3;
    pub path: String => req;
    pub actual: String => req, RULE_15;
    pub evidence: Vec<String> => req, RULE_213;
    pub schema: deep_contracts::Value => opt;
    pub loaded: i64 => opt, RULE_63;
    pub total: i64 => opt, RULE_49;
    pub retry_after_ms: i64 => opt, RULE_49;
} [req actual, req code, req evidence, opt loaded, req path, req remediation, opt retry_after_ms, req retryable, opt schema, opt total]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct EvidencePutKind;

impl Contract for EvidencePutKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"evidence.put\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"evidence.put\"");
    }
}

deep_contracts::enumeration!(EvidencePutDataOrigin ["deepbuild" => Ok(Self::Deepbuild), "you" => Ok(Self::You), "agent" => Ok(Self::Agent)]);

deep_contracts::enumeration!(EvidencePutDataRedaction ["complete" => Ok(Self::Complete), "incomplete" => Ok(Self::Incomplete), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(EvidencePutDataStepTimesItem {
    pub step: String => req, RULE_6;
    pub start_ms: i64 => req, RULE_4;
    pub end_ms: i64 => req, RULE_4;
} [req end_ms, req start_ms, req step]);

deep_contracts::record!(EvidencePutData {
    pub sha256: String => req, RULE_100;
    pub kind: String => req, RULE_6;
    pub source: String => req, RULE_6;
    pub origin: EvidencePutDataOrigin => req;
    pub redaction: EvidencePutDataRedaction => req;
    pub license: String => req, RULE_6;
    pub step_times: Vec<EvidencePutDataStepTimesItem> => req;
} [req kind, req license, req origin, req redaction, req sha256, req source, req step_times]);

deep_contracts::record!(EvidencePut {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: EvidencePutKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: EvidencePutData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct EvidenceRemovedKind;

impl Contract for EvidenceRemovedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"evidence.removed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"evidence.removed\"");
    }
}

deep_contracts::record!(EvidenceRemovedData {
    pub sha256: String => req, RULE_100;
} [req sha256]);

deep_contracts::record!(EvidenceRemoved {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: EvidenceRemovedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: EvidenceRemovedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct EvidenceStoredKind;

impl Contract for EvidenceStoredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"evidence.stored\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"evidence.stored\"");
    }
}

deep_contracts::enumeration!(EvidenceStoredDataType ["png" => Ok(Self::Png), "jpeg" => Ok(Self::Jpeg), "mp4" => Ok(Self::Mp4), "text" => Ok(Self::Text), "binary" => Ok(Self::Binary)]);

deep_contracts::record!(EvidenceStoredData {
    pub sha256: String => req, RULE_100;
    pub kind: String => req, RULE_6;
    pub r#type: EvidenceStoredDataType => req "type";
    pub size: i64 => req, RULE_4;
    pub origin: EvidencePutDataOrigin => req;
    pub redaction: EvidencePutDataRedaction => req;
    pub license: String => req, RULE_6;
    pub derived_from: Vec<String> => req, RULE_214;
    pub step_times: Vec<EvidencePutDataStepTimesItem> => req;
} [req derived_from, req kind, req license, req origin, req redaction, req sha256, req size, req step_times, req r#type "type"]);

deep_contracts::record!(EvidenceStored {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: EvidenceStoredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: EvidenceStoredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ExitCode ["0" => Ok(Self::V0), "1" => Ok(Self::V1), "2" => Ok(Self::V2), "3" => Ok(Self::V3)]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ExtensionComposeProvidesItem {
    pub schema: deep_contracts::Value => opt;
    pub digests: std::collections::BTreeMap<String, String> => opt, RULE_218;
} [opt digests, opt schema]);

deep_contracts::record!(ExtensionComposeUsesItem {
    pub schema: deep_contracts::Value => opt;
    pub from: String => opt, RULE_221;
    pub optional: bool => opt;
} [opt from, opt optional, opt schema]);

deep_contracts::record!(ExtensionCompose {
    pub provides: Vec<ExtensionComposeProvidesItem> => opt, RULE_219;
    pub uses: Vec<ExtensionComposeUsesItem> => opt, RULE_219;
    pub pieces: Vec<String> => opt, RULE_222;
} [opt pieces, opt provides, opt uses]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ExtensionContractStability ["stable" => Ok(Self::Stable), "preview" => Ok(Self::Preview)]);

deep_contracts::record!(ExtensionContractRequires {
    pub preview: Vec<String> => opt, RULE_225;
} [opt preview]);

deep_contracts::record!(ExtensionContract {
    pub stability: ExtensionContractStability => opt;
    pub requires: ExtensionContractRequires => opt;
    pub calls: Vec<String> => opt, RULE_228;
} [opt calls, opt requires, opt stability]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ExtensionEdges {
    pub conflicts: Vec<String> => opt, RULE_222;
    pub kernel: Vec<String> => opt, RULE_229;
} [opt conflicts, opt kernel]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ExtensionHostHostRuns ["terminals" => Ok(Self::Terminals)]);

deep_contracts::enumeration!(ExtensionHostHostLives ["past_app" => Ok(Self::PastApp)]);

deep_contracts::record!(ExtensionHostHost {
    pub runs: ExtensionHostHostRuns => req;
    pub lives: ExtensionHostHostLives => req;
    pub owns: Vec<ExtensionHostHostRuns> => req, RULE_230;
} [req lives, req owns, req runs]);

deep_contracts::record!(ExtensionHost {
    pub host: ExtensionHostHost => opt;
} [opt host]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ExtensionManifestPanelsItemArea ["sidebar" => Ok(Self::Sidebar), "home" => Ok(Self::Home), "tab" => Ok(Self::Tab), "line" => Ok(Self::Line)]);

deep_contracts::enumeration!(ExtensionManifestPanelsItemMediaItem ["sound" => Ok(Self::Sound), "microphone" => Ok(Self::Microphone), "camera" => Ok(Self::Camera)]);

deep_contracts::record!(ExtensionManifestPanelsItem {
    pub name: String => req, RULE_234;
    pub area: ExtensionManifestPanelsItemArea => req;
    pub media: Vec<ExtensionManifestPanelsItemMediaItem> => opt;
} [req area, opt media, req name]);

deep_contracts::enumeration!(ExtensionManifestProvidesItemKind ["reading" => Ok(Self::Reading), "action" => Ok(Self::Action), "notice" => Ok(Self::Notice), "view" => Ok(Self::View), "check" => Ok(Self::Check)]);

deep_contracts::record!(ExtensionManifestProvidesItem {
    pub interface: String => req, RULE_185;
    pub kind: ExtensionManifestProvidesItemKind => req;
    pub minor: i64 => req, RULE_4;
} [req interface, req kind, req minor]);

deep_contracts::record!(ExtensionManifestUsesItem {
    pub interface: String => req, RULE_185;
    pub minor: i64 => req, RULE_4;
    pub digest: String => req, RULE_216;
} [req digest, req interface, req minor]);

deep_contracts::record!(ExtensionManifest {
    pub id: String => req, RULE_221;
    pub version: String => req, RULE_232;
    pub digest: String => req, RULE_216;
    pub publisher_key: String => opt, RULE_6;
    pub access: Access => opt;
    pub panels: Vec<ExtensionManifestPanelsItem> => opt;
    pub provides: Vec<ExtensionManifestProvidesItem> => opt;
    pub uses: Vec<ExtensionManifestUsesItem> => opt;
    pub replaces: Vec<String> => opt, RULE_237;
    pub events: Vec<String> => opt, RULE_238;
    pub stores: Vec<String> => opt, RULE_238;
    pub checks: Vec<String> => opt, RULE_238;
    pub codes: Vec<String> => opt, RULE_238;
    pub notices: Vec<String> => opt, RULE_238;
    pub actions: Vec<String> => opt, RULE_238;
} [opt access, opt actions, opt checks, opt codes, req digest, opt events, req id, opt notices, opt panels, opt provides, opt publisher_key, opt replaces, opt stores, opt uses, req version]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ExtensionRolledBackKind;

impl Contract for ExtensionRolledBackKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"extension.rolled_back\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"extension.rolled_back\"");
    }
}

deep_contracts::record!(ExtensionRolledBackData {
    pub id: String => req, RULE_221;
    pub version: String => req, RULE_232;
    pub restored: String => req, RULE_232;
    pub why: String => req, RULE_6;
} [req id, req restored, req version, req why]);

deep_contracts::record!(ExtensionRolledBack {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ExtensionRolledBackKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ExtensionRolledBackData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct FixRecordedKind;

impl Contract for FixRecordedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"fix.recorded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"fix.recorded\"");
    }
}

deep_contracts::record!(FixRecordedDataProblem {
    pub text: String => req, RULE_6;
    pub cites: Vec<String> => req, RULE_241;
} [req cites, req text]);

deep_contracts::record!(FixRecordedData {
    pub task_ref: String => req, RULE_124;
    pub repo: String => opt, RULE_6;
    pub problem: FixRecordedDataProblem => req;
    pub failure_class: FixRecordedDataProblem => req;
    pub class_new: bool => req;
    pub definition_gap: FixRecordedDataProblem => req;
    pub mechanism: FixRecordedDataProblem => req;
    pub proving_check: FixRecordedDataProblem => req;
} [req class_new, req definition_gap, req failure_class, req mechanism, req problem, req proving_check, opt repo, req task_ref]);

deep_contracts::record!(FixRecorded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: FixRecordedKind => req;
    pub subject: String => req, RULE_163;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: FixRecordedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ForgeRefusedKind;

impl Contract for ForgeRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"forge.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"forge.refused\"");
    }
}

deep_contracts::enumeration!(ForgeRefusedDataAction ["post-status" => Ok(Self::PostStatus), "merge" => Ok(Self::Merge), "push-default-branch" => Ok(Self::PushDefaultBranch), "push-approved-tag" => Ok(Self::PushApprovedTag)]);

deep_contracts::record!(ForgeRefusedData {
    pub run: String => req, RULE_145;
    pub session: String => req, RULE_6;
    pub action: ForgeRefusedDataAction => req;
    pub target: String => req, RULE_6;
    pub call: Option<String> => req, RULE_16;
} [req action, req call, req run, req session, req target]);

deep_contracts::record!(ForgeRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ForgeRefusedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ForgeRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct GoalLockedKind;

impl Contract for GoalLockedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"goal.locked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"goal.locked\"");
    }
}

deep_contracts::record!(GoalLockedDataChecksItem {
    pub check: String => req, RULE_6;
    pub sha256: String => req, RULE_100;
    pub request: String => req, RULE_6;
    pub task: String => req, RULE_6;
} [req check, req request, req sha256, req task]);

deep_contracts::record!(GoalLockedData {
    pub ask: String => req, RULE_116;
    pub by: String => req, RULE_116;
    pub version: i64 => req, RULE_150;
    pub checks: Vec<GoalLockedDataChecksItem> => req, RULE_242;
} [req ask, req by, req checks, req version]);

deep_contracts::record!(GoalLocked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: GoalLockedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: GoalLockedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct GuardOverriddenKind;

impl Contract for GuardOverriddenKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"guard.overridden\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"guard.overridden\"");
    }
}

deep_contracts::record!(GuardOverriddenData {
    pub call: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub label: String => req, RULE_6;
    pub guard: String => req, RULE_6;
    pub send: bool => req;
    pub mods: Vec<String> => req, RULE_13;
    pub mods_unread: Option<String> => req, RULE_16;
} [req call, req guard, req label, req mods, req mods_unread, req send, req tool]);

deep_contracts::record!(GuardOverridden {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: GuardOverriddenKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: GuardOverriddenData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(GuardMode ["watch" => Ok(Self::Watch), "warn" => Ok(Self::Warn), "block" => Ok(Self::Block)]);

deep_contracts::record!(Guard {
    pub r#match: String => req "match", RULE_3;
    pub scope: String => req, RULE_3;
    pub mode: GuardMode => req;
    pub reason: String => req, RULE_3;
    pub next_step: String => req, RULE_3;
    pub fail_closed: bool => req;
} [req fail_closed, req r#match "match", req mode, req next_step, req reason, req scope]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HandlerFailedKind;

impl Contract for HandlerFailedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"handler.failed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"handler.failed\"");
    }
}

deep_contracts::record!(HandlerFailedData {
    pub extension: String => req, RULE_221;
    pub hook: String => req, RULE_243;
    pub call: String => req, RULE_6;
    pub reason: String => req, RULE_6;
} [req call, req extension, req hook, req reason]);

deep_contracts::record!(HandlerFailed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HandlerFailedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HandlerFailedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HandlerSetAsideKind;

impl Contract for HandlerSetAsideKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"handler.set_aside\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"handler.set_aside\"");
    }
}

deep_contracts::record!(HandlerSetAsideData {
    pub extension: String => req, RULE_221;
    pub hook: String => req, RULE_243;
    pub call: String => req, RULE_6;
    pub failures: i64 => req, RULE_5;
    pub last: String => req, RULE_6;
} [req call, req extension, req failures, req hook, req last]);

deep_contracts::record!(HandlerSetAside {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HandlerSetAsideKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HandlerSetAsideData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(HeavyCommand {
    pub name: String => req, RULE_53;
    pub argv_prefix: Vec<String> => req, RULE_244;
    pub kinds: Vec<String> => req, RULE_247;
    pub jobs: String => req, RULE_249;
    pub jobs_flag: String => opt, RULE_251;
} [req argv_prefix, req jobs, opt jobs_flag, req kinds, req name]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(HeavyCommandV2 {
    pub name: String => req, RULE_53;
    pub argv_prefix: Vec<String> => req, RULE_244;
    pub kinds: Vec<String> => req, RULE_247;
    pub jobs: String => req, RULE_249;
    pub jobs_flag: String => opt, RULE_251;
    pub memory_mb: i64 => opt, RULE_5;
} [req argv_prefix, req jobs, opt jobs_flag, req kinds, opt memory_mb, req name]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HelperCrashedKind;

impl Contract for HelperCrashedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"helper.crashed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"helper.crashed\"");
    }
}

deep_contracts::enumeration!(HelperCrashedDataReason ["exited" => Ok(Self::Exited), "timeout" => Ok(Self::Timeout)]);

deep_contracts::record!(HelperCrashedData {
    pub helper: String => req, RULE_6;
    pub build: String => req, RULE_100;
    pub exit: Option<i64> => req, RULE_253;
    pub signal: Option<i64> => req, RULE_255;
    pub reason: HelperCrashedDataReason => req;
    pub call: Option<String> => req, RULE_110;
    pub sent: Option<String> => req, RULE_110;
    pub revisions: Option<String> => req, RULE_110;
    pub stderr: String => req, RULE_100;
} [req build, req call, req exit, req helper, req reason, req revisions, req sent, req signal, req stderr]);

deep_contracts::record!(HelperCrashed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HelperCrashedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HelperCrashedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HoldsWatchKind;

impl Contract for HoldsWatchKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"holds.watch\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"holds.watch\"");
    }
}

deep_contracts::enumeration!(HoldsWatchDataCause ["off" => Ok(Self::Off), "checks" => Ok(Self::Checks), "version" => Ok(Self::Version), "hooks" => Ok(Self::Hooks)]);

deep_contracts::record!(HoldsWatchData {
    pub cause: HoldsWatchDataCause => req;
    pub on: bool => req;
    pub version: String => opt, RULE_6;
} [req cause, req on, opt version]);

deep_contracts::record!(HoldsWatch {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HoldsWatchKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HoldsWatchData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(HoldsWatchV2DataCause ["off" => Ok(Self::Off), "checks" => Ok(Self::Checks), "version" => Ok(Self::Version), "hooks" => Ok(Self::Hooks), "payload" => Ok(Self::Payload)]);

deep_contracts::record!(HoldsWatchV2Data {
    pub cause: HoldsWatchV2DataCause => req;
    pub on: bool => req;
    pub version: String => opt, RULE_6;
    pub field: String => opt, RULE_6;
} [req cause, opt field, req on, opt version]);

deep_contracts::record!(HoldsWatchV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: HoldsWatchKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HoldsWatchV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookAck {
    pub ack: String => req, RULE_0;
    pub hold_until_ms: Option<i64> => req, RULE_94;
} [req ack, req hold_until_ms]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HookAckV2V;

impl Contract for HookAckV2V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "1").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("1");
    }
}

deep_contracts::record!(HookAckV2 {
    pub v: HookAckV2V => req;
    pub ack: String => req, RULE_0;
    pub hold_until_ms: Option<i64> => req, RULE_94;
} [req ack, req hold_until_ms, req v]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookJoinedDeniesItem {
    pub extension: String => req, RULE_3;
    pub reason: String => req, RULE_3;
} [req extension, req reason]);

deep_contracts::record!(HookJoinedContextItem {
    pub extension: String => req, RULE_3;
    pub text: String => req;
} [req extension, req text]);

deep_contracts::record!(HookJoined {
    pub order: Vec<String> => req, RULE_40;
    pub bound: i64 => req, RULE_4;
    pub denies: Vec<HookJoinedDeniesItem> => req;
    pub context: Vec<HookJoinedContextItem> => req;
} [req bound, req context, req denies, req order]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookReply {
    pub exit: i64 => req, RULE_256;
    pub stdout: String => req;
    pub stderr: String => req;
} [req exit, req stderr, req stdout]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookReplyV2 {
    pub v: HookAckV2V => req;
    pub exit: i64 => req, RULE_256;
    pub stdout: String => req;
    pub stderr: String => req;
} [req exit, req stderr, req stdout, req v]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookRequest {
    pub v: HookAckV2V => req;
    pub agent: String => req, RULE_3;
    pub event: String => req, RULE_3;
    pub seq: deep_contracts::Seq => req;
    pub id: String => req, RULE_0;
    pub pid: i64 => req, RULE_252;
    pub ppid: i64 => req, RULE_252;
    pub matched: Vec<String> => req, RULE_40;
    pub payload: deep_contracts::Value => req;
} [req agent, req event, req id, req matched, req payload, req pid, req ppid, req seq, req v]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookRequestV2 {
    pub v: HookAckV2V => req;
    pub agent: String => req, RULE_3;
    pub event: String => req, RULE_3;
    pub seq: deep_contracts::Seq => req;
    pub id: String => req, RULE_0;
    pub pid: i64 => req, RULE_252;
    pub ppid: i64 => req, RULE_252;
    pub matched: Vec<String> => req, RULE_40;
    pub payload: deep_contracts::Value => req;
    pub late: bool => opt;
    pub billing: std::collections::BTreeMap<String, bool> => opt, RULE_258;
} [req agent, opt billing, req event, req id, opt late, req matched, req payload, req pid, req ppid, req seq, req v]);
} {}}

deep_contracts::hook! {{
deep_contracts::record!(HookRequestV3Heavy {
    pub name: String => req, RULE_53;
    pub kinds: Vec<String> => req, RULE_266;
    pub form: String => req, RULE_267;
} [req form, req kinds, req name]);

deep_contracts::record!(HookRequestV3Reach {
    pub writes: Vec<String> => req, RULE_262;
    pub known: bool => req;
} [req known, req writes]);

deep_contracts::record!(HookRequestV3Head {
    pub sha: String => req, RULE_268;
    pub branch: Option<String> => req, RULE_14;
} [req branch, req sha]);

deep_contracts::record!(HookRequestV3 {
    pub v: HookAckV2V => req;
    pub agent: String => req, RULE_3;
    pub event: String => req, RULE_3;
    pub seq: deep_contracts::Seq => req;
    pub id: String => req, RULE_0;
    pub pid: i64 => req, RULE_252;
    pub ppid: i64 => req, RULE_252;
    pub matched: Vec<String> => req, RULE_40;
    pub notes: std::collections::BTreeMap<String, String> => opt, RULE_260;
    pub stage: std::collections::BTreeMap<String, Vec<String>> => opt, RULE_263;
    pub heavy: HookRequestV3Heavy => opt;
    pub reach: HookRequestV3Reach => opt;
    pub payload: deep_contracts::Value => req;
    pub late: bool => opt;
    pub billing: std::collections::BTreeMap<String, bool> => opt, RULE_258;
    pub route: std::collections::BTreeMap<String, bool> => opt, RULE_258;
    pub inbox: String => opt, RULE_6;
    pub head: HookRequestV3Head => opt;
} [req agent, opt billing, req event, opt head, opt heavy, req id, opt inbox, opt late, req matched, opt notes, req payload, req pid, req ppid, opt reach, opt route, req seq, opt stage, req v]);
} {}}

deep_contracts::hook! {{
deep_contracts::enumeration!(HookTemplateHook ["session.start" => Ok(Self::SessionStart), "tool.before" => Ok(Self::ToolBefore), "tool.after" => Ok(Self::ToolAfter), "prompt.submit" => Ok(Self::PromptSubmit), "agent.stop" => Ok(Self::AgentStop)]);

#[derive(Debug, Clone, PartialEq)]
pub struct HookTemplateFieldsValueHandleType;

impl Contract for HookTemplateFieldsValueHandleType {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"handle\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"handle\"");
    }
}

deep_contracts::record!(HookTemplateFieldsValueHandle {
    pub r#type: HookTemplateFieldsValueHandleType => req "type";
} [req r#type "type"]);

#[derive(Debug, Clone, PartialEq)]
pub struct HookTemplateFieldsValueNumberType;

impl Contract for HookTemplateFieldsValueNumberType {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"number\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"number\"");
    }
}

deep_contracts::record!(HookTemplateFieldsValueNumber {
    pub r#type: HookTemplateFieldsValueNumberType => req "type";
} [req r#type "type"]);

#[derive(Debug, Clone, PartialEq)]
pub struct HookTemplateFieldsValueNameType;

impl Contract for HookTemplateFieldsValueNameType {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"name\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"name\"");
    }
}

deep_contracts::record!(HookTemplateFieldsValueName {
    pub r#type: HookTemplateFieldsValueNameType => req "type";
} [req r#type "type"]);

#[derive(Debug, Clone, PartialEq)]
pub struct HookTemplateFieldsValueOneOfType;

impl Contract for HookTemplateFieldsValueOneOfType {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"one_of\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"one_of\"");
    }
}

deep_contracts::record!(HookTemplateFieldsValueOneOf {
    pub r#type: HookTemplateFieldsValueOneOfType => req "type";
    pub values: Vec<String> => req, RULE_273;
} [req r#type "type", req values]);

#[derive(Debug, Clone, PartialEq)]
pub enum HookTemplateFieldsValue {
    Handle(HookTemplateFieldsValueHandle),
    Number(HookTemplateFieldsValueNumber),
    Name(HookTemplateFieldsValueName),
    OneOf(HookTemplateFieldsValueOneOf),
}

impl Contract for HookTemplateFieldsValue {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "type")?.as_str() {
            "\"handle\"" => Ok(Self::Handle(<HookTemplateFieldsValueHandle as Contract>::read(node, at)?)),
            "\"number\"" => Ok(Self::Number(<HookTemplateFieldsValueNumber as Contract>::read(node, at)?)),
            "\"name\"" => Ok(Self::Name(<HookTemplateFieldsValueName as Contract>::read(node, at)?)),
            "\"one_of\"" => Ok(Self::OneOf(<HookTemplateFieldsValueOneOf as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/type")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Handle(inner) => inner.write_json(out),
            Self::Number(inner) => inner.write_json(out),
            Self::Name(inner) => inner.write_json(out),
            Self::OneOf(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(HookTemplate {
    pub name: String => req, RULE_269;
    pub hook: HookTemplateHook => req;
    pub text: String => req, RULE_270;
    pub fields: std::collections::BTreeMap<String, HookTemplateFieldsValue> => req, RULE_274;
} [req fields, req hook, req name, req text]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HostChangedKind;

impl Contract for HostChangedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"host.changed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"host.changed\"");
    }
}

deep_contracts::enumeration!(HostChangedDataGrant ["you" => Ok(Self::You), "root" => Ok(Self::Root)]);

deep_contracts::record!(HostChangedDataFingerprintItem {
    pub target: String => req, RULE_6;
    pub sha256: Option<String> => req, RULE_110;
} [req sha256, req target]);

deep_contracts::record!(HostChangedData {
    pub host: String => req, RULE_6;
    pub change: String => req, RULE_6;
    pub changes: Vec<String> => req, RULE_275;
    pub undo: Option<String> => req, RULE_14;
    pub grant: HostChangedDataGrant => req;
    pub fingerprint: Vec<HostChangedDataFingerprintItem> => req, RULE_276;
    pub ask: Option<String> => req, RULE_277;
    pub run: Option<String> => req, RULE_278;
} [req ask, req change, req changes, req fingerprint, req grant, req host, req run, req undo]);

deep_contracts::record!(HostChanged {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HostChangedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HostChangedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HostLinkKind;

impl Contract for HostLinkKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"host.link\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"host.link\"");
    }
}

deep_contracts::record!(HostLinkData {
    pub host: String => req, RULE_6;
    pub up: bool => req;
    pub why: Option<String> => req, RULE_14;
    pub hook_version: Option<String> => req, RULE_14;
    pub hook_contract: Option<String> => req, RULE_14;
    pub hub_version: Option<String> => req, RULE_14;
    pub hub_contract: Option<String> => req, RULE_14;
} [req hook_contract, req hook_version, req host, req hub_contract, req hub_version, req up, req why]);

deep_contracts::record!(HostLink {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HostLinkKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HostLinkData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HostUndoneKind;

impl Contract for HostUndoneKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"host.undone\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"host.undone\"");
    }
}

deep_contracts::record!(HostUndoneDataUndoneItem {
    pub id: String => req, RULE_0;
    pub change: String => req, RULE_6;
    pub undo: String => req, RULE_6;
} [req change, req id, req undo]);

deep_contracts::record!(HostUndoneDataStopped {
    pub change: String => req, RULE_6;
    pub target: Option<String> => req, RULE_14;
    pub backup: Option<String> => req, RULE_14;
    pub why: String => req, RULE_6;
} [req backup, req change, req target, req why]);

deep_contracts::record!(HostUndoneData {
    pub host: String => req, RULE_6;
    pub grant: HostChangedDataGrant => req;
    pub undone: Vec<HostUndoneDataUndoneItem> => req, RULE_276;
    pub left: Vec<HostUndoneDataUndoneItem> => req, RULE_276;
    pub partial: bool => req;
    pub stopped: Option<HostUndoneDataStopped> => req;
    pub run: Option<String> => req, RULE_278;
} [req grant, req host, req left, req partial, req run, req stopped, req undone]);

deep_contracts::record!(HostUndone {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HostUndoneKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HostUndoneData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct HubStoppedKind;

impl Contract for HubStoppedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"hub.stopped\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"hub.stopped\"");
    }
}

deep_contracts::record!(HubStoppedData {
    pub reason: String => req, RULE_280;
} [req reason]);

deep_contracts::record!(HubStopped {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: HubStoppedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: HubStoppedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct IssueDraftedKind;

impl Contract for IssueDraftedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"issue.drafted\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"issue.drafted\"");
    }
}

deep_contracts::enumeration!(IssueDraftedDataBecause ["split" => Ok(Self::Split), "switch" => Ok(Self::Switch)]);

deep_contracts::record!(IssueDraftedDataItemsItem {
    pub id: String => req, RULE_6;
    pub text: String => req, RULE_6;
    pub needs: String => req, RULE_6;
} [req id, req needs, req text]);

deep_contracts::record!(IssueDraftedData {
    pub task_ref: String => req, RULE_6;
    pub issue: String => req, RULE_6;
    pub because: IssueDraftedDataBecause => req;
    pub decision: Option<String> => req, RULE_281;
    pub title: String => req, RULE_6;
    pub items: Vec<IssueDraftedDataItemsItem> => req, RULE_219;
    pub follow_up: String => req, RULE_6;
} [req because, req decision, req follow_up, req issue, req items, req task_ref, req title]);

deep_contracts::record!(IssueDrafted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: IssueDraftedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: IssueDraftedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct JobEndedKind;

impl Contract for JobEndedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"job.ended\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"job.ended\"");
    }
}

deep_contracts::record!(JobEndedDataBinary {
    pub path: String => req, RULE_6;
    pub version: String => req, RULE_6;
} [req path, req version]);

deep_contracts::record!(JobEndedDataUsage {
    pub input: i64 => req, RULE_4;
    pub cached: i64 => req, RULE_4;
    pub output: i64 => req, RULE_4;
} [req cached, req input, req output]);

deep_contracts::record!(JobEndedData {
    pub job: String => req, RULE_145;
    pub state: String => req, RULE_6;
    pub refused: String => opt, RULE_6;
    pub cause: String => opt, RULE_6;
    pub session: String => opt, RULE_6;
    pub model: String => opt, RULE_6;
    pub binary: JobEndedDataBinary => opt;
    pub usage: JobEndedDataUsage => opt;
    pub cost_usd: f64 => opt, RULE_63;
    pub lingered: Vec<String> => opt, RULE_13;
    pub from: i64 => opt, RULE_4;
    pub to: i64 => opt, RULE_4;
} [opt binary, opt cause, opt cost_usd, opt from, req job, opt lingered, opt model, opt refused, opt session, req state, opt to, opt usage]);

deep_contracts::record!(JobEnded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: JobEndedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: JobEndedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(JobEndedV2Data {
    pub job: String => req, RULE_145;
    pub state: String => req, RULE_6;
    pub refused: String => opt, RULE_6;
    pub cause: String => opt, RULE_6;
    pub session: String => opt, RULE_6;
    pub model: String => opt, RULE_6;
    pub binary: JobEndedDataBinary => opt;
    pub usage: JobEndedDataUsage => opt;
    pub cost_usd: f64 => opt, RULE_63;
    pub lingered: Vec<String> => opt, RULE_13;
    pub from: i64 => opt, RULE_4;
    pub to: i64 => opt, RULE_4;
    pub pid: i64 => opt, RULE_282;
    pub pgid: i64 => opt, RULE_282;
    pub start: String => opt, RULE_6;
    pub result: String => opt, RULE_15;
} [opt binary, opt cause, opt cost_usd, opt from, req job, opt lingered, opt model, opt pgid, opt pid, opt refused, opt result, opt session, opt start, req state, opt to, opt usage]);

deep_contracts::record!(JobEndedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: JobEndedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: JobEndedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(JobEndedV3Data {
    pub job: String => req, RULE_145;
    pub state: String => req, RULE_6;
    pub refused: String => opt, RULE_6;
    pub cause: String => opt, RULE_6;
    pub session: String => opt, RULE_6;
    pub model: String => opt, RULE_6;
    pub binary: JobEndedDataBinary => opt;
    pub usage: JobEndedDataUsage => opt;
    pub cost_usd: f64 => opt, RULE_63;
    pub cost_gpu_hours: f64 => opt, RULE_63;
    pub lingered: Vec<String> => opt, RULE_13;
    pub from: i64 => opt, RULE_4;
    pub to: i64 => opt, RULE_4;
    pub pid: i64 => opt, RULE_282;
    pub pgid: i64 => opt, RULE_282;
    pub start: String => opt, RULE_6;
    pub result: String => opt, RULE_15;
} [opt binary, opt cause, opt cost_gpu_hours, opt cost_usd, opt from, req job, opt lingered, opt model, opt pgid, opt pid, opt refused, opt result, opt session, opt start, req state, opt to, opt usage]);

deep_contracts::record!(JobEndedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: JobEndedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: JobEndedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct JobEventKind;

impl Contract for JobEventKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"job.event\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"job.event\"");
    }
}

deep_contracts::record!(JobEventData {
    pub job: String => req, RULE_145;
    pub event: String => req, RULE_6;
} [req event, req job]);

deep_contracts::record!(JobEvent {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: JobEventKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: JobEventData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct JobRecordedKind;

impl Contract for JobRecordedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"job.recorded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"job.recorded\"");
    }
}

deep_contracts::enumeration!(JobRecordedDataInputsItemKind ["issue" => Ok(Self::Issue), "design" => Ok(Self::Design), "base" => Ok(Self::Base), "criterion" => Ok(Self::Criterion)]);

deep_contracts::record!(JobRecordedDataInputsItem {
    pub kind: JobRecordedDataInputsItemKind => req;
    pub r#ref: String => req "ref", RULE_6;
    pub sha256: String => opt, RULE_100;
} [req kind, req r#ref "ref", opt sha256]);

deep_contracts::record!(JobRecordedData {
    pub job: String => req, RULE_145;
    pub kind: String => req, RULE_6;
    pub agent: String => req, RULE_6;
    pub account: Option<String> => req, RULE_14;
    pub folder: String => req, RULE_6;
    pub prompt: String => req, RULE_100;
    pub waiting: Vec<String> => req, RULE_13;
    pub inputs: Vec<JobRecordedDataInputsItem> => opt;
} [req account, req agent, req folder, opt inputs, req job, req kind, req prompt, req waiting]);

deep_contracts::record!(JobRecorded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: JobRecordedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: JobRecordedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(JobRecordedV2DataInputsItemKind ["issue" => Ok(Self::Issue), "design" => Ok(Self::Design), "base" => Ok(Self::Base), "criterion" => Ok(Self::Criterion), "result" => Ok(Self::Result), "reference" => Ok(Self::Reference)]);

deep_contracts::record!(JobRecordedV2DataInputsItem {
    pub kind: JobRecordedV2DataInputsItemKind => req;
    pub r#ref: String => req "ref", RULE_6;
    pub sha256: String => opt, RULE_100;
} [req kind, req r#ref "ref", opt sha256]);

deep_contracts::record!(JobRecordedV2Data {
    pub job: String => req, RULE_145;
    pub kind: String => req, RULE_6;
    pub agent: String => req, RULE_6;
    pub account: Option<String> => req, RULE_14;
    pub folder: String => req, RULE_6;
    pub prompt: String => req, RULE_100;
    pub waiting: Vec<String> => req, RULE_13;
    pub inputs: Vec<JobRecordedV2DataInputsItem> => opt;
} [req account, req agent, req folder, opt inputs, req job, req kind, req prompt, req waiting]);

deep_contracts::record!(JobRecordedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: JobRecordedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: JobRecordedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LandingIntentKind;

impl Contract for LandingIntentKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"landing.intent\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"landing.intent\"");
    }
}

deep_contracts::enumeration!(LandingIntentDataState ["open" => Ok(Self::Open), "closed" => Ok(Self::Closed)]);

deep_contracts::enumeration!(LandingIntentDataOutcome ["PASS" => Ok(Self::Pass), "FAIL" => Ok(Self::Fail), "INVALID" => Ok(Self::Invalid), "BLOCKED" => Ok(Self::Blocked), "INCONCLUSIVE" => Ok(Self::Inconclusive)]);

deep_contracts::record!(LandingIntentData {
    pub state: LandingIntentDataState => req;
    pub repo: String => req, RULE_6;
    pub pr: i64 => req, RULE_5;
    pub issue: i64 => req, RULE_5;
    pub head: String => req, RULE_112;
    pub main: String => req, RULE_112;
    pub commit: String => req, RULE_112;
    pub tree: String => req, RULE_112;
    pub claim: Option<String> => req, RULE_283;
    pub outcome: LandingIntentDataOutcome => req;
    pub checkout: String => req, RULE_6;
    pub window: Vec<String> => req, RULE_13;
    pub asked: Vec<String> => req, RULE_13;
    pub calls: Vec<String> => req, RULE_13;
} [req asked, req calls, req checkout, req claim, req commit, req head, req issue, req main, req outcome, req pr, req repo, req state, req tree, req window]);

deep_contracts::record!(LandingIntent {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LandingIntentKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LandingIntentData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LandingMadeKind;

impl Contract for LandingMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"landing.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"landing.made\"");
    }
}

deep_contracts::enumeration!(LandingMadeDataStep ["judged" => Ok(Self::Judged), "sent_back" => Ok(Self::SentBack), "held" => Ok(Self::Held), "landed" => Ok(Self::Landed), "stopped" => Ok(Self::Stopped), "joined" => Ok(Self::Joined)]);

deep_contracts::enumeration!(LandingMadeDataOutcome ["PASS" => Ok(Self::Pass), "FAIL" => Ok(Self::Fail), "INVALID" => Ok(Self::Invalid), "BLOCKED" => Ok(Self::Blocked), "INCONCLUSIVE" => Ok(Self::Inconclusive), "none" => Ok(Self::None)]);

deep_contracts::record!(LandingMadeData {
    pub step: LandingMadeDataStep => req;
    pub repo: String => req, RULE_6;
    pub pr: i64 => req, RULE_5;
    pub issue: i64 => req, RULE_5;
    pub head: Option<String> => req, RULE_284;
    pub main: Option<String> => req, RULE_284;
    pub commit: Option<String> => req, RULE_284;
    pub tree: Option<String> => req, RULE_284;
    pub claim: Option<String> => req, RULE_283;
    pub outcome: LandingMadeDataOutcome => req;
    pub files: Vec<String> => req, RULE_13;
    pub open: Vec<String> => req, RULE_13;
} [req claim, req commit, req files, req head, req issue, req main, req open, req outcome, req pr, req repo, req step, req tree]);

deep_contracts::record!(LandingMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LandingMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LandingMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::canvas! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LayerRefusedKind;

impl Contract for LayerRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"layer.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"layer.refused\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct LayerRefusedWriter;

impl Contract for LayerRefusedWriter {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"core\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"core\"");
    }
}

deep_contracts::record!(LayerRefusedData {
    pub doc: String => req, RULE_175;
    pub rev: i64 => req, RULE_4;
    pub layer: String => req, RULE_6;
    pub reason: String => req, RULE_6;
} [req doc, req layer, req reason, req rev]);

deep_contracts::record!(LayerRefused {
    pub v: DocPatchedV => req;
    pub id: String => req, RULE_0;
    pub kind: LayerRefusedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: LayerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LayerRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::canvas! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LayerRowsKind;

impl Contract for LayerRowsKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"layer.rows\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"layer.rows\"");
    }
}

deep_contracts::record!(LayerRowsData {
    pub layer: String => req, RULE_6;
    pub project: String => req, RULE_6;
    pub parent: Option<String> => req, RULE_14;
    pub level: i64 => req, RULE_172;
    pub file: String => req, RULE_100;
} [req file, req layer, req level, req parent, req project]);

deep_contracts::record!(LayerRows {
    pub v: DocPatchedV => req;
    pub id: String => req, RULE_0;
    pub kind: LayerRowsKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: LayerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LayerRowsData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(LearnAppliedEvidenceItem {
    pub at: String => req, RULE_119;
    pub quote: String => req, RULE_6;
} [req at, req quote]);

pub type LearnAppliedEvidence = Vec<LearnAppliedEvidenceItem>;

deep_contracts::record!(LearnAppliedReplayValue {
    pub tasks: i64 => req, RULE_4;
    pub regressions: i64 => req, RULE_4;
} [req regressions, req tasks]);

pub type LearnAppliedReplay = Option<LearnAppliedReplayValue>;

pub type LearnAppliedSupersedes = Option<String>;

#[derive(Debug, Clone, PartialEq)]
pub struct LearnAppliedKind;

impl Contract for LearnAppliedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"learn.applied\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"learn.applied\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct LearnAppliedDataLearnedLayer;

impl Contract for LearnAppliedDataLearnedLayer {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"learned\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"learned\"");
    }
}

deep_contracts::record!(LearnAppliedDataLearned {
    pub layer: LearnAppliedDataLearnedLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req, RULE_80;
    pub scope: String => req, RULE_195;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: String => req, RULE_286;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

#[derive(Debug, Clone, PartialEq)]
pub struct LearnAppliedDataBaseLayer;

impl Contract for LearnAppliedDataBaseLayer {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"base\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"base\"");
    }
}

deep_contracts::record!(LearnAppliedDataBase {
    pub layer: LearnAppliedDataBaseLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req, RULE_80;
    pub scope: String => req, RULE_195;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: String => req, RULE_289;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

#[derive(Debug, Clone, PartialEq)]
pub enum LearnAppliedData {
    Learned(LearnAppliedDataLearned),
    Base(LearnAppliedDataBase),
}

impl Contract for LearnAppliedData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "layer")?.as_str() {
            "\"learned\"" => Ok(Self::Learned(<LearnAppliedDataLearned as Contract>::read(node, at)?)),
            "\"base\"" => Ok(Self::Base(<LearnAppliedDataBase as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/layer")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Learned(inner) => inner.write_json(out),
            Self::Base(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(LearnApplied {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LearnAppliedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AskLaterWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnAppliedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type LearnAppliedV2Evidence = Vec<LearnAppliedEvidenceItem>;

pub type LearnAppliedV2Replay = Option<LearnAppliedReplayValue>;

pub type LearnAppliedV2Supersedes = Option<String>;

deep_contracts::record!(LearnAppliedV2DataLearned {
    pub layer: LearnAppliedDataLearnedLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req, RULE_80;
    pub scope: String => req, RULE_291;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: String => req, RULE_286;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

deep_contracts::record!(LearnAppliedV2DataBase {
    pub layer: LearnAppliedDataBaseLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req, RULE_80;
    pub scope: String => req, RULE_291;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: String => req, RULE_289;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

#[derive(Debug, Clone, PartialEq)]
pub enum LearnAppliedV2Data {
    Learned(LearnAppliedV2DataLearned),
    Base(LearnAppliedV2DataBase),
}

impl Contract for LearnAppliedV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "layer")?.as_str() {
            "\"learned\"" => Ok(Self::Learned(<LearnAppliedV2DataLearned as Contract>::read(node, at)?)),
            "\"base\"" => Ok(Self::Base(<LearnAppliedV2DataBase as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/layer")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Learned(inner) => inner.write_json(out),
            Self::Base(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(LearnAppliedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: LearnAppliedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AskLaterWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnAppliedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type LearnProposedEvidence = Vec<LearnAppliedEvidenceItem>;

pub type LearnProposedReplay = Option<LearnAppliedReplayValue>;

pub type LearnProposedSupersedes = Option<String>;

#[derive(Debug, Clone, PartialEq)]
pub struct LearnProposedKind;

impl Contract for LearnProposedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"learn.proposed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"learn.proposed\"");
    }
}

deep_contracts::record!(LearnProposedDataLearned {
    pub layer: LearnAppliedDataLearnedLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req, RULE_80;
    pub scope: String => req, RULE_195;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: Option<String> => req, RULE_292;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

#[derive(Debug, Clone, PartialEq)]
pub enum LearnProposedData {
    Learned(LearnProposedDataLearned),
    Base(LearnAppliedDataBase),
}

impl Contract for LearnProposedData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "layer")?.as_str() {
            "\"learned\"" => Ok(Self::Learned(<LearnProposedDataLearned as Contract>::read(node, at)?)),
            "\"base\"" => Ok(Self::Base(<LearnAppliedDataBase as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/layer")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Learned(inner) => inner.write_json(out),
            Self::Base(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(LearnProposed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LearnProposedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnProposedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type LearnRolledBackEvidence = Vec<LearnAppliedEvidenceItem>;

pub type LearnRolledBackReplay = Option<LearnAppliedReplayValue>;

pub type LearnRolledBackSupersedes = Option<String>;

#[derive(Debug, Clone, PartialEq)]
pub struct LearnRolledBackKind;

impl Contract for LearnRolledBackKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"learn.rolled_back\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"learn.rolled_back\"");
    }
}

deep_contracts::record!(LearnRolledBackDataLearned {
    pub layer: LearnAppliedDataLearnedLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req;
    pub scope: String => req, RULE_195;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: Option<String> => req, RULE_292;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

deep_contracts::record!(LearnRolledBackDataBase {
    pub layer: LearnAppliedDataBaseLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req;
    pub scope: String => req, RULE_195;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: String => req, RULE_289;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

#[derive(Debug, Clone, PartialEq)]
pub enum LearnRolledBackData {
    Learned(LearnRolledBackDataLearned),
    Base(LearnRolledBackDataBase),
}

impl Contract for LearnRolledBackData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "layer")?.as_str() {
            "\"learned\"" => Ok(Self::Learned(<LearnRolledBackDataLearned as Contract>::read(node, at)?)),
            "\"base\"" => Ok(Self::Base(<LearnRolledBackDataBase as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/layer")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Learned(inner) => inner.write_json(out),
            Self::Base(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(LearnRolledBack {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LearnRolledBackKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnRolledBackData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type LearnRolledBackV2Evidence = Vec<LearnAppliedEvidenceItem>;

pub type LearnRolledBackV2Replay = Option<LearnAppliedReplayValue>;

pub type LearnRolledBackV2Supersedes = Option<String>;

deep_contracts::record!(LearnRolledBackV2DataLearned {
    pub layer: LearnAppliedDataLearnedLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req;
    pub scope: String => req, RULE_291;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: Option<String> => req, RULE_292;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

deep_contracts::record!(LearnRolledBackV2DataBase {
    pub layer: LearnAppliedDataBaseLayer => req;
    pub target: String => req, RULE_6;
    pub diff: String => req, RULE_6;
    pub evidence: Vec<LearnAppliedEvidenceItem> => req;
    pub scope: String => req, RULE_291;
    pub replay: Option<LearnAppliedReplayValue> => req;
    pub applied_by: String => req, RULE_289;
    pub supersedes: Option<String> => req, RULE_287;
} [req applied_by, req diff, req evidence, req layer, req replay, req scope, req supersedes, req target]);

#[derive(Debug, Clone, PartialEq)]
pub enum LearnRolledBackV2Data {
    Learned(LearnRolledBackV2DataLearned),
    Base(LearnRolledBackV2DataBase),
}

impl Contract for LearnRolledBackV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "layer")?.as_str() {
            "\"learned\"" => Ok(Self::Learned(<LearnRolledBackV2DataLearned as Contract>::read(node, at)?)),
            "\"base\"" => Ok(Self::Base(<LearnRolledBackV2DataBase as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/layer")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Learned(inner) => inner.write_json(out),
            Self::Base(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(LearnRolledBackV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: LearnRolledBackKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnRolledBackV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type LearnWidenedEvidence = Vec<LearnAppliedEvidenceItem>;

pub type LearnWidenedReplay = Option<LearnAppliedReplayValue>;

pub type LearnWidenedSupersedes = Option<String>;

#[derive(Debug, Clone, PartialEq)]
pub struct LearnWidenedKind;

impl Contract for LearnWidenedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"learn.widened\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"learn.widened\"");
    }
}

deep_contracts::record!(LearnWidened {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LearnWidenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AskLaterWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnAppliedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LearnCheckMadeKind;

impl Contract for LearnCheckMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"learn_check.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"learn_check.made\"");
    }
}

deep_contracts::record!(LearnCheckMadeData {
    pub change: String => req, RULE_175;
    pub reason: String => req, RULE_6;
} [req change, req reason]);

deep_contracts::record!(LearnCheckMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LearnCheckMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LearnCheckMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LeaseAcquiredKind;

impl Contract for LeaseAcquiredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"lease.acquired\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"lease.acquired\"");
    }
}

deep_contracts::record!(LeaseAcquiredDataResource {
    pub host: String => req, RULE_6;
    pub kind: String => req, RULE_6;
    pub key: String => req, RULE_6;
} [req host, req key, req kind]);

deep_contracts::enumeration!(LeaseAcquiredDataMode ["exclusive" => Ok(Self::Exclusive), "shared" => Ok(Self::Shared)]);

deep_contracts::record!(LeaseAcquiredData {
    pub resource: LeaseAcquiredDataResource => req;
    pub holder: String => req, RULE_294;
    pub mode: LeaseAcquiredDataMode => req;
    pub expires: i64 => req, RULE_4;
} [req expires, req holder, req mode, req resource]);

deep_contracts::record!(LeaseAcquired {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseAcquiredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(LeaseAcquiredV2DataAgent {
    pub pid: i64 => req, RULE_282;
    pub start: String => req, RULE_6;
} [req pid, req start]);

deep_contracts::record!(LeaseAcquiredV2Data {
    pub resource: LeaseAcquiredDataResource => req;
    pub holder: String => req, RULE_294;
    pub mode: LeaseAcquiredDataMode => req;
    pub expires: i64 => req, RULE_4;
    pub run: String => opt, RULE_145;
    pub agent: LeaseAcquiredV2DataAgent => opt;
} [opt agent, req expires, req holder, req mode, req resource, opt run]);

deep_contracts::record!(LeaseAcquiredV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseAcquiredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(LeaseAcquiredV3Data {
    pub resource: LeaseAcquiredDataResource => req;
    pub holder: String => req, RULE_294;
    pub mode: LeaseAcquiredDataMode => req;
    pub expires: i64 => req, RULE_4;
    pub units: i64 => opt, RULE_295;
    pub run: String => opt, RULE_145;
    pub agent: LeaseAcquiredV2DataAgent => opt;
} [opt agent, req expires, req holder, req mode, req resource, opt run, opt units]);

deep_contracts::record!(LeaseAcquiredV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseAcquiredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(LeaseAcquiredV4Data {
    pub resource: LeaseAcquiredDataResource => req;
    pub holder: String => req, RULE_294;
    pub mode: LeaseAcquiredDataMode => req;
    pub expires: i64 => req, RULE_4;
    pub units: i64 => opt, RULE_295;
    pub run: String => opt, RULE_145;
    pub agent: LeaseAcquiredV2DataAgent => opt;
    pub asked: i64 => opt, RULE_4;
} [opt agent, opt asked, req expires, req holder, req mode, req resource, opt run, opt units]);

deep_contracts::record!(LeaseAcquiredV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseAcquiredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LeaseDeniedKind;

impl Contract for LeaseDeniedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"lease.denied\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"lease.denied\"");
    }
}

deep_contracts::record!(LeaseDenied {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseDeniedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(LeaseKind {
    pub name: String => req, RULE_265;
    pub r#match: String => req "match", RULE_297;
    pub cap: i64 => req, RULE_298;
    pub cooldown: i64 => req, RULE_4;
    pub cost: f64 => req, RULE_63;
} [req cap, req cooldown, req cost, req r#match "match", req name]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LeaseReleasedKind;

impl Contract for LeaseReleasedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"lease.released\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"lease.released\"");
    }
}

deep_contracts::record!(LeaseReleased {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseReleasedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(LeaseReleasedV2Data {
    pub resource: LeaseAcquiredDataResource => req;
    pub holder: String => req, RULE_294;
    pub mode: LeaseAcquiredDataMode => req;
    pub expires: i64 => req, RULE_4;
    pub proof: Vec<String> => req, RULE_299;
} [req expires, req holder, req mode, req proof, req resource]);

deep_contracts::record!(LeaseReleasedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseReleasedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseReleasedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct LeaseStaleKind;

impl Contract for LeaseStaleKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"lease.stale\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"lease.stale\"");
    }
}

deep_contracts::record!(LeaseStale {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: LeaseStaleKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct MachineSleptKind;

impl Contract for MachineSleptKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"machine.slept\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"machine.slept\"");
    }
}

deep_contracts::record!(MachineSleptData {
    pub from: i64 => req, RULE_4;
    pub to: i64 => req, RULE_4;
    pub slept_ms: i64 => req, RULE_4;
} [req from, req slept_ms, req to]);

deep_contracts::record!(MachineSlept {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: MachineSleptKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: MachineSleptData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
deep_contracts::enumeration!(McpHandshakeProtocolVersion ["2025-06-18" => Ok(Self::V20250618), "2025-11-25" => Ok(Self::V20251125)]);

deep_contracts::record!(McpHandshake {
    pub protocolVersion: McpHandshakeProtocolVersion => req;
} [req protocolVersion]);
} {}}

deep_contracts::hook! {{
deep_contracts::enumeration!(McpMetaProtocolVersion ["2026-07-28" => Ok(Self::V20260728)]);

deep_contracts::record!(McpMeta {
    pub protocolVersion: McpMetaProtocolVersion => req;
} [req protocolVersion]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct McpRemoteCalledKind;

impl Contract for McpRemoteCalledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"mcp.remote_called\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"mcp.remote_called\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct McpRemoteCalledWriter;

impl Contract for McpRemoteCalledWriter {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"core\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"core\"");
    }
}

deep_contracts::enumeration!(McpRemoteCalledDataScope ["read_only" => Ok(Self::ReadOnly), "propose" => Ok(Self::Propose), "work_run" => Ok(Self::WorkRun)]);

deep_contracts::enumeration!(McpRemoteCalledDataOutcome ["accepted" => Ok(Self::Accepted), "refused" => Ok(Self::Refused)]);

deep_contracts::record!(McpRemoteCalledData {
    pub token_id: String => req, RULE_0;
    pub scope: McpRemoteCalledDataScope => req;
    pub method: String => req, RULE_6;
    pub tool: Option<String> => req, RULE_14;
    pub outcome: McpRemoteCalledDataOutcome => req;
    pub code: Option<String> => req, RULE_14;
} [req code, req method, req outcome, req scope, req token_id, req tool]);

deep_contracts::record!(McpRemoteCalled {
    pub v: HookAckV2V => req;
    pub id: String => req, RULE_0;
    pub kind: McpRemoteCalledKind => req;
    pub writer: McpRemoteCalledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: McpRemoteCalledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct McpToolsListedKind;

impl Contract for McpToolsListedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"mcp.tools_listed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"mcp.tools_listed\"");
    }
}

deep_contracts::enumeration!(McpToolsListedDataScope ["user" => Ok(Self::User), "local" => Ok(Self::Local), "project" => Ok(Self::Project)]);

deep_contracts::record!(McpToolsListedDataToolsItem {
    pub name: String => req, RULE_6;
    pub digest: String => req, RULE_100;
    pub hints: deep_contracts::Value => req;
} [req digest, req hints, req name]);

deep_contracts::record!(McpToolsListedDataHeld {
    pub ask: String => req, RULE_116;
    pub tools: Vec<String> => req, RULE_121;
} [req ask, req tools]);

deep_contracts::record!(McpToolsListedData {
    pub server: String => req, RULE_6;
    pub scope: McpToolsListedDataScope => req;
    pub version: Option<String> => req, RULE_14;
    pub tools: Vec<McpToolsListedDataToolsItem> => req, RULE_102;
    pub held: McpToolsListedDataHeld => opt;
} [opt held, req scope, req server, req tools, req version]);

deep_contracts::record!(McpToolsListed {
    pub v: HookAckV2V => req;
    pub id: String => req, RULE_0;
    pub kind: McpToolsListedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: McpRemoteCalledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: McpToolsListedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct McpToolsListedV2V;

impl Contract for McpToolsListedV2V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "2").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("2");
    }
}

deep_contracts::record!(McpToolsListedV2DataLimitResult {
    pub chars: i64 => opt, RULE_5;
    pub tokens: i64 => opt, RULE_5;
    pub bytes: i64 => opt, RULE_5;
} [opt bytes, opt chars, opt tokens]);

deep_contracts::record!(McpToolsListedV2DataLimit {
    pub client: Option<String> => req, RULE_16;
    pub client_version: Option<String> => req, RULE_16;
    pub from: String => req, RULE_6;
    pub result: McpToolsListedV2DataLimitResult => req;
    pub error: McpToolsListedV2DataLimitResult => req;
    pub cap: McpToolsListedV2DataLimitResult => req;
    pub error_cap: McpToolsListedV2DataLimitResult => req;
} [req cap, req client, req client_version, req error, req error_cap, req from, req result]);

deep_contracts::record!(McpToolsListedV2Data {
    pub server: String => req, RULE_6;
    pub scope: McpToolsListedDataScope => req;
    pub version: Option<String> => req, RULE_14;
    pub tools: Vec<McpToolsListedDataToolsItem> => req, RULE_102;
    pub held: McpToolsListedDataHeld => opt;
    pub limit: McpToolsListedV2DataLimit => opt;
} [opt held, opt limit, req scope, req server, req tools, req version]);

deep_contracts::record!(McpToolsListedV2 {
    pub v: McpToolsListedV2V => req;
    pub id: String => req, RULE_0;
    pub kind: McpToolsListedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: McpRemoteCalledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: McpToolsListedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct McpToolsListedV3V;

impl Contract for McpToolsListedV3V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "3").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("3");
    }
}

deep_contracts::record!(McpToolsListedV3Data {
    pub server: String => req, RULE_6;
    pub scope: McpToolsListedDataScope => req;
    pub version: Option<String> => req, RULE_14;
    pub tools: Vec<McpToolsListedDataToolsItem> => req, RULE_102;
    pub held: McpToolsListedDataHeld => opt;
    pub limit: McpToolsListedV2DataLimit => opt;
    pub handshake: bool => req;
} [req handshake, opt held, opt limit, req scope, req server, req tools, req version]);

deep_contracts::record!(McpToolsListedV3 {
    pub v: McpToolsListedV3V => req;
    pub id: String => req, RULE_0;
    pub kind: McpToolsListedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: McpRemoteCalledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: McpToolsListedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct McpToolsListedV4V;

impl Contract for McpToolsListedV4V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "4").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("4");
    }
}

deep_contracts::enumeration!(McpToolsListedV4DataScope ["user" => Ok(Self::User), "local" => Ok(Self::Local), "project" => Ok(Self::Project), "codex" => Ok(Self::Codex), "pi" => Ok(Self::Pi)]);

deep_contracts::record!(McpToolsListedV4DataToolsItem {
    pub name: String => req, RULE_6;
    pub digest: String => req, RULE_100;
    pub hints: deep_contracts::Value => req;
    pub tool: String => req, RULE_100;
} [req digest, req hints, req name, req tool]);

deep_contracts::record!(McpToolsListedV4Data {
    pub server: String => req, RULE_6;
    pub scope: McpToolsListedV4DataScope => req;
    pub version: Option<String> => req, RULE_14;
    pub tools: Vec<McpToolsListedV4DataToolsItem> => req, RULE_102;
    pub instructions: Option<String> => req, RULE_110;
    pub unread: String => opt, RULE_6;
    pub held: McpToolsListedDataHeld => opt;
    pub limit: McpToolsListedV2DataLimit => opt;
    pub handshake: bool => opt;
} [opt handshake, opt held, req instructions, opt limit, req scope, req server, req tools, opt unread, req version]);

deep_contracts::record!(McpToolsListedV4 {
    pub v: McpToolsListedV4V => req;
    pub id: String => req, RULE_0;
    pub kind: McpToolsListedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: McpRemoteCalledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: McpToolsListedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hook! {{
#[derive(Debug, Clone, PartialEq)]
pub struct McpToolsListedV5V;

impl Contract for McpToolsListedV5V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "5").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("5");
    }
}

deep_contracts::enumeration!(McpToolsListedV5DataScope ["user" => Ok(Self::User), "local" => Ok(Self::Local), "project" => Ok(Self::Project), "codex" => Ok(Self::Codex), "pi" => Ok(Self::Pi), "plugin" => Ok(Self::Plugin)]);

deep_contracts::record!(McpToolsListedV5Data {
    pub server: String => req, RULE_6;
    pub scope: McpToolsListedV5DataScope => req;
    pub version: Option<String> => req, RULE_14;
    pub tools: Vec<McpToolsListedV4DataToolsItem> => req, RULE_102;
    pub instructions: Option<String> => req, RULE_110;
    pub unread: String => opt, RULE_6;
    pub held: McpToolsListedDataHeld => opt;
    pub limit: McpToolsListedV2DataLimit => opt;
    pub handshake: bool => opt;
} [opt handshake, opt held, req instructions, opt limit, req scope, req server, req tools, opt unread, req version]);

deep_contracts::record!(McpToolsListedV5 {
    pub v: McpToolsListedV5V => req;
    pub id: String => req, RULE_0;
    pub kind: McpToolsListedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: McpRemoteCalledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: McpToolsListedV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct MergeDryRunKind;

impl Contract for MergeDryRunKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"merge.dry_run\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"merge.dry_run\"");
    }
}

deep_contracts::record!(MergeDryRunData {
    pub a: String => req, RULE_6;
    pub b: String => req, RULE_6;
    pub conflicts: Vec<String> => req, RULE_13;
} [req a, req b, req conflicts]);

deep_contracts::record!(MergeDryRun {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: MergeDryRunKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: MergeDryRunData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ModelCallKind;

impl Contract for ModelCallKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"model.call\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"model.call\"");
    }
}

deep_contracts::enumeration!(ModelCallDataOutcome ["retry" => Ok(Self::Retry), "reply" => Ok(Self::Reply)]);

deep_contracts::record!(ModelCallData {
    pub outcome: ModelCallDataOutcome => req;
    pub attempt: i64 => opt, RULE_300;
    pub max: i64 => opt, RULE_300;
    pub cause: AdapterFactsV12RetryCause => opt;
    pub at: i64 => req, RULE_4;
    pub record: String => req, RULE_6;
} [req at, opt attempt, opt cause, opt max, req outcome, req record]);

deep_contracts::record!(ModelCall {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ModelCallKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ModelCallData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct MoveRefusedKind;

impl Contract for MoveRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"move.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"move.refused\"");
    }
}

deep_contracts::record!(MoveRefusedData {
    pub object: String => req, RULE_6;
    pub table: String => req, RULE_302;
    pub state: String => req, RULE_6;
    pub event: String => req, RULE_6;
    pub event_id: String => req, RULE_0;
    pub guard: String => opt, RULE_6;
} [req event, req event_id, opt guard, req object, req state, req table]);

deep_contracts::record!(MoveRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: MoveRefusedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: MoveRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct NoteClosedKind;

impl Contract for NoteClosedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"note.closed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"note.closed\"");
    }
}

deep_contracts::enumeration!(NoteClosedWriter ["core" => Ok(Self::Core), "app" => Ok(Self::App)]);

deep_contracts::enumeration!(NoteClosedDataBy ["you" => Ok(Self::You), "check" => Ok(Self::Check)]);

deep_contracts::record!(NoteClosedData {
    pub note: String => req, RULE_0;
    pub by: NoteClosedDataBy => req;
    pub rev: i64 => req, RULE_4;
    pub run: Option<String> => req, RULE_278;
} [req by, req note, req rev, req run]);

deep_contracts::record!(NoteClosed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: NoteClosedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: NoteClosedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: NoteClosedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct NoteOpenedKind;

impl Contract for NoteOpenedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"note.opened\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"note.opened\"");
    }
}

deep_contracts::enumeration!(NoteOpenedWriter ["app" => Ok(Self::App)]);

deep_contracts::record!(NoteOpenedDataRegion {
    pub x: f64 => req, RULE_4;
    pub y: f64 => req, RULE_4;
    pub w: f64 => req, RULE_4;
    pub h: f64 => req, RULE_4;
} [req h, req w, req x, req y]);

deep_contracts::record!(NoteOpenedData {
    pub note: String => req, RULE_0;
    pub doc: String => req, RULE_175;
    pub item: String => req, RULE_304;
    pub rev: i64 => req, RULE_4;
    pub t: String => opt, RULE_306;
    pub region: NoteOpenedDataRegion => req;
    pub text: String => req, RULE_6;
} [req doc, req item, req note, req region, req rev, opt t, req text]);

deep_contracts::record!(NoteOpened {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: NoteOpenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: NoteOpenedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: NoteOpenedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct NoticeDeliveredKind;

impl Contract for NoticeDeliveredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"notice.delivered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"notice.delivered\"");
    }
}

deep_contracts::enumeration!(NoticeDeliveredDataType ["interface" => Ok(Self::Interface), "dependency" => Ok(Self::Dependency), "behavior" => Ok(Self::Behavior), "test" => Ok(Self::Test), "configuration" => Ok(Self::Configuration)]);

deep_contracts::enumeration!(NoticeDeliveredDataVia ["SessionStart" => Ok(Self::SessionStart), "UserPromptSubmit" => Ok(Self::UserPromptSubmit), "PreToolUse" => Ok(Self::PreToolUse), "PostToolUse" => Ok(Self::PostToolUse), "waiter" => Ok(Self::Waiter)]);

deep_contracts::record!(NoticeDeliveredData {
    pub notice: String => req, RULE_308;
    pub r#type: NoticeDeliveredDataType => req "type";
    pub source: Option<String> => req, RULE_309;
    pub target: String => req, RULE_129;
    pub files: Vec<String> => req, RULE_13;
    pub pr: Option<i64> => req, RULE_94;
    pub key: String => req, RULE_6;
    pub version: String => req, RULE_6;
    pub via: NoticeDeliveredDataVia => req;
    pub text: String => req, RULE_6;
} [req files, req key, req notice, req pr, req source, req target, req text, req r#type "type", req version, req via]);

deep_contracts::record!(NoticeDelivered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: NoticeDeliveredKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: NoticeDeliveredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(NoticeDeliveredV2DataType ["interface" => Ok(Self::Interface), "dependency" => Ok(Self::Dependency), "behavior" => Ok(Self::Behavior), "test" => Ok(Self::Test), "configuration" => Ok(Self::Configuration), "repeat" => Ok(Self::Repeat)]);

deep_contracts::enumeration!(NoticeDeliveredV2DataVia ["SessionStart" => Ok(Self::SessionStart), "UserPromptSubmit" => Ok(Self::UserPromptSubmit), "PreToolUse" => Ok(Self::PreToolUse), "PostToolUse" => Ok(Self::PostToolUse), "waiter" => Ok(Self::Waiter), "PostToolUseFailure" => Ok(Self::PostToolUseFailure)]);

deep_contracts::record!(NoticeDeliveredV2Data {
    pub notice: String => req, RULE_308;
    pub r#type: NoticeDeliveredV2DataType => req "type";
    pub source: Option<String> => req, RULE_309;
    pub target: String => req, RULE_129;
    pub files: Vec<String> => req, RULE_13;
    pub pr: Option<i64> => req, RULE_94;
    pub key: String => req, RULE_6;
    pub version: String => req, RULE_6;
    pub via: NoticeDeliveredV2DataVia => req;
    pub text: String => req, RULE_6;
} [req files, req key, req notice, req pr, req source, req target, req text, req r#type "type", req version, req via]);

deep_contracts::record!(NoticeDeliveredV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: NoticeDeliveredKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: NoticeDeliveredV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct NoticeSentKind;

impl Contract for NoticeSentKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"notice.sent\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"notice.sent\"");
    }
}

deep_contracts::record!(NoticeSentData {
    pub notice: String => req, RULE_308;
    pub cites: Vec<String> => req, RULE_120;
} [req cites, req notice]);

deep_contracts::record!(NoticeSent {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: NoticeSentKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_199;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: NoticeSentData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct NoticeSubscribedKind;

impl Contract for NoticeSubscribedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"notice.subscribed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"notice.subscribed\"");
    }
}

deep_contracts::record!(NoticeSubscribedData {
    pub notice_kind: String => req, RULE_6;
    pub key: String => req, RULE_6;
    pub by: String => req, RULE_6;
} [req by, req key, req notice_kind]);

deep_contracts::record!(NoticeSubscribed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: NoticeSubscribedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: NoticeSubscribedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct OpenItemClosedKind;

impl Contract for OpenItemClosedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"open_item.closed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"open_item.closed\"");
    }
}

deep_contracts::record!(OpenItemClosedData {
    pub task_ref: String => req, RULE_124;
    pub text: String => req, RULE_6;
} [req task_ref, req text]);

deep_contracts::record!(OpenItemClosed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: OpenItemClosedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: OpenItemClosedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(OpenItemClosedV2Data {
    pub task_ref: String => req, RULE_124;
    pub text: String => req, RULE_6;
    pub item: String => req, RULE_100;
    pub by: String => req, RULE_6;
} [req by, req item, req task_ref, req text]);

deep_contracts::record!(OpenItemClosedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: OpenItemClosedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: OpenItemClosedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct OpenItemOpenedKind;

impl Contract for OpenItemOpenedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"open_item.opened\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"open_item.opened\"");
    }
}

deep_contracts::record!(OpenItemOpened {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: OpenItemOpenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: OpenItemClosedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(OpenItemOpenedV2DataFrom ["agent" => Ok(Self::Agent), "section" => Ok(Self::Section), "bug" => Ok(Self::Bug), "issue" => Ok(Self::Issue), "limit" => Ok(Self::Limit), "placeholder" => Ok(Self::Placeholder), "task" => Ok(Self::Task), "review_thread" => Ok(Self::ReviewThread)]);

deep_contracts::record!(OpenItemOpenedV2Data {
    pub task_ref: String => req, RULE_124;
    pub text: String => req, RULE_6;
    pub item: String => req, RULE_100;
    pub from: OpenItemOpenedV2DataFrom => req;
    pub resolved_by: String => opt, RULE_6;
} [req from, req item, opt resolved_by, req task_ref, req text]);

deep_contracts::record!(OpenItemOpenedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: OpenItemOpenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: OpenItemOpenedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(OpenItemOpenedV3DataFrom ["agent" => Ok(Self::Agent), "section" => Ok(Self::Section), "bug" => Ok(Self::Bug), "issue" => Ok(Self::Issue), "limit" => Ok(Self::Limit), "placeholder" => Ok(Self::Placeholder), "task" => Ok(Self::Task), "review_thread" => Ok(Self::ReviewThread), "verdict" => Ok(Self::Verdict)]);

deep_contracts::record!(OpenItemOpenedV3Data {
    pub task_ref: String => req, RULE_124;
    pub text: String => req, RULE_6;
    pub item: String => req, RULE_100;
    pub from: OpenItemOpenedV3DataFrom => req;
    pub resolved_by: String => opt, RULE_6;
} [req from, req item, opt resolved_by, req task_ref, req text]);

deep_contracts::record!(OpenItemOpenedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: OpenItemOpenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: OpenItemOpenedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(OpenItemOpenedV4Data {
    pub task_ref: String => req, RULE_124;
    pub text: String => req, RULE_6;
    pub item: String => req, RULE_100;
    pub from: OpenItemOpenedV3DataFrom => req;
    pub resolved_by: String => opt, RULE_6;
    pub replaces: String => opt, RULE_0;
} [req from, req item, opt replaces, opt resolved_by, req task_ref, req text]);

deep_contracts::record!(OpenItemOpenedV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: OpenItemOpenedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: OpenItemOpenedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PackRefusedKind;

impl Contract for PackRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"pack.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"pack.refused\"");
    }
}

deep_contracts::record!(PackRefusedData {
    pub folder: String => req, RULE_6;
    pub digest: String => req, RULE_100;
    pub why: String => req, RULE_6;
} [req digest, req folder, req why]);

deep_contracts::record!(PackRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PackRefusedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PackRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(PackageEnvelope {
    pub id: String => req, RULE_221;
    pub version: String => req, RULE_232;
    pub digest: String => req, RULE_216;
    pub publisher_key: String => opt, RULE_6;
} [req digest, req id, opt publisher_key, req version]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(PackageSignature {
    pub signature: String => req, RULE_311;
} [req signature]);
} {}}

deep_contracts::app! {{
deep_contracts::enumeration!(PermissionAnswerDecision ["allow" => Ok(Self::Allow), "deny" => Ok(Self::Deny), "cancel" => Ok(Self::Cancel)]);

deep_contracts::enumeration!(PermissionAnswerFor ["call" => Ok(Self::Call), "session" => Ok(Self::Session)]);

deep_contracts::record!(PermissionAnswer {
    pub decision: PermissionAnswerDecision => req;
    pub r#for: PermissionAnswerFor => req "for";
    pub input: deep_contracts::Value => opt;
} [req decision, req r#for "for", opt input]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PermissionRequestKind;

impl Contract for PermissionRequestKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"permission.request\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"permission.request\"");
    }
}

deep_contracts::enumeration!(PermissionRequestDataKind ["tool" => Ok(Self::Tool), "plan" => Ok(Self::Plan), "question" => Ok(Self::Question), "mode" => Ok(Self::Mode)]);

deep_contracts::record!(PermissionRequestData {
    pub kind: PermissionRequestDataKind => req;
    pub tool: String => opt, RULE_6;
    pub command: Option<String> => opt, RULE_16;
    pub paths: Vec<String> => opt, RULE_13;
} [opt command, req kind, opt paths, opt tool]);

deep_contracts::record!(PermissionRequest {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: PermissionRequestKind => req;
    pub subject: String => req, RULE_91;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PermissionRequestData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PlanProposedKind;

impl Contract for PlanProposedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"plan.proposed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"plan.proposed\"");
    }
}

deep_contracts::record!(PlanProposedData {
    pub ask: String => req, RULE_116;
    pub steps: Vec<ChannelDeliveredDataItemPlanStepsItem> => req;
    pub diff: String => req, RULE_100;
    pub hash: String => req, RULE_100;
} [req ask, req diff, req hash, req steps]);

deep_contracts::record!(PlanProposed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PlanProposedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PlanProposedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(PlanProposedV2DataStepsItemTargetsItemKind ["address" => Ok(Self::Address), "host" => Ok(Self::Host), "remote" => Ok(Self::Remote), "repo" => Ok(Self::Repo), "channel" => Ok(Self::Channel), "payee" => Ok(Self::Payee)]);

deep_contracts::record!(PlanProposedV2DataStepsItemTargetsItem {
    pub kind: PlanProposedV2DataStepsItemTargetsItemKind => req;
    pub r#ref: String => req "ref", RULE_6;
} [req kind, req r#ref "ref"]);

deep_contracts::record!(PlanProposedV2DataStepsItem {
    pub does: String => req, RULE_6;
    pub changes: Vec<String> => req, RULE_13;
    pub undo: String => req, RULE_6;
    pub public: bool => req;
    pub cost: f64 => req, RULE_4;
    pub targets: Vec<PlanProposedV2DataStepsItemTargetsItem> => opt;
} [req changes, req cost, req does, req public, opt targets, req undo]);

deep_contracts::enumeration!(PlanProposedV2DataTargetsItemOrigin ["you" => Ok(Self::You), "decision" => Ok(Self::Decision), "repo" => Ok(Self::Repo), "read" => Ok(Self::Read), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(PlanProposedV2DataTargetsItem {
    pub step: i64 => req, RULE_4;
    pub kind: PlanProposedV2DataStepsItemTargetsItemKind => req;
    pub r#ref: String => req "ref", RULE_6;
    pub origin: PlanProposedV2DataTargetsItemOrigin => req;
    pub first: Option<String> => req, RULE_16;
    pub warning: Option<String> => req, RULE_16;
    pub rule: Option<String> => req, RULE_16;
} [req first, req kind, req origin, req r#ref "ref", req rule, req step, req warning]);

deep_contracts::record!(PlanProposedV2Data {
    pub ask: String => req, RULE_116;
    pub steps: Vec<PlanProposedV2DataStepsItem> => req;
    pub diff: String => req, RULE_100;
    pub hash: String => req, RULE_100;
    pub targets: Vec<PlanProposedV2DataTargetsItem> => req;
} [req ask, req diff, req hash, req steps, req targets]);

deep_contracts::record!(PlanProposedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: PlanProposedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PlanProposedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PrMergedKind;

impl Contract for PrMergedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"pr.merged\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"pr.merged\"");
    }
}

deep_contracts::record!(PrMergedData {
    pub pr: i64 => req, RULE_4;
    pub merge_sha: String => req, RULE_112;
} [req merge_sha, req pr]);

deep_contracts::record!(PrMerged {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PrMergedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PrMergedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ProcessEndedKind;

impl Contract for ProcessEndedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"process.ended\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"process.ended\"");
    }
}

deep_contracts::record!(ProcessEndedData {
    pub run: String => req, RULE_145;
    pub pid: i64 => req, RULE_282;
} [req pid, req run]);

deep_contracts::record!(ProcessEnded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ProcessEndedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ProcessEndedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ProcessEndedV2DataUsed {
    pub memory_peak_mb: Option<i64> => req, RULE_94;
    pub cpu_s: Option<f64> => req, RULE_94;
} [req cpu_s, req memory_peak_mb]);

deep_contracts::record!(ProcessEndedV2Data {
    pub run: String => req, RULE_145;
    pub pid: i64 => req, RULE_282;
    pub used: ProcessEndedV2DataUsed => opt;
} [req pid, req run, opt used]);

deep_contracts::record!(ProcessEndedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: ProcessEndedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ProcessEndedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ProcessStartingKind;

impl Contract for ProcessStartingKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"process.starting\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"process.starting\"");
    }
}

deep_contracts::record!(ProcessStartingData {
    pub run: String => req, RULE_145;
    pub cwd: String => req, RULE_6;
} [req cwd, req run]);

deep_contracts::record!(ProcessStarting {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ProcessStartingKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ProcessStartingData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ProcessTrackedKind;

impl Contract for ProcessTrackedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"process.tracked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"process.tracked\"");
    }
}

deep_contracts::record!(ProcessTrackedData {
    pub run: String => req, RULE_145;
    pub pid: i64 => req, RULE_282;
    pub start: String => req, RULE_6;
    pub pgid: i64 => req, RULE_282;
    pub cwd: String => req, RULE_6;
    pub token: Option<String> => req, RULE_110;
} [req cwd, req pgid, req pid, req run, req start, req token]);

deep_contracts::record!(ProcessTracked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ProcessTrackedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ProcessTrackedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ProductBuiltKind;

impl Contract for ProductBuiltKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"product.built\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"product.built\"");
    }
}

deep_contracts::record!(ProductBuiltData {
    pub product: String => req, RULE_6;
    pub path: String => req, RULE_6;
    pub key: String => req, RULE_6;
    pub commit: String => req, RULE_6;
    pub bytes: i64 => req, RULE_4;
    pub store_bytes: i64 => req, RULE_4;
} [req bytes, req commit, req key, req path, req product, req store_bytes]);

deep_contracts::record!(ProductBuilt {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ProductBuiltKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ProductBuiltData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PromiseBlockedKind;

impl Contract for PromiseBlockedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"promise.blocked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"promise.blocked\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PromiseBlockedDataStatus;

impl Contract for PromiseBlockedDataStatus {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"BLOCKED\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"BLOCKED\"");
    }
}

deep_contracts::enumeration!(PromiseBlockedDataCause ["set_again" => Ok(Self::SetAgain), "past_end" => Ok(Self::PastEnd)]);

deep_contracts::enumeration!(PromiseBlockedDataOwner ["service" => Ok(Self::Service), "you" => Ok(Self::You)]);

deep_contracts::record!(PromiseBlockedData {
    pub promise: String => req, RULE_0;
    pub status: PromiseBlockedDataStatus => req;
    pub quote: String => req, RULE_6;
    pub cause: PromiseBlockedDataCause => req;
    pub owner: PromiseBlockedDataOwner => req;
    pub ask: Option<String> => req, RULE_16;
} [req ask, req cause, req owner, req promise, req quote, req status]);

deep_contracts::record!(PromiseBlocked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PromiseBlockedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PromiseBlockedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PromiseDueKind;

impl Contract for PromiseDueKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"promise.due\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"promise.due\"");
    }
}

deep_contracts::enumeration!(PromiseDueDataRoute ["wake" => Ok(Self::Wake), "next_hook" => Ok(Self::NextHook)]);

deep_contracts::record!(PromiseDueData {
    pub promise: String => req, RULE_0;
    pub due: i64 => req, RULE_4;
    pub route: PromiseDueDataRoute => req;
} [req due, req promise, req route]);

deep_contracts::record!(PromiseDue {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PromiseDueKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PromiseDueData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PromiseSetKind;

impl Contract for PromiseSetKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"promise.set\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"promise.set\"");
    }
}

deep_contracts::record!(PromiseSetData {
    pub promise: String => req, RULE_0;
    pub quote: String => req, RULE_6;
    pub due: i64 => req, RULE_4;
    pub times_set: i64 => req, RULE_300;
    pub end: i64 => req, RULE_4;
} [req due, req end, req promise, req quote, req times_set]);

deep_contracts::record!(PromiseSet {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PromiseSetKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PromiseSetData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PromiseWokenKind;

impl Contract for PromiseWokenKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"promise.woken\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"promise.woken\"");
    }
}

deep_contracts::enumeration!(PromiseWokenDataVia ["waiter" => Ok(Self::Waiter), "next_prompt" => Ok(Self::NextPrompt), "stop_hold" => Ok(Self::StopHold)]);

deep_contracts::record!(PromiseWokenData {
    pub promise: String => req, RULE_0;
    pub via: PromiseWokenDataVia => req;
} [req promise, req via]);

deep_contracts::record!(PromiseWoken {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PromiseWokenKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PromiseWokenData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(PushRecord {
    pub commit: String => req, RULE_312;
    pub pusher: Option<String> => req, RULE_16;
} [req commit, req pusher]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct PushesReadKind;

impl Contract for PushesReadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"pushes.read\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"pushes.read\"");
    }
}

deep_contracts::record!(PushesReadDataPushesItemCommitsItem {
    pub commit: String => req, RULE_112;
    pub tree: String => req, RULE_112;
    pub reverts: String => opt, RULE_112;
} [req commit, opt reverts, req tree]);

deep_contracts::record!(PushesReadDataPushesItem {
    pub id: i64 => req, RULE_4;
    pub at: i64 => req, RULE_4;
    pub pusher: Option<String> => req, RULE_16;
    pub commits: Option<Vec<PushesReadDataPushesItemCommitsItem>> => req;
} [req at, req commits, req id, req pusher]);

deep_contracts::record!(PushesReadDataSnapshotsItem {
    pub commit: String => req, RULE_112;
    pub tree: String => req, RULE_112;
} [req commit, req tree]);

deep_contracts::record!(PushesReadData {
    pub repo: String => req, RULE_6;
    pub r#ref: String => req "ref", RULE_6;
    pub as_of: i64 => req, RULE_4;
    pub pushes: Vec<PushesReadDataPushesItem> => req;
    pub snapshots: Vec<PushesReadDataSnapshotsItem> => req;
} [req as_of, req pushes, req r#ref "ref", req repo, req snapshots]);

deep_contracts::record!(PushesRead {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: PushesReadKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: PushesReadData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct QuestionProceededKind;

impl Contract for QuestionProceededKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"question.proceeded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"question.proceeded\"");
    }
}

deep_contracts::record!(QuestionProceededData {
    pub question: String => req, RULE_6;
    pub rule: String => req, RULE_6;
} [req question, req rule]);

deep_contracts::record!(QuestionProceeded {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: QuestionProceededKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: QuestionProceededData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct QuoteCheckedKind;

impl Contract for QuoteCheckedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"quote.checked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"quote.checked\"");
    }
}

deep_contracts::enumeration!(QuoteCheckedDataResult ["asked" => Ok(Self::Asked), "found" => Ok(Self::Found), "missing" => Ok(Self::Missing)]);

deep_contracts::record!(QuoteCheckedData {
    pub change: String => req, RULE_175;
    pub handle: String => req, RULE_314;
    pub result: QuoteCheckedDataResult => req;
    pub machine: String => req, RULE_100;
} [req change, req handle, req machine, req result]);

deep_contracts::record!(QuoteChecked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: QuoteCheckedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: QuoteCheckedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RaceStartedKind;

impl Contract for RaceStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"race.started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"race.started\"");
    }
}

deep_contracts::record!(RaceStartedData {
    pub issue: i64 => req, RULE_5;
} [req issue]);

deep_contracts::record!(RaceStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RaceStartedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RaceStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ReadingAnswerFindingsItemCitesItem {
    pub at: String => req, RULE_6;
    pub quote: String => req, RULE_15;
} [req at, req quote]);

deep_contracts::record!(ReadingAnswerFindingsItem {
    pub text: String => req, RULE_6;
    pub cites: Vec<ReadingAnswerFindingsItemCitesItem> => req, RULE_56;
} [req cites, req text]);

deep_contracts::record!(ReadingAnswer {
    pub findings: Vec<ReadingAnswerFindingsItem> => req, RULE_315;
} [req findings]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReadingBatchKind;

impl Contract for ReadingBatchKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"reading.batch\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"reading.batch\"");
    }
}

deep_contracts::record!(ReadingBatchData {
    pub source: String => req, RULE_6;
    pub as_of: i64 => req, RULE_4;
    pub file: String => req, RULE_100;
} [req as_of, req file, req source]);

deep_contracts::record!(ReadingBatch {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReadingBatchKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReadingBatchData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReadingDroppedKind;

impl Contract for ReadingDroppedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"reading.dropped\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"reading.dropped\"");
    }
}

deep_contracts::record!(ReadingDroppedData {
    pub reading: String => req, RULE_317;
    pub at: String => req, RULE_6;
    pub quote: String => req, RULE_15;
    pub reason: String => req, RULE_6;
} [req at, req quote, req reading, req reason]);

deep_contracts::record!(ReadingDropped {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReadingDroppedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReadingDroppedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReadingFinishedKind;

impl Contract for ReadingFinishedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"reading.finished\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"reading.finished\"");
    }
}

deep_contracts::enumeration!(ReadingFinishedDataKind ["install" => Ok(Self::Install), "replay" => Ok(Self::Replay), "premise" => Ok(Self::Premise), "summary" => Ok(Self::Summary)]);

deep_contracts::record!(ReadingFinishedDataPlan {
    pub five_hour_pct: f64 => req, RULE_318;
} [req five_hour_pct]);

deep_contracts::record!(ReadingFinishedDataModels {
    pub r#final: String => req "final", RULE_6;
    pub subreads: Vec<String> => req, RULE_54;
} [req r#final "final", req subreads]);

deep_contracts::record!(ReadingFinishedData {
    pub reading: String => req, RULE_317;
    pub kind: ReadingFinishedDataKind => req;
    pub runs: Vec<String> => req, RULE_54;
    pub state: String => req, RULE_6;
    pub findings: i64 => req, RULE_4;
    pub dropped: i64 => req, RULE_4;
    pub undelivered: i64 => req, RULE_4;
    pub plan: Option<ReadingFinishedDataPlan> => req;
    pub models: ReadingFinishedDataModels => req;
    pub written: i64 => req, RULE_4;
    pub invalid: String => opt, RULE_6;
} [req dropped, req findings, opt invalid, req kind, req models, req plan, req reading, req runs, req state, req undelivered, req written]);

deep_contracts::record!(ReadingFinished {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReadingFinishedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReadingFinishedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReadingRecordedKind;

impl Contract for ReadingRecordedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"reading.recorded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"reading.recorded\"");
    }
}

deep_contracts::record!(ReadingRecordedData {
    pub reading: String => req, RULE_320;
    pub value: f64 => req;
    pub unit: String => req, RULE_6;
    pub as_of: i64 => req, RULE_4;
    pub source: String => req, RULE_6;
    pub n: i64 => req, RULE_4;
    pub outside: bool => req;
} [req as_of, req n, req outside, req reading, req source, req unit, req value]);

deep_contracts::record!(ReadingRecorded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReadingRecordedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReadingRecordedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReadingRollupKind;

impl Contract for ReadingRollupKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"reading.rollup\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"reading.rollup\"");
    }
}

deep_contracts::enumeration!(ReadingRollupDataSpan ["minute" => Ok(Self::Minute), "hour" => Ok(Self::Hour)]);

deep_contracts::record!(ReadingRollupData {
    pub source: String => req, RULE_6;
    pub span: ReadingRollupDataSpan => req;
    pub start: i64 => req, RULE_4;
    pub file: String => req, RULE_100;
} [req file, req source, req span, req start]);

deep_contracts::record!(ReadingRollup {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReadingRollupKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReadingRollupData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ReadingSliceMessagesItem {
    pub at: String => req, RULE_6;
    pub role: String => req, RULE_6;
    pub outside: bool => req;
    pub tool: String => opt, RULE_15;
    pub start: i64 => req, RULE_4;
    pub end: i64 => req, RULE_4;
} [req at, req end, req outside, req role, req start, opt tool]);

deep_contracts::record!(ReadingSlice {
    pub handle: String => req, RULE_6;
    pub covers: String => req, RULE_6;
    pub text: String => req, RULE_15;
    pub next: String => opt, RULE_6;
    pub messages: Vec<ReadingSliceMessagesItem> => opt, RULE_115;
} [req covers, req handle, opt messages, opt next, req text]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ReadingSliceV2LinksItem {
    pub handle: String => req, RULE_6;
    pub kind: String => req, RULE_6;
    pub line: String => req, RULE_321;
} [req handle, req kind, req line]);

deep_contracts::record!(ReadingSliceV2 {
    pub handle: String => req, RULE_6;
    pub covers: String => req, RULE_6;
    pub text: String => req, RULE_15;
    pub next: String => opt, RULE_6;
    pub messages: Vec<ReadingSliceMessagesItem> => opt, RULE_115;
    pub links: Vec<ReadingSliceV2LinksItem> => opt, RULE_322;
    pub links_left_out: i64 => opt, RULE_5;
    pub links_next: String => opt, RULE_6;
} [req covers, req handle, opt links, opt links_left_out, opt links_next, opt messages, opt next, req text]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RefUnguardedKind;

impl Contract for RefUnguardedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"ref.unguarded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"ref.unguarded\"");
    }
}

deep_contracts::record!(RefUnguardedData {
    pub r#ref: String => req "ref", RULE_6;
    pub commit: String => req, RULE_112;
    pub pusher: Option<String> => req, RULE_16;
    pub call: Option<String> => req, RULE_16;
    pub command: Option<String> => req, RULE_16;
} [req call, req command, req commit, req pusher, req r#ref "ref"]);

deep_contracts::record!(RefUnguarded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RefUnguardedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RefUnguardedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RequestCostKind;

impl Contract for RequestCostKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"request.cost\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"request.cost\"");
    }
}

deep_contracts::record!(RequestCostDataCost {
    pub basis: AgentStopV2CostReportedBasis => req;
    pub usd: f64 => req, RULE_63;
} [req basis, req usd]);

deep_contracts::record!(RequestCostDataTokens {
    pub input: i64 => req, RULE_4;
    pub cached: i64 => req, RULE_4;
    pub output: i64 => req, RULE_4;
    pub exact: bool => req;
} [req cached, req exact, req input, req output]);

deep_contracts::record!(RequestCostData {
    pub model: String => req, RULE_6;
    pub request_id: Option<String> => req, RULE_16;
    pub cost: RequestCostDataCost => req;
    pub tokens: RequestCostDataTokens => req;
    pub reading: String => req, RULE_320;
} [req cost, req model, req reading, req request_id, req tokens]);

deep_contracts::record!(RequestCost {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RequestCostKind => req;
    pub writer: String => req, RULE_324;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RequestCostData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ResourceCreatedKind;

impl Contract for ResourceCreatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"resource.created\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"resource.created\"");
    }
}

deep_contracts::record!(ResourceCreatedData {
    pub resource: String => req, RULE_100;
    pub kind: String => req, RULE_6;
    pub key: String => opt, RULE_6;
    pub cost_usd: f64 => req, RULE_4;
    pub check: String => req, RULE_6;
    pub cwd: String => req, RULE_6;
} [req check, req cost_usd, req cwd, opt key, req kind, req resource]);

deep_contracts::record!(ResourceCreated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ResourceCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ResourceCreatedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReviewPassKind;

impl Contract for ReviewPassKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"review.pass\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"review.pass\"");
    }
}

deep_contracts::record!(ReviewPassDataSentItemSitesItem {
    pub file: String => req, RULE_6;
    pub line: i64 => req, RULE_5;
    pub quote: String => req, RULE_6;
} [req file, req line, req quote]);

deep_contracts::record!(ReviewPassDataSentItem {
    pub rule: String => req, RULE_6;
    pub sites: Vec<ReviewPassDataSentItemSitesItem> => req, RULE_325;
} [req rule, req sites]);

deep_contracts::record!(ReviewPassDataReplaysItem {
    pub pr: i64 => req, RULE_5;
    pub head: String => req, RULE_112;
    pub key: String => req, RULE_100;
    pub found: i64 => req, RULE_172;
    pub of: i64 => req, RULE_172;
    pub carried: AgentStopV2CountValueTrueExact => opt;
} [opt carried, req found, req head, req key, req of, req pr]);

deep_contracts::record!(ReviewPassData {
    pub claim: String => req, RULE_162;
    pub commit: String => req, RULE_112;
    pub pass: String => req, RULE_6;
    pub model: String => req, RULE_6;
    pub sent: Vec<ReviewPassDataSentItem> => req, RULE_230;
    pub follow_ups: Vec<ReviewPassDataSentItemSitesItem> => req, RULE_102;
    pub replays: Vec<ReviewPassDataReplaysItem> => req, RULE_102;
} [req claim, req commit, req follow_ups, req model, req pass, req replays, req sent]);

deep_contracts::record!(ReviewPass {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReviewPassKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReviewPassData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReviewReadKind;

impl Contract for ReviewReadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"review.read\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"review.read\"");
    }
}

deep_contracts::record!(ReviewReadData {
    pub pr: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub commit: String => req, RULE_112;
    pub sent: Vec<ReviewPassDataSentItem> => req, RULE_102;
    pub open: Vec<ReviewPassDataSentItem> => req, RULE_102;
} [req claim, req commit, req open, req pr, req sent]);

deep_contracts::record!(ReviewRead {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReviewReadKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReviewReadData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ReviewSettledKind;

impl Contract for ReviewSettledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"review.settled\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"review.settled\"");
    }
}

deep_contracts::enumeration!(ReviewSettledDataOutcomesItemEnded ["fixed" => Ok(Self::Fixed), "left" => Ok(Self::Left)]);

deep_contracts::record!(ReviewSettledDataOutcomesItem {
    pub rule: String => req, RULE_6;
    pub sites: Vec<ReviewPassDataSentItemSitesItem> => req, RULE_325;
    pub ended: ReviewSettledDataOutcomesItemEnded => req;
    pub commit: String => req, RULE_112;
} [req commit, req ended, req rule, req sites]);

deep_contracts::record!(ReviewSettledData {
    pub pr: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub commit: String => req, RULE_112;
    pub outcomes: Vec<ReviewSettledDataOutcomesItem> => req, RULE_102;
} [req claim, req commit, req outcomes, req pr]);

deep_contracts::record!(ReviewSettled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ReviewSettledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ReviewSettledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RowSetKind;

impl Contract for RowSetKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"row.set\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"row.set\"");
    }
}

deep_contracts::enumeration!(RowSetDataEntry ["idle" => Ok(Self::Idle), "running" => Ok(Self::Running), "pass" => Ok(Self::Pass), "fail" => Ok(Self::Fail), "blocked" => Ok(Self::Blocked), "invalid" => Ok(Self::Invalid), "inconclusive" => Ok(Self::Inconclusive), "needs_you" => Ok(Self::NeedsYou), "stale" => Ok(Self::Stale)]);

deep_contracts::enumeration!(RowSetDataWord ["queued" => Ok(Self::Queued), "working" => Ok(Self::Working), "says done" => Ok(Self::SaysDone), "PASS" => Ok(Self::Pass), "sent back" => Ok(Self::SentBack), "BLOCKED" => Ok(Self::Blocked), "INVALID" => Ok(Self::Invalid), "INCONCLUSIVE" => Ok(Self::Inconclusive), "needs you" => Ok(Self::NeedsYou), "stale" => Ok(Self::Stale), "quiet" => Ok(Self::Quiet), "stuck" => Ok(Self::Stuck), "flagged" => Ok(Self::Flagged), "finished" => Ok(Self::Finished)]);

deep_contracts::record!(RowSetDataActionsItem {
    pub answer: String => req, RULE_15;
    pub label: String => req, RULE_15;
} [req answer, req label]);

deep_contracts::record!(RowSetData {
    pub id: String => req, RULE_327;
    pub listed: bool => req;
    pub order: String => opt, RULE_15;
    pub address: String => opt, RULE_329;
    pub title: String => opt, RULE_15;
    pub project: Option<String> => opt, RULE_16;
    pub session: String => opt, RULE_15;
    pub agent: Option<String> => opt, RULE_16;
    pub entry: RowSetDataEntry => opt;
    pub word: RowSetDataWord => opt;
    pub why: String => opt, RULE_15;
    pub waits_on: Option<String> => opt, RULE_16;
    pub since: Option<i64> => opt, RULE_94;
    pub actions: Vec<RowSetDataActionsItem> => opt, RULE_56;
    pub unread: bool => opt;
    pub default: String => opt, RULE_15;
    pub default_at: i64 => opt, RULE_4;
} [opt actions, opt address, opt agent, opt default, opt default_at, opt entry, req id, req listed, opt order, opt project, opt session, opt since, opt title, opt unread, opt waits_on, opt why, opt word]);

deep_contracts::record!(RowSet {
    pub v: AnswerRefusedV => req;
    pub id: String => req, RULE_0;
    pub kind: RowSetKind => req;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RowSetData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RowSetV2V;

impl Contract for RowSetV2V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "2").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("2");
    }
}

deep_contracts::enumeration!(RowSetV2DataWord ["queued" => Ok(Self::Queued), "working" => Ok(Self::Working), "says done" => Ok(Self::SaysDone), "PASS" => Ok(Self::Pass), "sent back" => Ok(Self::SentBack), "BLOCKED" => Ok(Self::Blocked), "INVALID" => Ok(Self::Invalid), "INCONCLUSIVE" => Ok(Self::Inconclusive), "needs you" => Ok(Self::NeedsYou), "stale" => Ok(Self::Stale), "quiet" => Ok(Self::Quiet), "stuck" => Ok(Self::Stuck), "flagged" => Ok(Self::Flagged), "finished" => Ok(Self::Finished), "running" => Ok(Self::Running)]);

deep_contracts::record!(RowSetV2Data {
    pub id: String => req, RULE_331;
    pub listed: bool => req;
    pub order: String => opt, RULE_15;
    pub address: String => opt, RULE_329;
    pub title: String => opt, RULE_15;
    pub project: Option<String> => opt, RULE_16;
    pub session: String => opt, RULE_15;
    pub agent: Option<String> => opt, RULE_16;
    pub entry: RowSetDataEntry => opt;
    pub word: RowSetV2DataWord => opt;
    pub why: String => opt, RULE_15;
    pub waits_on: Option<String> => opt, RULE_16;
    pub since: Option<i64> => opt, RULE_94;
    pub actions: Vec<RowSetDataActionsItem> => opt, RULE_56;
    pub unread: bool => opt;
    pub default: String => opt, RULE_15;
    pub default_at: i64 => opt, RULE_4;
    pub progress: String => opt, RULE_15;
} [opt actions, opt address, opt agent, opt default, opt default_at, opt entry, req id, req listed, opt order, opt progress, opt project, opt session, opt since, opt title, opt unread, opt waits_on, opt why, opt word]);

deep_contracts::record!(RowSetV2 {
    pub v: RowSetV2V => req;
    pub id: String => req, RULE_0;
    pub kind: RowSetKind => req;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RowSetV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RowSetV3V;

impl Contract for RowSetV3V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "3").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("3");
    }
}

deep_contracts::record!(RowSetV3DataDoing {
    pub words: String => req, RULE_6;
    pub at: i64 => req, RULE_4;
    pub ago: bool => req;
} [req ago, req at, req words]);

deep_contracts::record!(RowSetV3Data {
    pub id: String => req, RULE_331;
    pub listed: bool => req;
    pub order: String => opt, RULE_15;
    pub address: String => opt, RULE_329;
    pub title: String => opt, RULE_15;
    pub project: Option<String> => opt, RULE_16;
    pub session: String => opt, RULE_15;
    pub agent: Option<String> => opt, RULE_16;
    pub entry: RowSetDataEntry => opt;
    pub word: RowSetV2DataWord => opt;
    pub why: String => opt, RULE_15;
    pub waits_on: Option<String> => opt, RULE_16;
    pub since: Option<i64> => opt, RULE_94;
    pub actions: Vec<RowSetDataActionsItem> => opt, RULE_56;
    pub unread: bool => opt;
    pub default: String => opt, RULE_15;
    pub default_at: i64 => opt, RULE_4;
    pub progress: String => opt, RULE_15;
    pub doing: RowSetV3DataDoing => opt;
} [opt actions, opt address, opt agent, opt default, opt default_at, opt doing, opt entry, req id, req listed, opt order, opt progress, opt project, opt session, opt since, opt title, opt unread, opt waits_on, opt why, opt word]);

deep_contracts::record!(RowSetV3 {
    pub v: RowSetV3V => req;
    pub id: String => req, RULE_0;
    pub kind: RowSetKind => req;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RowSetV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RowSetV4V;

impl Contract for RowSetV4V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "4").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("4");
    }
}

deep_contracts::enumeration!(RowSetV4DataFlagCode ["interrupted" => Ok(Self::Interrupted), "retrying" => Ok(Self::Retrying), "repeating" => Ok(Self::Repeating), "watch-only" => Ok(Self::WatchOnly), "unpushed" => Ok(Self::Unpushed)]);

deep_contracts::record!(RowSetV4DataFlag {
    pub code: RowSetV4DataFlagCode => req;
    pub text: String => req, RULE_15;
    pub since: Option<i64> => req, RULE_94;
    pub fix: String => opt, RULE_15;
    pub doing: String => opt, RULE_15;
    pub until: i64 => opt, RULE_4;
    pub cause: String => opt, RULE_15;
    pub count: i64 => opt, RULE_298;
    pub command: String => opt, RULE_15;
} [opt cause, req code, opt command, opt count, opt doing, opt fix, req since, req text, opt until]);

deep_contracts::record!(RowSetV4Data {
    pub id: String => req, RULE_331;
    pub listed: bool => req;
    pub order: String => opt, RULE_15;
    pub address: String => opt, RULE_329;
    pub title: String => opt, RULE_15;
    pub project: Option<String> => opt, RULE_16;
    pub session: String => opt, RULE_15;
    pub agent: Option<String> => opt, RULE_16;
    pub entry: RowSetDataEntry => opt;
    pub word: RowSetV2DataWord => opt;
    pub why: String => opt, RULE_15;
    pub waits_on: Option<String> => opt, RULE_16;
    pub since: Option<i64> => opt, RULE_94;
    pub actions: Vec<RowSetDataActionsItem> => opt, RULE_56;
    pub unread: bool => opt;
    pub default: String => opt, RULE_15;
    pub default_at: i64 => opt, RULE_4;
    pub progress: String => opt, RULE_15;
    pub doing: RowSetV3DataDoing => opt;
    pub flag: RowSetV4DataFlag => opt;
} [opt actions, opt address, opt agent, opt default, opt default_at, opt doing, opt entry, opt flag, req id, req listed, opt order, opt progress, opt project, opt session, opt since, opt title, opt unread, opt waits_on, opt why, opt word]);

deep_contracts::record!(RowSetV4 {
    pub v: RowSetV4V => req;
    pub id: String => req, RULE_0;
    pub kind: RowSetKind => req;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RowSetV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::app! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RowSetV5V;

impl Contract for RowSetV5V {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "5").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("5");
    }
}

deep_contracts::record!(RowSetV5Data {
    pub id: String => req, RULE_331;
    pub listed: bool => req;
    pub order: String => opt, RULE_15;
    pub address: String => opt, RULE_329;
    pub title: String => opt, RULE_15;
    pub project: Option<String> => opt, RULE_16;
    pub session: String => opt, RULE_15;
    pub agent: Option<String> => opt, RULE_16;
    pub entry: RowSetDataEntry => opt;
    pub word: RowSetV2DataWord => opt;
    pub why: String => opt, RULE_15;
    pub waits_on: Option<String> => opt, RULE_16;
    pub since: Option<i64> => opt, RULE_94;
    pub actions: Vec<RowSetDataActionsItem> => opt, RULE_56;
    pub unread: bool => opt;
    pub default: String => opt, RULE_15;
    pub default_at: i64 => opt, RULE_4;
    pub progress: String => opt, RULE_15;
    pub doing: RowSetV3DataDoing => opt;
    pub flag: RowSetV4DataFlag => opt;
    pub host: String => opt, RULE_6;
} [opt actions, opt address, opt agent, opt default, opt default_at, opt doing, opt entry, opt flag, opt host, req id, req listed, opt order, opt progress, opt project, opt session, opt since, opt title, opt unread, opt waits_on, opt why, opt word]);

deep_contracts::record!(RowSetV5 {
    pub v: RowSetV5V => req;
    pub id: String => req, RULE_0;
    pub kind: RowSetKind => req;
    pub writer: AnswerRefusedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RowSetV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunCleanedKind;

impl Contract for RunCleanedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.cleaned\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.cleaned\"");
    }
}

deep_contracts::enumeration!(RunCleanedDataOutcome ["clean" => Ok(Self::Clean), "unfinished" => Ok(Self::Unfinished)]);

deep_contracts::record!(RunCleanedData {
    pub run: String => req, RULE_145;
    pub outcome: RunCleanedDataOutcome => req;
    pub left: Vec<String> => req, RULE_13;
    pub stopped: Vec<i64> => req, RULE_332;
} [req left, req outcome, req run, req stopped]);

deep_contracts::record!(RunCleaned {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunCleanedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunCleanedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunFinishedKind;

impl Contract for RunFinishedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.finished\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.finished\"");
    }
}

deep_contracts::enumeration!(RunFinishedDataOutcome ["passed" => Ok(Self::Passed), "failed" => Ok(Self::Failed), "ran_nothing" => Ok(Self::RanNothing), "missing" => Ok(Self::Missing), "overran" => Ok(Self::Overran), "stopped" => Ok(Self::Stopped), "uncounted" => Ok(Self::Uncounted)]);

deep_contracts::record!(RunFinishedData {
    pub run: String => req, RULE_145;
    pub outcome: RunFinishedDataOutcome => req;
    pub tests_run: i64 => req, RULE_4;
    pub passed: i64 => req, RULE_4;
    pub runs: i64 => req, RULE_172;
    pub evidence: Vec<String> => req, RULE_214;
    pub check: String => req, RULE_6;
    pub assertion: Option<String> => req, RULE_16;
    pub expected: Option<String> => req, RULE_16;
    pub actual: Option<String> => req, RULE_16;
    pub step: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub findings: Vec<String> => req, RULE_13;
    pub environment: String => req, RULE_6;
} [req actual, req assertion, req check, req environment, req evidence, req expected, req findings, req outcome, req passed, req points_to, req run, req runs, req step, req tests_run]);

deep_contracts::record!(RunFinished {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunFinishedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunFinishedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunFinishedV2DataKey {
    pub id: String => req, RULE_100;
    pub stem: String => req, RULE_100;
    pub paths: Vec<String> => req, RULE_13;
    pub claim: String => req, RULE_162;
    pub session: String => req, RULE_6;
    pub base: bool => req;
    pub withheld: bool => req;
    pub plain: bool => req;
} [req base, req claim, req id, req paths, req plain, req session, req stem, req withheld]);

deep_contracts::record!(RunFinishedV2Data {
    pub run: String => req, RULE_145;
    pub outcome: RunFinishedDataOutcome => req;
    pub tests_run: i64 => req, RULE_4;
    pub passed: i64 => req, RULE_4;
    pub runs: i64 => req, RULE_172;
    pub evidence: Vec<String> => req, RULE_214;
    pub check: String => req, RULE_6;
    pub assertion: Option<String> => req, RULE_16;
    pub expected: Option<String> => req, RULE_16;
    pub actual: Option<String> => req, RULE_16;
    pub step: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub findings: Vec<String> => req, RULE_13;
    pub environment: String => req, RULE_6;
    pub key: RunFinishedV2DataKey => opt;
} [req actual, req assertion, req check, req environment, req evidence, req expected, req findings, opt key, req outcome, req passed, req points_to, req run, req runs, req step, req tests_run]);

deep_contracts::record!(RunFinishedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: RunFinishedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunFinishedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunFinishedV3Data {
    pub run: String => req, RULE_145;
    pub outcome: RunFinishedDataOutcome => req;
    pub tests_run: i64 => req, RULE_4;
    pub passed: i64 => req, RULE_4;
    pub runs: i64 => req, RULE_172;
    pub evidence: Vec<String> => req, RULE_214;
    pub check: String => req, RULE_6;
    pub assertion: Option<String> => req, RULE_16;
    pub expected: Option<String> => req, RULE_16;
    pub actual: Option<String> => req, RULE_16;
    pub step: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub findings: Vec<String> => req, RULE_13;
    pub environment: String => req, RULE_6;
    pub key: RunFinishedV2DataKey => opt;
    pub exit: Option<i64> => opt, RULE_334;
} [req actual, req assertion, req check, req environment, req evidence, opt exit, req expected, req findings, opt key, req outcome, req passed, req points_to, req run, req runs, req step, req tests_run]);

deep_contracts::record!(RunFinishedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: RunFinishedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunFinishedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunFinishedV4Data {
    pub run: String => req, RULE_145;
    pub outcome: RunFinishedDataOutcome => req;
    pub tests_run: i64 => req, RULE_4;
    pub passed: i64 => req, RULE_4;
    pub runs: i64 => req, RULE_172;
    pub evidence: Vec<String> => req, RULE_214;
    pub check: String => req, RULE_6;
    pub assertion: Option<String> => req, RULE_16;
    pub expected: Option<String> => req, RULE_16;
    pub actual: Option<String> => req, RULE_16;
    pub step: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub findings: Vec<String> => req, RULE_13;
    pub environment: String => req, RULE_6;
    pub key: RunFinishedV2DataKey => opt;
    pub exit: Option<i64> => opt, RULE_334;
    pub used: ProcessEndedV2DataUsed => opt;
} [req actual, req assertion, req check, req environment, req evidence, opt exit, req expected, req findings, opt key, req outcome, req passed, req points_to, req run, req runs, req step, req tests_run, opt used]);

deep_contracts::record!(RunFinishedV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: RunFinishedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunFinishedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunFinishedV5Data {
    pub run: String => req, RULE_145;
    pub outcome: RunFinishedDataOutcome => req;
    pub tests_run: i64 => req, RULE_4;
    pub passed: i64 => req, RULE_4;
    pub runs: i64 => req, RULE_172;
    pub evidence: Vec<String> => req, RULE_214;
    pub check: String => req, RULE_6;
    pub assertion: Option<String> => req, RULE_16;
    pub expected: Option<String> => req, RULE_16;
    pub actual: Option<String> => req, RULE_16;
    pub step: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub findings: Vec<String> => req, RULE_13;
    pub environment: String => req, RULE_6;
    pub key: RunFinishedV2DataKey => opt;
    pub exit: Option<i64> => opt, RULE_334;
    pub used: ProcessEndedV2DataUsed => opt;
    pub score: Option<f64> => req, RULE_206;
} [req actual, req assertion, req check, req environment, req evidence, opt exit, req expected, req findings, opt key, req outcome, req passed, req points_to, req run, req runs, req score, req step, req tests_run, opt used]);

deep_contracts::record!(RunFinishedV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: RunFinishedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunFinishedV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunKeptKind;

impl Contract for RunKeptKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.kept\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.kept\"");
    }
}

deep_contracts::record!(RunKeptData {
    pub run: String => req, RULE_145;
} [req run]);

deep_contracts::record!(RunKept {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunKeptKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunKeptData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunStaleKind;

impl Contract for RunStaleKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.stale\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.stale\"");
    }
}

deep_contracts::record!(RunStaleData {
    pub session: String => req, RULE_129;
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub newer_claim: String => req, RULE_162;
} [req check, req claim, req newer_claim, req run, req session]);

deep_contracts::record!(RunStale {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunStaleKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunStaleData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunStartedKind;

impl Contract for RunStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.started\"");
    }
}

deep_contracts::record!(RunStartedData {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub commit: String => req, RULE_112;
} [req check, req claim, req commit, req run]);

deep_contracts::record!(RunStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunStartedV2DataNeeds {
    pub cores: i64 => req, RULE_4;
    pub memory_mb: i64 => req, RULE_4;
    pub stack_slot: i64 => req, RULE_4;
    pub gpus: i64 => req, RULE_4;
    pub expected_ms: Option<i64> => req, RULE_94;
} [req cores, req expected_ms, req gpus, req memory_mb, req stack_slot]);

deep_contracts::enumeration!(RunStartedV2DataLane ["fast" => Ok(Self::Fast), "slow" => Ok(Self::Slow)]);

deep_contracts::record!(RunStartedV2Data {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub commit: String => req, RULE_112;
    pub host: String => req, RULE_6;
    pub needs: RunStartedV2DataNeeds => req;
    pub lane: RunStartedV2DataLane => req;
} [req check, req claim, req commit, req host, req lane, req needs, req run]);

deep_contracts::record!(RunStartedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: RunStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunStartedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunStartedV3DataGrant {
    pub read: Vec<String> => opt, RULE_338;
    pub write: Vec<String> => opt, RULE_338;
    pub hosts: Vec<String> => opt, RULE_339;
    pub sockets: Vec<String> => opt, RULE_338;
    pub listen: Vec<String> => opt, RULE_339;
    pub run_as_you: bool => opt;
} [opt hosts, opt listen, opt read, opt run_as_you, opt sockets, opt write]);

deep_contracts::record!(RunStartedV3Data {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub commit: String => req, RULE_112;
    pub host: String => req, RULE_6;
    pub needs: RunStartedV2DataNeeds => req;
    pub lane: RunStartedV2DataLane => req;
    pub argv: Vec<String> => req, RULE_335;
    pub cwd: String => req, RULE_6;
    pub env: std::collections::BTreeMap<String, String> => req, RULE_337;
    pub grant: RunStartedV3DataGrant => req;
    pub deadline_ms: Option<f64> => req, RULE_94;
    pub environment: bool => opt;
    pub command: String => opt, RULE_6;
    pub stand_ins: Vec<String> => opt, RULE_275;
    pub withheld: Vec<String> => req, RULE_338;
} [req argv, req check, req claim, opt command, req commit, req cwd, req deadline_ms, req env, opt environment, req grant, req host, req lane, req needs, req run, opt stand_ins, req withheld]);

deep_contracts::record!(RunStartedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: RunStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunStartedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunStartedV4Data {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => opt, RULE_162;
    pub commit: String => opt, RULE_112;
    pub host: String => req, RULE_6;
    pub needs: RunStartedV2DataNeeds => req;
    pub lane: RunStartedV2DataLane => req;
    pub argv: Vec<String> => req, RULE_335;
    pub cwd: String => req, RULE_6;
    pub env: std::collections::BTreeMap<String, String> => req, RULE_337;
    pub grant: RunStartedV3DataGrant => req;
    pub deadline_ms: Option<f64> => req, RULE_94;
    pub environment: bool => opt;
    pub command: String => opt, RULE_6;
    pub stand_ins: Vec<String> => opt, RULE_275;
    pub withheld: Vec<String> => req, RULE_338;
    pub ask: String => opt, RULE_116;
} [req argv, opt ask, req check, opt claim, opt command, opt commit, req cwd, req deadline_ms, req env, opt environment, req grant, req host, req lane, req needs, req run, opt stand_ins, req withheld]);

deep_contracts::record!(RunStartedV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: RunStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunStartedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunStoppedAtLimitKind;

impl Contract for RunStoppedAtLimitKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.stopped_at_limit\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.stopped_at_limit\"");
    }
}

deep_contracts::enumeration!(RunStoppedAtLimitDataLimit ["memory_mb" => Ok(Self::MemoryMb), "file_mb" => Ok(Self::FileMb)]);

deep_contracts::record!(RunStoppedAtLimitData {
    pub run: String => req, RULE_145;
    pub limit: RunStoppedAtLimitDataLimit => req;
    pub max: i64 => req, RULE_252;
    pub reading: f64 => opt, RULE_4;
} [req limit, req max, opt reading, req run]);

deep_contracts::record!(RunStoppedAtLimit {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunStoppedAtLimitKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunStoppedAtLimitData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunUnderLoadKind;

impl Contract for RunUnderLoadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"run.under_load\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"run.under_load\"");
    }
}

deep_contracts::record!(RunUnderLoadData {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub under_load: AgentStopV2CountValueTrueExact => req;
    pub load: f64 => req, RULE_141;
    pub cores: i64 => req, RULE_202;
} [req check, req claim, req cores, req load, req run, req under_load]);

deep_contracts::record!(RunUnderLoad {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunUnderLoadKind => req;
    pub subject: String => req, RULE_340;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunUnderLoadData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(RunUnderLoadV2Data {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub claim: String => req, RULE_162;
    pub under_load: AgentStopV2CountValueTrueExact => req;
    pub idle: i64 => req, RULE_341;
    pub load: f64 => req, RULE_141;
    pub cores: i64 => req, RULE_202;
} [req check, req claim, req cores, req idle, req load, req run, req under_load]);

deep_contracts::record!(RunUnderLoadV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: RunUnderLoadKind => req;
    pub subject: String => req, RULE_340;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunUnderLoadV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct RunnerAnsweredKind;

impl Contract for RunnerAnsweredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"runner.answered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"runner.answered\"");
    }
}

deep_contracts::record!(RunnerAnsweredData {
    pub reading: String => req, RULE_320;
    pub piece: String => req, RULE_221;
    pub job: String => req, RULE_145;
    pub value: deep_contracts::Value => req;
    pub cites: Vec<String> => req, RULE_13;
    pub as_of: i64 => req, RULE_4;
    pub stale_at: Option<i64> => req, RULE_94;
} [req as_of, req cites, req job, req piece, req reading, req stale_at, req value]);

deep_contracts::record!(RunnerAnswered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: RunnerAnsweredKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: RunnerAnsweredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SandboxDeniedKind;

impl Contract for SandboxDeniedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"sandbox.denied\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"sandbox.denied\"");
    }
}

deep_contracts::record!(SandboxDeniedData {
    pub run: String => req, RULE_145;
    pub operation: String => req, RULE_6;
    pub target: String => req, RULE_6;
} [req operation, req run, req target]);

deep_contracts::record!(SandboxDenied {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SandboxDeniedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SandboxDeniedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SandboxDeniedV2Data {
    pub run: String => req, RULE_145;
    pub operation: String => req, RULE_6;
    pub target: String => req, RULE_6;
    pub holder: String => opt, RULE_6;
} [opt holder, req operation, req run, req target]);

deep_contracts::record!(SandboxDeniedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SandboxDeniedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SandboxDeniedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SandboxRefusedKind;

impl Contract for SandboxRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"sandbox.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"sandbox.refused\"");
    }
}

deep_contracts::record!(SandboxRefusedData {
    pub run: String => req, RULE_145;
    pub session: String => req, RULE_6;
    pub operation: String => req, RULE_6;
    pub target: String => req, RULE_6;
    pub call: Option<String> => req, RULE_16;
} [req call, req operation, req run, req session, req target]);

deep_contracts::record!(SandboxRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SandboxRefusedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SandboxRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ScheduleRunKind;

impl Contract for ScheduleRunKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"schedule.run\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"schedule.run\"");
    }
}

deep_contracts::enumeration!(ScheduleRunDataPhase ["queued" => Ok(Self::Queued), "dispatched" => Ok(Self::Dispatched), "ended" => Ok(Self::Ended)]);

deep_contracts::enumeration!(ScheduleRunDataVerdict ["PASS" => Ok(Self::Pass), "FAIL" => Ok(Self::Fail), "BLOCKED" => Ok(Self::Blocked), "INCONCLUSIVE" => Ok(Self::Inconclusive), "INVALID" => Ok(Self::Invalid)]);

deep_contracts::record!(ScheduleRunData {
    pub run: String => req, RULE_343;
    pub schedule: String => req, RULE_345;
    pub plugin: String => req, RULE_221;
    pub phase: ScheduleRunDataPhase => req;
    pub due: i64 => req, RULE_4;
    pub resumed: bool => opt;
    pub verdict: ScheduleRunDataVerdict => opt;
    pub cause: Option<String> => opt, RULE_14;
    pub stopped: bool => opt;
    pub noop: bool => opt;
    pub changes: Vec<String> => opt, RULE_13;
} [opt cause, opt changes, req due, opt noop, req phase, req plugin, opt resumed, req run, req schedule, opt stopped, opt verdict]);

deep_contracts::record!(ScheduleRun {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ScheduleRunKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ScheduleRunData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SeedClonedKind;

impl Contract for SeedClonedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"seed.cloned\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"seed.cloned\"");
    }
}

deep_contracts::record!(SeedClonedData {
    pub run: String => req, RULE_145;
    pub stack: String => req, RULE_145;
    pub source: String => req, RULE_6;
    pub copied_at: String => req, RULE_6;
    pub migration: String => req, RULE_6;
    pub template: String => req, RULE_100;
    pub cloned_at: i64 => req, RULE_4;
} [req cloned_at, req copied_at, req migration, req run, req source, req stack, req template]);

deep_contracts::record!(SeedCloned {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SeedClonedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SeedClonedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SendMadeKind;

impl Contract for SendMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"send.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"send.made\"");
    }
}

deep_contracts::enumeration!(SendMadeDataPhase ["asked" => Ok(Self::Asked), "claimed" => Ok(Self::Claimed), "answered" => Ok(Self::Answered), "refused" => Ok(Self::Refused)]);

deep_contracts::record!(SendMadeData {
    pub key: String => req, RULE_6;
    pub piece: String => req, RULE_221;
    pub phase: SendMadeDataPhase => req;
    pub kind: String => req, RULE_6;
    pub to: Vec<String> => req, RULE_121;
    pub plan: String => req, RULE_100;
    pub schedule: Option<String> => req, RULE_14;
    pub run: Option<String> => req, RULE_346;
    pub call: Option<String> => req, RULE_14;
    pub rule: Option<String> => req, RULE_14;
    pub ask: Option<String> => req, RULE_14;
    pub status: i64 => opt, RULE_347;
} [req ask, req call, req key, req kind, req phase, req piece, req plan, req rule, req run, req schedule, opt status, req to]);

deep_contracts::record!(SendMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SendMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SendMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionActivityKind;

impl Contract for SessionActivityKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.activity\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.activity\"");
    }
}

deep_contracts::record!(SessionActivityData {
    pub activity: String => req, RULE_6;
} [req activity]);

deep_contracts::record!(SessionActivity {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionActivityKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionActivityData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionArchivedKind;

impl Contract for SessionArchivedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.archived\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.archived\"");
    }
}

deep_contracts::record!(SessionArchivedData {
    pub transcript: String => req, RULE_6;
} [req transcript]);

deep_contracts::record!(SessionArchived {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionArchivedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionArchivedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionAttentionKind;

impl Contract for SessionAttentionKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.attention\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.attention\"");
    }
}

deep_contracts::enumeration!(SessionAttentionDataState ["finished" => Ok(Self::Finished), "failed" => Ok(Self::Failed), "waiting_permission" => Ok(Self::WaitingPermission), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(SessionAttentionData {
    pub state: SessionAttentionDataState => req;
} [req state]);

deep_contracts::record!(SessionAttention {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionAttentionKind => req;
    pub subject: String => req, RULE_91;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionAttentionData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionAttentionV2DataState ["working" => Ok(Self::Working), "waiting" => Ok(Self::Waiting), "stuck" => Ok(Self::Stuck), "finished" => Ok(Self::Finished), "failed" => Ok(Self::Failed), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(SessionAttentionV2Data {
    pub state: SessionAttentionV2DataState => req;
} [req state]);

deep_contracts::record!(SessionAttentionV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionAttentionKind => req;
    pub subject: String => req, RULE_91;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionAttentionV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionChildStartedKind;

impl Contract for SessionChildStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.child_started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.child_started\"");
    }
}

deep_contracts::record!(SessionChildStartedData {
    pub parent: String => req, RULE_129;
    pub child: String => req, RULE_129;
    pub task_ref: Option<String> => req, RULE_348;
} [req child, req parent, req task_ref]);

deep_contracts::record!(SessionChildStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionChildStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionChildStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionContextFitKind;

impl Contract for SessionContextFitKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.context_fit\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.context_fit\"");
    }
}

deep_contracts::record!(SessionContextFitData {
    pub event: String => req, RULE_6;
    pub cap: i64 => req, RULE_5;
    pub chars: i64 => req, RULE_4;
    pub inline: Vec<String> => req, RULE_349;
    pub inline_ids: Vec<String> => req, RULE_191;
    pub by_handle: Vec<String> => req, RULE_349;
    pub handle: String => req, RULE_189;
} [req by_handle, req cap, req chars, req event, req handle, req inline, req inline_ids]);

deep_contracts::record!(SessionContextFit {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionContextFitKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionContextFitData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionContinuedKind;

impl Contract for SessionContinuedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.continued\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.continued\"");
    }
}

deep_contracts::enumeration!(SessionContinuedDataBecause ["transient" => Ok(Self::Transient), "context_overflow" => Ok(Self::ContextOverflow), "task_closed" => Ok(Self::TaskClosed)]);

deep_contracts::record!(SessionContinuedData {
    pub stop: String => req, RULE_0;
    pub because: SessionContinuedDataBecause => req;
    pub task: Option<String> => req, RULE_277;
} [req because, req stop, req task]);

deep_contracts::record!(SessionContinued {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionContinuedKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionContinuedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionEndKind;

impl Contract for SessionEndKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.end\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.end\"");
    }
}

deep_contracts::record!(SessionEndData {
    pub reason: String => req, RULE_6;
} [req reason]);

deep_contracts::record!(SessionEnd {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionEndKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionEndData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SessionEndV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionEndKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_351;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionEndData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionGoneKind;

impl Contract for SessionGoneKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.gone\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.gone\"");
    }
}

deep_contracts::record!(SessionGone {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionGoneKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: LeaseAcquiredV2DataAgent => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionLoadedKind;

impl Contract for SessionLoadedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.loaded\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.loaded\"");
    }
}

deep_contracts::record!(SessionLoadedDataFilesItem {
    pub path: String => req, RULE_6;
} [req path]);

deep_contracts::record!(SessionLoadedData {
    pub files: Vec<SessionLoadedDataFilesItem> => req, RULE_242;
} [req files]);

deep_contracts::record!(SessionLoaded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionLoadedKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionLoadedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SessionLoadedV2DataFilesItem {
    pub path: String => req, RULE_6;
    pub reason: String => opt, RULE_6;
} [req path, opt reason]);

deep_contracts::record!(SessionLoadedV2Data {
    pub files: Vec<SessionLoadedV2DataFilesItem> => req, RULE_242;
} [req files]);

deep_contracts::record!(SessionLoadedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionLoadedKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionLoadedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionNamedKind;

impl Contract for SessionNamedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.named\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.named\"");
    }
}

deep_contracts::enumeration!(SessionNamedDataBy ["you" => Ok(Self::You), "agent" => Ok(Self::Agent)]);

deep_contracts::record!(SessionNamedData {
    pub name: String => req, RULE_6;
    pub by: SessionNamedDataBy => req;
} [req by, req name]);

deep_contracts::record!(SessionNamed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionNamedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionNamedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionNeverStartedKind;

impl Contract for SessionNeverStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.never_started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.never_started\"");
    }
}

deep_contracts::record!(SessionNeverStartedData {
    pub run: String => req, RULE_145;
    pub after_ms: i64 => req, RULE_4;
} [req after_ms, req run]);

deep_contracts::record!(SessionNeverStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionNeverStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionNeverStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionNoteKind;

impl Contract for SessionNoteKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.note\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.note\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct SessionNoteWriter;

impl Contract for SessionNoteWriter {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"app\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"app\"");
    }
}

deep_contracts::record!(SessionNoteData {
    pub session: String => req, RULE_6;
    pub text: String => req, RULE_6;
    pub request: String => req, RULE_353;
} [req request, req session, req text]);

deep_contracts::record!(SessionNote {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionNoteKind => req;
    pub writer: SessionNoteWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionNoteData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionPausedKind;

impl Contract for SessionPausedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.paused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.paused\"");
    }
}

deep_contracts::record!(SessionPausedData {
} []);

deep_contracts::record!(SessionPaused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionPausedKind => req;
    pub subject: String => req, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionPausedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionPushedKind;

impl Contract for SessionPushedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.pushed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.pushed\"");
    }
}

deep_contracts::record!(SessionPushedData {
    pub r#ref: String => req "ref", RULE_6;
    pub commit: String => req, RULE_112;
    pub pusher: String => req, RULE_6;
    pub session: Option<String> => req, RULE_16;
    pub run: Option<String> => req, RULE_278;
    pub approval: Option<String> => req, RULE_277;
    pub approved_by: Option<String> => req, RULE_16;
} [req approval, req approved_by, req commit, req pusher, req r#ref "ref", req run, req session]);

deep_contracts::record!(SessionPushed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionPushedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionPushedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionReadingKind;

impl Contract for SessionReadingKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.reading\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.reading\"");
    }
}

deep_contracts::record!(SessionReadingData {
    pub reading: String => req, RULE_6;
} [req reading]);

deep_contracts::record!(SessionReading {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionReadingKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionReadingData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionReadingV2DataCode ["hooks_cant_run" => Ok(Self::HooksCantRun), "hooks_run_again" => Ok(Self::HooksRunAgain), "watch_only" => Ok(Self::WatchOnly), "denied_ran_anyway" => Ok(Self::DeniedRanAnyway), "mods_watch" => Ok(Self::ModsWatch), "mods_gone" => Ok(Self::ModsGone), "ran_unleased" => Ok(Self::RanUnleased), "stop_not_held" => Ok(Self::StopNotHeld), "monitor_waiting" => Ok(Self::MonitorWaiting), "monitor_ended" => Ok(Self::MonitorEnded), "interrupted" => Ok(Self::Interrupted), "older_set" => Ok(Self::OlderSet), "newer_set" => Ok(Self::NewerSet), "other" => Ok(Self::Other)]);

deep_contracts::record!(SessionReadingV2Data {
    pub reading: String => req, RULE_6;
    pub code: SessionReadingV2DataCode => req;
} [req code, req reading]);

deep_contracts::record!(SessionReadingV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionReadingKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionReadingV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionReadingV3DataCode ["hooks_cant_run" => Ok(Self::HooksCantRun), "hooks_run_again" => Ok(Self::HooksRunAgain), "watch_only" => Ok(Self::WatchOnly), "denied_ran_anyway" => Ok(Self::DeniedRanAnyway), "mods_watch" => Ok(Self::ModsWatch), "mods_gone" => Ok(Self::ModsGone), "ran_unleased" => Ok(Self::RanUnleased), "stop_not_held" => Ok(Self::StopNotHeld), "monitor_waiting" => Ok(Self::MonitorWaiting), "monitor_ended" => Ok(Self::MonitorEnded), "interrupted" => Ok(Self::Interrupted), "older_set" => Ok(Self::OlderSet), "newer_set" => Ok(Self::NewerSet), "mode_unchecked" => Ok(Self::ModeUnchecked), "mode_unknown" => Ok(Self::ModeUnknown), "mode_asks" => Ok(Self::ModeAsks), "other" => Ok(Self::Other)]);

deep_contracts::record!(SessionReadingV3Data {
    pub reading: String => req, RULE_6;
    pub code: SessionReadingV3DataCode => req;
} [req code, req reading]);

deep_contracts::record!(SessionReadingV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionReadingKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionReadingV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionRulesDeliveredKind;

impl Contract for SessionRulesDeliveredKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.rules_delivered\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.rules_delivered\"");
    }
}

deep_contracts::enumeration!(SessionRulesDeliveredDataVia ["start" => Ok(Self::Start), "prompt" => Ok(Self::Prompt), "notice" => Ok(Self::Notice)]);

deep_contracts::record!(SessionRulesDeliveredData {
    pub via: SessionRulesDeliveredDataVia => req;
    pub pos: i64 => req, RULE_4;
    pub rules: Vec<String> => req, RULE_191;
} [req pos, req rules, req via]);

deep_contracts::record!(SessionRulesDelivered {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionRulesDeliveredKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionRulesDeliveredData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionStartKind;

impl Contract for SessionStartKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.start\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.start\"");
    }
}

deep_contracts::record!(SessionStartData {
    pub agent: String => req, RULE_6;
    pub worktree: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub thread: String => req, RULE_6;
} [req agent, req branch, req thread, req worktree]);

deep_contracts::record!(SessionStart {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStartKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStartData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SessionStartV2Data {
    pub agent: String => req, RULE_6;
    pub worktree: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub thread: String => req, RULE_6;
    pub billing: std::collections::BTreeMap<String, bool> => opt, RULE_258;
} [req agent, opt billing, req branch, req thread, req worktree]);

deep_contracts::record!(SessionStartV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStartKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStartV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionStartV3DataLoadsItemKind ["instructions" => Ok(Self::Instructions), "skill" => Ok(Self::Skill), "hooks" => Ok(Self::Hooks), "mcp" => Ok(Self::Mcp)]);

deep_contracts::record!(SessionStartV3DataLoadsItem {
    pub kind: SessionStartV3DataLoadsItemKind => req;
    pub name: String => req, RULE_6;
    pub source: String => req, RULE_6;
    pub digest: String => req, RULE_355;
    pub tools: Vec<String> => opt, RULE_13;
} [req digest, req kind, req name, req source, opt tools]);

deep_contracts::record!(SessionStartV3DataToolLoad {
    pub way: AdapterFactsV12ToolLoadingEntriesItemWay => req;
    pub startTokens: i64 => req, RULE_4;
    pub wholeTokens: i64 => req, RULE_4;
} [req startTokens, req way, req wholeTokens]);

deep_contracts::record!(SessionStartV3Data {
    pub agent: String => req, RULE_6;
    pub worktree: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub thread: String => req, RULE_6;
    pub billing: std::collections::BTreeMap<String, bool> => opt, RULE_258;
    pub route: std::collections::BTreeMap<String, bool> => opt, RULE_45;
    pub inbox: String => opt, RULE_6;
    pub loads: Vec<SessionStartV3DataLoadsItem> => req;
    pub toolLoad: SessionStartV3DataToolLoad => opt;
} [req agent, opt billing, req branch, opt inbox, req loads, opt route, req thread, opt toolLoad, req worktree]);

deep_contracts::record!(SessionStartV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStartKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStartV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SessionStartV4Data {
    pub agent: String => req, RULE_6;
    pub worktree: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub thread: String => req, RULE_6;
    pub billing: std::collections::BTreeMap<String, bool> => opt, RULE_258;
    pub route: std::collections::BTreeMap<String, bool> => opt, RULE_45;
    pub inbox: String => opt, RULE_6;
    pub loads: Vec<SessionStartV3DataLoadsItem> => req;
    pub parent: String => opt, RULE_6;
    pub toolLoad: SessionStartV3DataToolLoad => opt;
} [req agent, opt billing, req branch, opt inbox, req loads, opt parent, opt route, req thread, opt toolLoad, req worktree]);

deep_contracts::record!(SessionStartV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStartKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStartV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionStartV5DataSource ["startup" => Ok(Self::Startup), "resume" => Ok(Self::Resume), "clear" => Ok(Self::Clear), "compact" => Ok(Self::Compact)]);

deep_contracts::record!(SessionStartV5Data {
    pub agent: String => req, RULE_6;
    pub worktree: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub thread: String => req, RULE_6;
    pub source: SessionStartV5DataSource => opt;
    pub billing: std::collections::BTreeMap<String, bool> => opt, RULE_258;
    pub route: std::collections::BTreeMap<String, bool> => opt, RULE_45;
    pub inbox: String => opt, RULE_6;
    pub loads: Vec<SessionStartV3DataLoadsItem> => req;
    pub parent: String => opt, RULE_6;
    pub toolLoad: SessionStartV3DataToolLoad => opt;
} [req agent, opt billing, req branch, opt inbox, req loads, opt parent, opt route, opt source, req thread, opt toolLoad, req worktree]);

deep_contracts::record!(SessionStartV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStartKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStartV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SessionStateKind;

impl Contract for SessionStateKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"session.state\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"session.state\"");
    }
}

deep_contracts::enumeration!(SessionStateDataState ["needs you" => Ok(Self::NeedsYou), "stuck" => Ok(Self::Stuck), "flagged" => Ok(Self::Flagged), "working" => Ok(Self::Working), "finished" => Ok(Self::Finished), "quiet" => Ok(Self::Quiet)]);

deep_contracts::enumeration!(SessionStateDataCause ["ask" => Ok(Self::Ask), "gone" => Ok(Self::Gone), "waiting" => Ok(Self::Waiting), "stuck" => Ok(Self::Stuck), "promised" => Ok(Self::Promised), "failed" => Ok(Self::Failed), "quiet" => Ok(Self::Quiet), "interrupted" => Ok(Self::Interrupted), "finished" => Ok(Self::Finished), "working" => Ok(Self::Working)]);

deep_contracts::record!(SessionStateData {
    pub state: SessionStateDataState => req;
    pub cause: SessionStateDataCause => req;
} [req cause, req state]);

deep_contracts::record!(SessionState {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStateKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStateData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionStateV2DataState ["needs you" => Ok(Self::NeedsYou), "stuck" => Ok(Self::Stuck), "flagged" => Ok(Self::Flagged), "sent back" => Ok(Self::SentBack), "BLOCKED" => Ok(Self::Blocked), "INVALID" => Ok(Self::Invalid), "INCONCLUSIVE" => Ok(Self::Inconclusive), "stale" => Ok(Self::Stale), "says done" => Ok(Self::SaysDone), "working" => Ok(Self::Working), "queued" => Ok(Self::Queued), "PASS" => Ok(Self::Pass), "finished" => Ok(Self::Finished), "quiet" => Ok(Self::Quiet)]);

deep_contracts::enumeration!(SessionStateV2DataCause ["ask" => Ok(Self::Ask), "gone" => Ok(Self::Gone), "waiting" => Ok(Self::Waiting), "words" => Ok(Self::Words), "stuck" => Ok(Self::Stuck), "promised" => Ok(Self::Promised), "failed" => Ok(Self::Failed), "sent_back" => Ok(Self::SentBack), "blocked" => Ok(Self::Blocked), "invalid" => Ok(Self::Invalid), "inconclusive" => Ok(Self::Inconclusive), "stale" => Ok(Self::Stale), "says_done" => Ok(Self::SaysDone), "working" => Ok(Self::Working), "queued" => Ok(Self::Queued), "pass" => Ok(Self::Pass), "interrupted" => Ok(Self::Interrupted), "finished" => Ok(Self::Finished), "quiet" => Ok(Self::Quiet)]);

deep_contracts::record!(SessionStateV2Data {
    pub state: SessionStateV2DataState => req;
    pub cause: SessionStateV2DataCause => req;
} [req cause, req state]);

deep_contracts::record!(SessionStateV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStateKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStateV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(SessionStateV3DataEntry ["idle" => Ok(Self::Idle), "running" => Ok(Self::Running), "pass" => Ok(Self::Pass), "fail" => Ok(Self::Fail), "blocked" => Ok(Self::Blocked), "invalid" => Ok(Self::Invalid), "inconclusive" => Ok(Self::Inconclusive), "needs_you" => Ok(Self::NeedsYou), "stale" => Ok(Self::Stale)]);

deep_contracts::record!(SessionStateV3Data {
    pub state: SessionStateV2DataState => req;
    pub cause: SessionStateV2DataCause => req;
    pub entry: SessionStateV3DataEntry => req;
} [req cause, req entry, req state]);

deep_contracts::record!(SessionStateV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: SessionStateKind => req;
    pub subject: String => req, RULE_91;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionStateV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SetupStepKind;

impl Contract for SetupStepKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"setup.step\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"setup.step\"");
    }
}

deep_contracts::record!(SetupStepData {
    pub step: String => req, RULE_6;
    pub agent: Option<String> => req, RULE_16;
} [req agent, req step]);

deep_contracts::record!(SetupStep {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SetupStepKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SetupStepData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SourceCalledKind;

impl Contract for SourceCalledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"source.called\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"source.called\"");
    }
}

deep_contracts::enumeration!(SourceCalledDataOutcome ["answered" => Ok(Self::Answered), "timeout" => Ok(Self::Timeout), "unreachable" => Ok(Self::Unreachable)]);

deep_contracts::record!(SourceCalledData {
    pub source: String => req, RULE_345;
    pub host: String => req, RULE_6;
    pub outcome: SourceCalledDataOutcome => req;
    pub status: i64 => opt, RULE_347;
    pub ms: i64 => req, RULE_4;
    pub bytes: i64 => req, RULE_4;
} [req bytes, req host, req ms, req outcome, req source, opt status]);

deep_contracts::record!(SourceCalled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SourceCalledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SourceCalledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SpendApprovedKind;

impl Contract for SpendApprovedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"spend.approved\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"spend.approved\"");
    }
}

deep_contracts::enumeration!(SpendApprovedDataScopeKind ["issue" => Ok(Self::Issue), "resource" => Ok(Self::Resource), "project" => Ok(Self::Project), "work" => Ok(Self::Work)]);

deep_contracts::record!(SpendApprovedDataScope {
    pub kind: SpendApprovedDataScopeKind => req;
    pub r#ref: String => req "ref", RULE_6;
} [req kind, req r#ref "ref"]);

deep_contracts::enumeration!(SpendApprovedDataVia ["card" => Ok(Self::Card), "inbox" => Ok(Self::Inbox)]);

deep_contracts::record!(SpendApprovedData {
    pub scope: SpendApprovedDataScope => req;
    pub cap_usd: f64 => req, RULE_4;
    pub ends: i64 => req, RULE_4;
    pub via: SpendApprovedDataVia => req;
} [req cap_usd, req ends, req scope, req via]);

deep_contracts::record!(SpendApproved {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SpendApprovedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpendApprovedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SpendApprovedV2Data {
    pub scope: SpendApprovedDataScope => req;
    pub runs: i64 => opt, RULE_5;
    pub cap_usd: f64 => req, RULE_4;
    pub ends: i64 => req, RULE_4;
    pub via: SpendApprovedDataVia => req;
} [req cap_usd, req ends, opt runs, req scope, req via]);

deep_contracts::record!(SpendApprovedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: SpendApprovedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpendApprovedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(SpendApprovedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: SpendApprovedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpendApprovedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
    pub subject: String => opt, RULE_106;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SpendAskedKind;

impl Contract for SpendAskedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"spend.asked\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"spend.asked\"");
    }
}

deep_contracts::enumeration!(SpendAskedDataBecause ["raise" => Ok(Self::Raise), "rerun" => Ok(Self::Rerun), "uncovered" => Ok(Self::Uncovered)]);

deep_contracts::record!(SpendAskedData {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub inputs: String => req, RULE_100;
    pub issue: String => req, RULE_6;
    pub resource: Option<String> => req, RULE_14;
    pub usd: f64 => req, RULE_4;
    pub ask: String => req, RULE_116;
    pub because: SpendAskedDataBecause => req;
    pub budgets: Vec<String> => req, RULE_299;
} [req ask, req because, req budgets, req check, req inputs, req issue, req resource, req run, req usd]);

deep_contracts::record!(SpendAsked {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SpendAskedKind => req;
    pub subject: String => req, RULE_145;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpendAskedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SpendChargedKind;

impl Contract for SpendChargedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"spend.charged\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"spend.charged\"");
    }
}

deep_contracts::record!(SpendChargedData {
    pub run: String => req, RULE_145;
    pub usd: f64 => req, RULE_4;
} [req run, req usd]);

deep_contracts::record!(SpendCharged {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SpendChargedKind => req;
    pub subject: String => req, RULE_145;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpendChargedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SpendReservedKind;

impl Contract for SpendReservedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"spend.reserved\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"spend.reserved\"");
    }
}

deep_contracts::record!(SpendReservedDataBudgetsItem {
    pub budget: String => req, RULE_0;
    pub usd: f64 => req, RULE_4;
} [req budget, req usd]);

deep_contracts::record!(SpendReservedData {
    pub run: String => req, RULE_145;
    pub check: String => req, RULE_6;
    pub inputs: String => req, RULE_100;
    pub issue: String => req, RULE_6;
    pub resource: Option<String> => req, RULE_14;
    pub budgets: Vec<SpendReservedDataBudgetsItem> => req, RULE_80;
    pub ask: Option<String> => req, RULE_277;
    pub decision: Option<String> => req, RULE_281;
} [req ask, req budgets, req check, req decision, req inputs, req issue, req resource, req run]);

deep_contracts::record!(SpendReserved {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SpendReservedKind => req;
    pub subject: String => req, RULE_145;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpendReservedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SpoolRefusedKind;

impl Contract for SpoolRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"spool.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"spool.refused\"");
    }
}

deep_contracts::record!(SpoolRefusedData {
    pub file: String => req, RULE_6;
    pub offset: i64 => req, RULE_4;
    pub reason: String => req, RULE_6;
} [req file, req offset, req reason]);

deep_contracts::record!(SpoolRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SpoolRefusedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SpoolRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StackServedKind;

impl Contract for StackServedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"stack.served\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"stack.served\"");
    }
}

deep_contracts::enumeration!(StackServedDataStepsItemStep ["services" => Ok(Self::Services), "install" => Ok(Self::Install), "migrate" => Ok(Self::Migrate), "seed" => Ok(Self::Seed), "clone" => Ok(Self::Clone), "app" => Ok(Self::App)]);

deep_contracts::enumeration!(StackServedDataStepsItemStatus ["ran" => Ok(Self::Ran), "reused" => Ok(Self::Reused)]);

deep_contracts::record!(StackServedDataStepsItemProduct {
    pub name: String => req, RULE_6;
    pub key: String => req, RULE_6;
} [req key, req name]);

deep_contracts::record!(StackServedDataStepsItem {
    pub step: StackServedDataStepsItemStep => req;
    pub status: StackServedDataStepsItemStatus => req;
    pub key: Option<String> => req, RULE_16;
    pub ms: i64 => req, RULE_4;
    pub product: StackServedDataStepsItemProduct => opt;
} [req key, req ms, opt product, req status, req step]);

deep_contracts::record!(StackServedDataCachesItem {
    pub path: String => req, RULE_6;
    pub digest: String => req, RULE_6;
} [req digest, req path]);

deep_contracts::record!(StackServedDataImagesItem {
    pub service: String => req, RULE_6;
    pub image: String => req, RULE_6;
    pub context_digest: String => req, RULE_6;
    pub built: bool => req;
} [req built, req context_digest, req image, req service]);

deep_contracts::record!(StackServedDataMountsItem {
    pub service: String => req, RULE_6;
    pub source: String => req, RULE_6;
    pub target: String => req, RULE_6;
} [req service, req source, req target]);

deep_contracts::record!(StackServedData {
    pub run: String => req, RULE_145;
    pub stack: String => req, RULE_145;
    pub project: String => opt, RULE_6;
    pub checkout: String => req, RULE_6;
    pub ports: std::collections::BTreeMap<String, i64> => req, RULE_356;
    pub ready_ms: i64 => req, RULE_4;
    pub steps: Vec<StackServedDataStepsItem> => req, RULE_357;
    pub caches: Vec<StackServedDataCachesItem> => req, RULE_56;
    pub images: Vec<StackServedDataImagesItem> => req, RULE_56;
    pub mounts: Vec<StackServedDataMountsItem> => req, RULE_56;
} [req caches, req checkout, req images, req mounts, req ports, opt project, req ready_ms, req run, req stack, req steps]);

deep_contracts::record!(StackServed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StackServedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StackServedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StackWaitingKind;

impl Contract for StackWaitingKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"stack.waiting\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"stack.waiting\"");
    }
}

deep_contracts::record!(StackWaitingData {
    pub claim: String => req, RULE_162;
    pub check: String => req, RULE_6;
    pub wait_ms: i64 => req, RULE_4;
    pub expected_ms: i64 => req, RULE_4;
} [req check, req claim, req expected_ms, req wait_ms]);

deep_contracts::record!(StackWaiting {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StackWaitingKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StackWaitingData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StagedUndoneKind;

impl Contract for StagedUndoneKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"staged.undone\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"staged.undone\"");
    }
}

deep_contracts::enumeration!(StagedUndoneWriter ["app" => Ok(Self::App), "cli" => Ok(Self::Cli)]);

deep_contracts::record!(StagedUndoneData {
    pub staged: String => req, RULE_359;
    pub folders: Vec<String> => req, RULE_99;
    pub files: Vec<String> => req, RULE_13;
} [req files, req folders, req staged]);

deep_contracts::record!(StagedUndone {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StagedUndoneKind => req;
    pub writer: StagedUndoneWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StagedUndoneData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StartApprovalKind;

impl Contract for StartApprovalKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"start.approval\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"start.approval\"");
    }
}

deep_contracts::record!(StartApprovalDataSandboxValueWalls {
    pub writes: bool => req;
    pub credentials: bool => req;
    pub network: bool => req;
} [req credentials, req network, req writes]);

deep_contracts::record!(StartApprovalDataSandboxValue {
    pub sandboxed: bool => req;
    pub walls: StartApprovalDataSandboxValueWalls => req;
} [req sandboxed, req walls]);

deep_contracts::record!(StartApprovalData {
    pub ask: String => req, RULE_116;
    pub repo: String => req, RULE_6;
    pub issues: Vec<i64> => req, RULE_360;
    pub agents: Vec<String> => req, RULE_121;
    pub homes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub at_once: i64 => req, RULE_300;
    pub plan_share: f64 => req, RULE_318;
    pub until: Option<i64> => req, RULE_94;
    pub hosts: Vec<String> => req, RULE_13;
    pub sandbox: std::collections::BTreeMap<String, StartApprovalDataSandboxValue> => req, RULE_72;
} [req agents, req ask, req at_once, req homes, req hosts, req issues, req modes, req plan_share, req repo, req sandbox, req until]);

deep_contracts::record!(StartApproval {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StartApprovalKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartApprovalData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(StartApprovalV2DataRuleRolesItem ["OWNER" => Ok(Self::Owner), "MEMBER" => Ok(Self::Member), "COLLABORATOR" => Ok(Self::Collaborator)]);

deep_contracts::record!(StartApprovalV2DataRule {
    pub words: String => req, RULE_6;
    pub labels: Vec<String> => req, RULE_13;
    pub milestone: Option<String> => req, RULE_14;
    pub epic: Option<i64> => req, RULE_37;
    pub roles: Vec<StartApprovalV2DataRuleRolesItem> => req, RULE_80;
} [req epic, req labels, req milestone, req roles, req words]);

deep_contracts::record!(StartApprovalV2Data {
    pub ask: String => req, RULE_116;
    pub repo: String => req, RULE_6;
    pub issues: Vec<i64> => req, RULE_362;
    pub rule: StartApprovalV2DataRule => req;
    pub agents: Vec<String> => req, RULE_121;
    pub homes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub at_once: i64 => req, RULE_300;
    pub plan_share: f64 => req, RULE_318;
    pub until: Option<i64> => req, RULE_94;
    pub hosts: Vec<String> => req, RULE_13;
    pub sandbox: std::collections::BTreeMap<String, StartApprovalDataSandboxValue> => req, RULE_72;
} [req agents, req ask, req at_once, req homes, req hosts, req issues, req modes, req plan_share, req repo, req rule, req sandbox, req until]);

deep_contracts::record!(StartApprovalV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: StartApprovalKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartApprovalV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(StartApprovalV3Data {
    pub ask: String => req, RULE_116;
    pub repo: String => req, RULE_6;
    pub issues: Vec<i64> => req, RULE_362;
    pub rule: Option<StartApprovalV2DataRule> => req;
    pub agents: Vec<String> => req, RULE_121;
    pub homes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub at_once: i64 => req, RULE_300;
    pub plan_share: f64 => req, RULE_318;
    pub until: Option<i64> => req, RULE_94;
    pub check_wait_ms: i64 => req, RULE_4;
    pub hosts: Vec<String> => req, RULE_13;
    pub sandbox: std::collections::BTreeMap<String, StartApprovalDataSandboxValue> => req, RULE_72;
} [req agents, req ask, req at_once, req check_wait_ms, req homes, req hosts, req issues, req modes, req plan_share, req repo, req rule, req sandbox, req until]);

deep_contracts::record!(StartApprovalV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: StartApprovalKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartApprovalV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(StartApprovalV4Data {
    pub ask: String => req, RULE_116;
    pub repo: String => req, RULE_6;
    pub issues: Vec<i64> => req, RULE_362;
    pub rule: Option<StartApprovalV2DataRule> => req;
    pub agents: Vec<String> => req, RULE_121;
    pub homes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub at_once: i64 => req, RULE_300;
    pub plan_share: f64 => req, RULE_318;
    pub until: Option<i64> => req, RULE_94;
    pub check_wait_ms: i64 => req, RULE_4;
    pub hosts: Vec<String> => req, RULE_13;
    pub sandbox: std::collections::BTreeMap<String, StartApprovalDataSandboxValue> => req, RULE_72;
    pub attempts: i64 => opt, RULE_300;
} [req agents, req ask, req at_once, opt attempts, req check_wait_ms, req homes, req hosts, req issues, req modes, req plan_share, req repo, req rule, req sandbox, req until]);

deep_contracts::record!(StartApprovalV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: StartApprovalKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartApprovalV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(StartApprovalV5DataReferenceKind ["program" => Ok(Self::Program), "recording" => Ok(Self::Recording), "implementation" => Ok(Self::Implementation)]);

deep_contracts::record!(StartApprovalV5DataReference {
    pub kind: StartApprovalV5DataReferenceKind => req;
    pub handle: String => req, RULE_364;
    pub name: String => req, RULE_6;
    pub command: String => req, RULE_6;
    pub runs: Option<String> => req, RULE_14;
    pub file: Option<String> => req, RULE_14;
} [req command, req file, req handle, req kind, req name, req runs]);

deep_contracts::record!(StartApprovalV5Data {
    pub ask: String => req, RULE_116;
    pub repo: String => req, RULE_6;
    pub issues: Vec<i64> => req, RULE_362;
    pub rule: Option<StartApprovalV2DataRule> => req;
    pub agents: Vec<String> => req, RULE_121;
    pub homes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub modes: std::collections::BTreeMap<String, String> => req, RULE_361;
    pub at_once: i64 => req, RULE_300;
    pub plan_share: f64 => req, RULE_318;
    pub until: Option<i64> => req, RULE_94;
    pub check_wait_ms: i64 => req, RULE_4;
    pub hosts: Vec<String> => req, RULE_13;
    pub sandbox: std::collections::BTreeMap<String, StartApprovalDataSandboxValue> => req, RULE_72;
    pub attempts: i64 => opt, RULE_300;
    pub reference: StartApprovalV5DataReference => req;
} [req agents, req ask, req at_once, opt attempts, req check_wait_ms, req homes, req hosts, req issues, req modes, req plan_share, req reference, req repo, req rule, req sandbox, req until]);

deep_contracts::record!(StartApprovalV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: StartApprovalKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartApprovalV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StartPausedKind;

impl Contract for StartPausedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"start.paused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"start.paused\"");
    }
}

deep_contracts::record!(StartPaused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StartPausedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionPausedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StartRefusedKind;

impl Contract for StartRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"start.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"start.refused\"");
    }
}

deep_contracts::enumeration!(StartRefusedDataBound ["approval" => Ok(Self::Approval), "set" => Ok(Self::Set), "agent" => Ok(Self::Agent), "mode" => Ok(Self::Mode), "end" => Ok(Self::End), "at_once" => Ok(Self::AtOnce), "plan_share" => Ok(Self::PlanShare), "version" => Ok(Self::Version), "caller" => Ok(Self::Caller)]);

deep_contracts::record!(StartRefusedData {
    pub caller: String => req, RULE_6;
    pub bound: StartRefusedDataBound => req;
    pub reason: String => req, RULE_6;
    pub repo: Option<String> => req, RULE_16;
    pub issue: Option<i64> => req, RULE_37;
    pub agent: Option<String> => req, RULE_16;
} [req agent, req bound, req caller, req issue, req reason, req repo]);

deep_contracts::record!(StartRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StartRefusedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(StartRefusedV2DataBound ["approval" => Ok(Self::Approval), "set" => Ok(Self::Set), "agent" => Ok(Self::Agent), "mode" => Ok(Self::Mode), "end" => Ok(Self::End), "at_once" => Ok(Self::AtOnce), "plan_share" => Ok(Self::PlanShare), "version" => Ok(Self::Version), "caller" => Ok(Self::Caller), "same_try" => Ok(Self::SameTry)]);

deep_contracts::record!(StartRefusedV2Data {
    pub caller: String => req, RULE_6;
    pub bound: StartRefusedV2DataBound => req;
    pub reason: String => req, RULE_6;
    pub repo: Option<String> => req, RULE_16;
    pub issue: Option<i64> => req, RULE_37;
    pub agent: Option<String> => req, RULE_16;
} [req agent, req bound, req caller, req issue, req reason, req repo]);

deep_contracts::record!(StartRefusedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: StartRefusedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartRefusedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StartSessionKind;

impl Contract for StartSessionKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"start.session\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"start.session\"");
    }
}

deep_contracts::record!(StartSessionData {
    pub run: String => req, RULE_145;
    pub session: String => req, RULE_6;
    pub agent: String => req, RULE_6;
} [req agent, req run, req session]);

deep_contracts::record!(StartSession {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StartSessionKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartSessionData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StartStartedKind;

impl Contract for StartStartedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"start.started\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"start.started\"");
    }
}

deep_contracts::record!(StartStartedData {
    pub run: String => req, RULE_145;
    pub ask: String => req, RULE_116;
    pub repo: String => req, RULE_6;
    pub issue: i64 => req, RULE_5;
    pub agent: String => req, RULE_6;
    pub version: String => req, RULE_6;
    pub home: String => req, RULE_6;
    pub mode: String => req, RULE_6;
    pub worktree: String => req, RULE_6;
    pub branch: String => req, RULE_6;
    pub base: String => req, RULE_112;
    pub sandbox: StartApprovalDataSandboxValue => req;
} [req agent, req ask, req base, req branch, req home, req issue, req mode, req repo, req run, req sandbox, req version, req worktree]);

deep_contracts::record!(StartStarted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StartStartedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StartStartedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StateReadKind;

impl Contract for StateReadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"state.read\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"state.read\"");
    }
}

deep_contracts::record!(StateReadDataReadingsItem {
    pub touch: String => req, RULE_6;
    pub source: String => req, RULE_6;
    pub digest: String => req, RULE_100;
} [req digest, req source, req touch]);

deep_contracts::record!(StateReadDataReadsItem {
    pub req: String => req, RULE_6;
    pub check: Option<String> => req, RULE_16;
    pub touches: Vec<String> => req, RULE_13;
} [req check, req req, req touches]);

deep_contracts::record!(StateReadData {
    pub workspace: String => req, RULE_366;
    pub task_ref: String => req, RULE_6;
    pub claim: Option<String> => req, RULE_16;
    pub readings: Vec<StateReadDataReadingsItem> => req;
    pub reads: Vec<StateReadDataReadsItem> => req;
} [req claim, req readings, req reads, req task_ref, req workspace]);

deep_contracts::record!(StateRead {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StateReadKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StateReadData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct StopHeldKind;

impl Contract for StopHeldKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"stop.held\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"stop.held\"");
    }
}

deep_contracts::record!(StopHeldData {
    pub session: String => req, RULE_129;
    pub stop: String => req, RULE_0;
    pub claim: Option<String> => req, RULE_283;
    pub total: i64 => req, RULE_4;
    pub question: i64 => req, RULE_4;
    pub slow: i64 => req, RULE_4;
    pub fast: i64 => req, RULE_4;
    pub snapshot_start: i64 => req, RULE_4;
    pub queue_wait: i64 => req, RULE_4;
    pub code_changing: bool => req;
    pub budget_cost: Vec<String> => req, RULE_13;
} [req budget_cost, req claim, req code_changing, req fast, req question, req queue_wait, req session, req slow, req snapshot_start, req stop, req total]);

deep_contracts::record!(StopHeld {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: StopHeldKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StopHeldData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(StoreItemData {
    pub key: String => req, RULE_6;
    pub generation: i64 => req, RULE_5;
    pub value: deep_contracts::Value => req;
    pub call: Option<String> => req, RULE_14;
} [req call, req generation, req key, req value]);

deep_contracts::record!(StoreItem {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: String => req, RULE_368;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_370;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: StoreItemData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SuggestionFiledKind;

impl Contract for SuggestionFiledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"suggestion.filed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"suggestion.filed\"");
    }
}

deep_contracts::enumeration!(SuggestionFiledDataWriter ["you" => Ok(Self::You), "shell" => Ok(Self::Shell), "record" => Ok(Self::Record), "agent" => Ok(Self::Agent), "plugin" => Ok(Self::Plugin)]);

deep_contracts::record!(SuggestionFiledData {
    pub suggestion: String => req, RULE_6;
    pub doc: String => req, RULE_175;
    pub item: String => req, RULE_304;
    pub writer: SuggestionFiledDataWriter => req;
    pub patch: String => req, RULE_0;
    pub base: i64 => req, RULE_4;
    pub ops: Vec<deep_contracts::Value> => req;
} [req base, req doc, req item, req ops, req patch, req suggestion, req writer]);

deep_contracts::record!(SuggestionFiled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SuggestionFiledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_118;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SuggestionFiledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct SuggestionSettledKind;

impl Contract for SuggestionSettledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"suggestion.settled\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"suggestion.settled\"");
    }
}

deep_contracts::enumeration!(SuggestionSettledWriter ["app" => Ok(Self::App), "core" => Ok(Self::Core)]);

deep_contracts::enumeration!(SuggestionSettledDataOutcome ["accepted" => Ok(Self::Accepted), "superseded" => Ok(Self::Superseded)]);

deep_contracts::record!(SuggestionSettledData {
    pub suggestion: String => req, RULE_6;
    pub outcome: SuggestionSettledDataOutcome => req;
    pub rev: i64 => req, RULE_4;
} [req outcome, req rev, req suggestion]);

deep_contracts::record!(SuggestionSettled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: SuggestionSettledKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: SuggestionSettledWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SuggestionSettledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TaskClosedKind;

impl Contract for TaskClosedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"task.closed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"task.closed\"");
    }
}

deep_contracts::record!(TaskClosedData {
    pub by_verdict: String => req, RULE_128;
} [req by_verdict]);

deep_contracts::record!(TaskClosed {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TaskClosedKind => req;
    pub subject: String => req, RULE_163;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TaskClosedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TaskCompletedKind;

impl Contract for TaskCompletedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"task.completed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"task.completed\"");
    }
}

deep_contracts::record!(TaskCompletedData {
    pub agent_task: String => req, RULE_6;
    pub title: String => req, RULE_6;
} [req agent_task, req title]);

deep_contracts::record!(TaskCompleted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TaskCompletedKind => req;
    pub subject: String => req, RULE_129;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TaskCompletedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TaskCreatedKind;

impl Contract for TaskCreatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"task.created\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"task.created\"");
    }
}

deep_contracts::record!(TaskCreatedData {
    pub task_ref: String => req, RULE_124;
    pub thread: String => req, RULE_6;
    pub owner: String => req, RULE_6;
    pub title: String => req, RULE_6;
} [req owner, req task_ref, req thread, req title]);

deep_contracts::record!(TaskCreated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TaskCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TaskCreatedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TaskWithdrawnKind;

impl Contract for TaskWithdrawnKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"task.withdrawn\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"task.withdrawn\"");
    }
}

deep_contracts::record!(TaskWithdrawn {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TaskWithdrawnKind => req;
    pub subject: String => req, RULE_163;
    pub writer: String => req, RULE_372;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: SessionPausedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TerminalRefusedKind;

impl Contract for TerminalRefusedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"terminal.refused\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"terminal.refused\"");
    }
}

deep_contracts::record!(TerminalRefusedData {
    pub terminal: String => req, RULE_374;
    pub pid: i64 => req, RULE_375;
} [req pid, req terminal]);

deep_contracts::record!(TerminalRefused {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TerminalRefusedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TerminalRefusedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterKind;

impl Contract for ToolAfterKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"tool.after\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"tool.after\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataShellKind;

impl Contract for ToolAfterDataShellKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"shell\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"shell\"");
    }
}

deep_contracts::record!(ToolAfterDataShell {
    pub kind: ToolAfterDataShellKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataReadKind;

impl Contract for ToolAfterDataReadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"read\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"read\"");
    }
}

deep_contracts::record!(ToolAfterDataRead {
    pub kind: ToolAfterDataReadKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataEditKind;

impl Contract for ToolAfterDataEditKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"edit\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"edit\"");
    }
}

deep_contracts::record!(ToolAfterDataEdit {
    pub kind: ToolAfterDataEditKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataWriteKind;

impl Contract for ToolAfterDataWriteKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"write\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"write\"");
    }
}

deep_contracts::record!(ToolAfterDataWrite {
    pub kind: ToolAfterDataWriteKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataSearchKind;

impl Contract for ToolAfterDataSearchKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"search\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"search\"");
    }
}

deep_contracts::record!(ToolAfterDataSearch {
    pub kind: ToolAfterDataSearchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataFetchKind;

impl Contract for ToolAfterDataFetchKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"fetch\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"fetch\"");
    }
}

deep_contracts::record!(ToolAfterDataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub struct ToolAfterDataMcpKind;

impl Contract for ToolAfterDataMcpKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"mcp\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"mcp\"");
    }
}

deep_contracts::record!(ToolAfterDataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
} [req command, req kind, req paths, req server, req tool]);

deep_contracts::record!(ToolAfterDataUnknown {
    pub kind: AgentStopV2DataUnknownCause => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
} [req command, req kind, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolAfterData {
    Shell(ToolAfterDataShell),
    Read(ToolAfterDataRead),
    Edit(ToolAfterDataEdit),
    Write(ToolAfterDataWrite),
    Search(ToolAfterDataSearch),
    Fetch(ToolAfterDataFetch),
    Mcp(ToolAfterDataMcp),
    Unknown(ToolAfterDataUnknown),
}

impl Contract for ToolAfterData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolAfterDataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolAfterDataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolAfterDataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolAfterDataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolAfterDataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolAfterDataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolAfterDataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolAfterDataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolAfter {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ToolAfterKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolAfterData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(ToolAfterV2DataShellOutcome ["ok" => Ok(Self::Ok), "failed" => Ok(Self::Failed)]);

deep_contracts::enumeration!(ToolAfterV2DataShellCause ["command_failed" => Ok(Self::CommandFailed), "tool_error" => Ok(Self::ToolError), "interrupted" => Ok(Self::Interrupted), "permission_denied" => Ok(Self::PermissionDenied), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(ToolAfterV2DataShell {
    pub kind: ToolAfterDataShellKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV2DataRead {
    pub kind: ToolAfterDataReadKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV2DataEdit {
    pub kind: ToolAfterDataEditKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV2DataWrite {
    pub kind: ToolAfterDataWriteKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV2DataSearch {
    pub kind: ToolAfterDataSearchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV2DataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV2DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, req server, opt signature, req tool]);

deep_contracts::record!(ToolAfterV2DataUnknown {
    pub kind: AgentStopV2DataUnknownCause => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, req outcome, opt owner, req paths, opt signature]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolAfterV2Data {
    Shell(ToolAfterV2DataShell),
    Read(ToolAfterV2DataRead),
    Edit(ToolAfterV2DataEdit),
    Write(ToolAfterV2DataWrite),
    Search(ToolAfterV2DataSearch),
    Fetch(ToolAfterV2DataFetch),
    Mcp(ToolAfterV2DataMcp),
    Unknown(ToolAfterV2DataUnknown),
}

impl Contract for ToolAfterV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolAfterV2DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolAfterV2DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolAfterV2DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolAfterV2DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolAfterV2DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolAfterV2DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolAfterV2DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolAfterV2DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolAfterV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolAfterKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolAfterV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolAfterV3DataShellNested {
    pub complete: bool => req;
    pub calls: i64 => opt, RULE_4;
} [opt calls, req complete]);

deep_contracts::record!(ToolAfterV3DataShell {
    pub kind: ToolAfterDataShellKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV3DataRead {
    pub kind: ToolAfterDataReadKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV3DataEdit {
    pub kind: ToolAfterDataEditKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV3DataWrite {
    pub kind: ToolAfterDataWriteKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV3DataSearch {
    pub kind: ToolAfterDataSearchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV3DataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV3DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, req server, opt signature, req tool]);

deep_contracts::record!(ToolAfterV3DataUnknown {
    pub kind: AgentStopV2DataUnknownCause => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
} [opt call, opt cause, req command, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolAfterV3Data {
    Shell(ToolAfterV3DataShell),
    Read(ToolAfterV3DataRead),
    Edit(ToolAfterV3DataEdit),
    Write(ToolAfterV3DataWrite),
    Search(ToolAfterV3DataSearch),
    Fetch(ToolAfterV3DataFetch),
    Mcp(ToolAfterV3DataMcp),
    Unknown(ToolAfterV3DataUnknown),
}

impl Contract for ToolAfterV3Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolAfterV3DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolAfterV3DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolAfterV3DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolAfterV3DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolAfterV3DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolAfterV3DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolAfterV3DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolAfterV3DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolAfterV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolAfterKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolAfterV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolAfterV4DataShell {
    pub kind: ToolAfterDataShellKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV4DataRead {
    pub kind: ToolAfterDataReadKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV4DataEdit {
    pub kind: ToolAfterDataEditKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV4DataWrite {
    pub kind: ToolAfterDataWriteKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV4DataSearch {
    pub kind: ToolAfterDataSearchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV4DataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

deep_contracts::record!(ToolAfterV4DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, req server, opt signature, req tool]);

deep_contracts::record!(ToolAfterV4DataUnknown {
    pub kind: AgentStopV2DataUnknownCause => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
} [opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, opt signature]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolAfterV4Data {
    Shell(ToolAfterV4DataShell),
    Read(ToolAfterV4DataRead),
    Edit(ToolAfterV4DataEdit),
    Write(ToolAfterV4DataWrite),
    Search(ToolAfterV4DataSearch),
    Fetch(ToolAfterV4DataFetch),
    Mcp(ToolAfterV4DataMcp),
    Unknown(ToolAfterV4DataUnknown),
}

impl Contract for ToolAfterV4Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolAfterV4DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolAfterV4DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolAfterV4DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolAfterV4DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolAfterV4DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolAfterV4DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolAfterV4DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolAfterV4DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolAfterV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolAfterKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolAfterV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolAfterV5DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub call: String => opt, RULE_6;
    pub outcome: ToolAfterV2DataShellOutcome => req;
    pub exit_code: Option<i64> => opt, RULE_376;
    pub signature: String => opt, RULE_96;
    pub cause: ToolAfterV2DataShellCause => opt;
    pub owner: AgentStopV3DataSignInRequiredOwner => opt;
    pub nested: ToolAfterV3DataShellNested => opt;
    pub error: String => opt, RULE_6;
    pub args: String => opt, RULE_100;
} [opt args, opt call, opt cause, req command, opt error, opt exit_code, req kind, opt nested, req outcome, opt owner, req paths, req server, opt signature, req tool]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolAfterV5Data {
    Shell(ToolAfterV4DataShell),
    Read(ToolAfterV4DataRead),
    Edit(ToolAfterV4DataEdit),
    Write(ToolAfterV4DataWrite),
    Search(ToolAfterV4DataSearch),
    Fetch(ToolAfterV4DataFetch),
    Mcp(ToolAfterV5DataMcp),
    Unknown(ToolAfterV4DataUnknown),
}

impl Contract for ToolAfterV5Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolAfterV4DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolAfterV4DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolAfterV4DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolAfterV4DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolAfterV4DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolAfterV4DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolAfterV5DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolAfterV4DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolAfterV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolAfterKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolAfterV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ToolBeforeKind;

impl Contract for ToolBeforeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"tool.before\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"tool.before\"");
    }
}

deep_contracts::record!(ToolBefore {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ToolBeforeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolAfterData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolBeforeV2DataShell {
    pub kind: ToolAfterDataShellKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV2DataRead {
    pub kind: ToolAfterDataReadKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV2DataEdit {
    pub kind: ToolAfterDataEditKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV2DataWrite {
    pub kind: ToolAfterDataWriteKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV2DataSearch {
    pub kind: ToolAfterDataSearchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV2DataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV2DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths, req server, req tool]);

deep_contracts::record!(ToolBeforeV2DataUnknown {
    pub kind: AgentStopV2DataUnknownCause => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
} [req command, req kind, opt late, opt matched, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolBeforeV2Data {
    Shell(ToolBeforeV2DataShell),
    Read(ToolBeforeV2DataRead),
    Edit(ToolBeforeV2DataEdit),
    Write(ToolBeforeV2DataWrite),
    Search(ToolBeforeV2DataSearch),
    Fetch(ToolBeforeV2DataFetch),
    Mcp(ToolBeforeV2DataMcp),
    Unknown(ToolBeforeV2DataUnknown),
}

impl Contract for ToolBeforeV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolBeforeV2DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolBeforeV2DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolBeforeV2DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolBeforeV2DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolBeforeV2DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolBeforeV2DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolBeforeV2DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolBeforeV2DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolBeforeV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolBeforeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolBeforeV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolBeforeV3DataShell {
    pub kind: ToolAfterDataShellKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV3DataRead {
    pub kind: ToolAfterDataReadKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV3DataEdit {
    pub kind: ToolAfterDataEditKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV3DataWrite {
    pub kind: ToolAfterDataWriteKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV3DataSearch {
    pub kind: ToolAfterDataSearchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

deep_contracts::record!(ToolBeforeV3DataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

deep_contracts::enumeration!(ToolBeforeV3DataMcpCounts ["read" => Ok(Self::Read), "change" => Ok(Self::Change), "send" => Ok(Self::Send), "destructive" => Ok(Self::Destructive)]);

deep_contracts::enumeration!(ToolBeforeV3DataMcpEffect ["push" => Ok(Self::Push), "merge" => Ok(Self::Merge), "dispatch" => Ok(Self::Dispatch), "send" => Ok(Self::Send), "delete" => Ok(Self::Delete)]);

deep_contracts::record!(ToolBeforeV3DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
    pub counts: ToolBeforeV3DataMcpCounts => req;
    pub effect: ToolBeforeV3DataMcpEffect => opt;
} [opt call, req command, req counts, opt effect, req kind, opt late, opt matched, req paths, req server, req tool]);

deep_contracts::record!(ToolBeforeV3DataUnknown {
    pub kind: AgentStopV2DataUnknownCause => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, req kind, opt late, opt matched, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolBeforeV3Data {
    Shell(ToolBeforeV3DataShell),
    Read(ToolBeforeV3DataRead),
    Edit(ToolBeforeV3DataEdit),
    Write(ToolBeforeV3DataWrite),
    Search(ToolBeforeV3DataSearch),
    Fetch(ToolBeforeV3DataFetch),
    Mcp(ToolBeforeV3DataMcp),
    Unknown(ToolBeforeV3DataUnknown),
}

impl Contract for ToolBeforeV3Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolBeforeV3DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolBeforeV3DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolBeforeV3DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolBeforeV3DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolBeforeV3DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolBeforeV3DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolBeforeV3DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolBeforeV3DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolBeforeV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolBeforeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolBeforeV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolBeforeV4DataFetch {
    pub kind: ToolAfterDataFetchKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub host: String => opt, RULE_6;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
} [opt call, req command, opt host, req kind, opt late, opt matched, req paths]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolBeforeV4Data {
    Shell(ToolBeforeV3DataShell),
    Read(ToolBeforeV3DataRead),
    Edit(ToolBeforeV3DataEdit),
    Write(ToolBeforeV3DataWrite),
    Search(ToolBeforeV3DataSearch),
    Fetch(ToolBeforeV4DataFetch),
    Mcp(ToolBeforeV3DataMcp),
    Unknown(ToolBeforeV3DataUnknown),
}

impl Contract for ToolBeforeV4Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolBeforeV3DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolBeforeV3DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolBeforeV3DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolBeforeV3DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolBeforeV3DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolBeforeV4DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolBeforeV3DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolBeforeV3DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolBeforeV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolBeforeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolBeforeV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(ToolBeforeV5DataMcp {
    pub kind: ToolAfterDataMcpKind => req;
    pub paths: Vec<String> => req, RULE_13;
    pub command: Option<String> => req, RULE_16;
    pub server: String => req, RULE_6;
    pub tool: String => req, RULE_6;
    pub source: String => opt, RULE_6;
    pub late: bool => opt;
    pub matched: Vec<String> => opt, RULE_13;
    pub call: String => opt, RULE_6;
    pub counts: ToolBeforeV3DataMcpCounts => req;
    pub effect: ToolBeforeV3DataMcpEffect => opt;
} [opt call, req command, req counts, opt effect, req kind, opt late, opt matched, req paths, req server, opt source, req tool]);

#[derive(Debug, Clone, PartialEq)]
pub enum ToolBeforeV5Data {
    Shell(ToolBeforeV3DataShell),
    Read(ToolBeforeV3DataRead),
    Edit(ToolBeforeV3DataEdit),
    Write(ToolBeforeV3DataWrite),
    Search(ToolBeforeV3DataSearch),
    Fetch(ToolBeforeV4DataFetch),
    Mcp(ToolBeforeV5DataMcp),
    Unknown(ToolBeforeV3DataUnknown),
}

impl Contract for ToolBeforeV5Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "kind")?.as_str() {
            "\"shell\"" => Ok(Self::Shell(<ToolBeforeV3DataShell as Contract>::read(node, at)?)),
            "\"read\"" => Ok(Self::Read(<ToolBeforeV3DataRead as Contract>::read(node, at)?)),
            "\"edit\"" => Ok(Self::Edit(<ToolBeforeV3DataEdit as Contract>::read(node, at)?)),
            "\"write\"" => Ok(Self::Write(<ToolBeforeV3DataWrite as Contract>::read(node, at)?)),
            "\"search\"" => Ok(Self::Search(<ToolBeforeV3DataSearch as Contract>::read(node, at)?)),
            "\"fetch\"" => Ok(Self::Fetch(<ToolBeforeV4DataFetch as Contract>::read(node, at)?)),
            "\"mcp\"" => Ok(Self::Mcp(<ToolBeforeV5DataMcp as Contract>::read(node, at)?)),
            "\"unknown\"" => Ok(Self::Unknown(<ToolBeforeV3DataUnknown as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/kind")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Shell(inner) => inner.write_json(out),
            Self::Read(inner) => inner.write_json(out),
            Self::Edit(inner) => inner.write_json(out),
            Self::Write(inner) => inner.write_json(out),
            Self::Search(inner) => inner.write_json(out),
            Self::Fetch(inner) => inner.write_json(out),
            Self::Mcp(inner) => inner.write_json(out),
            Self::Unknown(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(ToolBeforeV5 {
    pub v: AgentStopV5V => req;
    pub id: String => req, RULE_0;
    pub kind: ToolBeforeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolBeforeV5Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct ToolSpanKind;

impl Contract for ToolSpanKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"tool.span\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"tool.span\"");
    }
}

deep_contracts::record!(ToolSpanData {
    pub tool: String => req, RULE_6;
    pub tool_use_id: Option<String> => req, RULE_16;
    pub duration_ms: f64 => req, RULE_63;
    pub blocked_ms: Option<f64> => req, RULE_377;
    pub decision: Option<String> => req, RULE_16;
    pub reading: String => req, RULE_320;
} [req blocked_ms, req decision, req duration_ms, req reading, req tool, req tool_use_id]);

deep_contracts::record!(ToolSpan {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: ToolSpanKind => req;
    pub writer: String => req, RULE_324;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: ToolSpanData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TranscriptArchivedKind;

impl Contract for TranscriptArchivedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"transcript.archived\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"transcript.archived\"");
    }
}

deep_contracts::record!(TranscriptArchivedData {
    pub session: String => req, RULE_129;
    pub evidence: String => req, RULE_100;
} [req evidence, req session]);

deep_contracts::record!(TranscriptArchived {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TranscriptArchivedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TranscriptArchivedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(TranscriptArchivedV2DataSource {
    pub size: i64 => req, RULE_4;
    pub sha256: String => req, RULE_100;
} [req sha256, req size]);

deep_contracts::record!(TranscriptArchivedV2Data {
    pub session: String => req, RULE_129;
    pub evidence: String => req, RULE_100;
    pub source: TranscriptArchivedV2DataSource => req;
} [req evidence, req session, req source]);

deep_contracts::record!(TranscriptArchivedV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: TranscriptArchivedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TranscriptArchivedV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(TranscriptArchivedV3DataSource {
    pub size: i64 => req, RULE_4;
    pub sha256: String => req, RULE_100;
    pub stamp: String => req, RULE_15;
    pub ended: bool => req;
} [req ended, req sha256, req size, req stamp]);

deep_contracts::record!(TranscriptArchivedV3Data {
    pub session: String => req, RULE_129;
    pub evidence: String => req, RULE_100;
    pub source: TranscriptArchivedV3DataSource => req;
    pub parts: Vec<String> => req, RULE_214;
} [req evidence, req parts, req session, req source]);

deep_contracts::record!(TranscriptArchivedV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: TranscriptArchivedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TranscriptArchivedV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(TranscriptArchivedV4DataSource {
    pub size: i64 => req, RULE_4;
    pub sha256: String => req, RULE_100;
    pub stamp: String => req, RULE_15;
    pub ended: bool => req;
    pub continuable: bool => req;
} [req continuable, req ended, req sha256, req size, req stamp]);

deep_contracts::record!(TranscriptArchivedV4Data {
    pub session: String => req, RULE_129;
    pub evidence: String => req, RULE_100;
    pub source: TranscriptArchivedV4DataSource => req;
    pub parts: Vec<String> => req, RULE_214;
} [req evidence, req parts, req session, req source]);

deep_contracts::record!(TranscriptArchivedV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: TranscriptArchivedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TranscriptArchivedV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct TurnUsageKind;

impl Contract for TurnUsageKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"turn.usage\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"turn.usage\"");
    }
}

deep_contracts::record!(TurnUsageDataCostEstimated {
    pub basis: AgentStopV2CostEstimatedBasis => req;
    pub usd: f64 => req, RULE_63;
    pub rate_card: String => req, RULE_6;
} [req basis, req rate_card, req usd]);

deep_contracts::record!(TurnUsageDataCostUnpriced {
    pub basis: AgentStopV2CostUnpricedBasis => req;
} [req basis]);

#[derive(Debug, Clone, PartialEq)]
pub enum TurnUsageDataCost {
    Reported(RequestCostDataCost),
    Estimated(TurnUsageDataCostEstimated),
    Unpriced(TurnUsageDataCostUnpriced),
}

impl Contract for TurnUsageDataCost {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "basis")?.as_str() {
            "\"reported\"" => Ok(Self::Reported(<RequestCostDataCost as Contract>::read(node, at)?)),
            "\"estimated\"" => Ok(Self::Estimated(<TurnUsageDataCostEstimated as Contract>::read(node, at)?)),
            "\"unpriced\"" => Ok(Self::Unpriced(<TurnUsageDataCostUnpriced as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/basis")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Reported(inner) => inner.write_json(out),
            Self::Estimated(inner) => inner.write_json(out),
            Self::Unpriced(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(TurnUsageDataContext {
    pub used: i64 => req, RULE_4;
    pub window: i64 => req, RULE_5;
} [req used, req window]);

deep_contracts::record!(TurnUsageData {
    pub turn: String => req, RULE_6;
    pub model: String => req, RULE_6;
    pub covers: AdapterFactsStopUsageCovers => req;
    pub tokens: RequestCostDataTokens => req;
    pub cost: TurnUsageDataCost => req;
    pub context: TurnUsageDataContext => opt;
} [opt context, req cost, req covers, req model, req tokens, req turn]);

deep_contracts::record!(TurnUsage {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: TurnUsageKind => req;
    pub subject: String => req, RULE_91;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TurnUsageData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(TurnUsageV2DataTokens {
    pub input: i64 => req, RULE_4;
    pub cached: i64 => req, RULE_4;
    pub output: i64 => req, RULE_4;
    pub exact: bool => req;
    pub cache_write_5m: i64 => req, RULE_4;
    pub cache_write_1h: i64 => req, RULE_4;
} [req cache_write_1h, req cache_write_5m, req cached, req exact, req input, req output]);

deep_contracts::record!(TurnUsageV2DataCostEstimated {
    pub basis: AgentStopV2CostEstimatedBasis => req;
    pub usd: f64 => req, RULE_63;
    pub rate_card: String => req, RULE_6;
    pub at_least: AgentStopV2CountValueTrueExact => opt;
} [opt at_least, req basis, req rate_card, req usd]);

#[derive(Debug, Clone, PartialEq)]
pub enum TurnUsageV2DataCost {
    Reported(RequestCostDataCost),
    Estimated(TurnUsageV2DataCostEstimated),
    Unpriced(TurnUsageDataCostUnpriced),
}

impl Contract for TurnUsageV2DataCost {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "basis")?.as_str() {
            "\"reported\"" => Ok(Self::Reported(<RequestCostDataCost as Contract>::read(node, at)?)),
            "\"estimated\"" => Ok(Self::Estimated(<TurnUsageV2DataCostEstimated as Contract>::read(node, at)?)),
            "\"unpriced\"" => Ok(Self::Unpriced(<TurnUsageDataCostUnpriced as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/basis")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Reported(inner) => inner.write_json(out),
            Self::Estimated(inner) => inner.write_json(out),
            Self::Unpriced(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(TurnUsageV2Data {
    pub turn: String => req, RULE_6;
    pub model: String => req, RULE_6;
    pub covers: AdapterFactsStopUsageCovers => req;
    pub tokens: TurnUsageV2DataTokens => req;
    pub cost: TurnUsageV2DataCost => req;
    pub context: TurnUsageDataContext => opt;
} [opt context, req cost, req covers, req model, req tokens, req turn]);

deep_contracts::record!(TurnUsageV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: TurnUsageKind => req;
    pub subject: String => req, RULE_91;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: TurnUsageV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct UserAskKind;

impl Contract for UserAskKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"user.ask\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"user.ask\"");
    }
}

deep_contracts::enumeration!(UserAskDataFrom ["person" => Ok(Self::Person), "scheduled" => Ok(Self::Scheduled), "subagent" => Ok(Self::Subagent), "session" => Ok(Self::Session), "continuation" => Ok(Self::Continuation), "app" => Ok(Self::App), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(UserAskData {
    pub msg: i64 => req, RULE_4;
    pub text: String => req, RULE_15;
    pub tasks: Vec<String> => req, RULE_378;
    pub from: UserAskDataFrom => req;
    pub request: String => opt, RULE_380;
} [req from, req msg, opt request, req tasks, req text]);

deep_contracts::record!(UserAsk {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: UserAskKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: UserAskData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(UserAskV2DataFrom ["person" => Ok(Self::Person), "scheduled" => Ok(Self::Scheduled), "subagent" => Ok(Self::Subagent), "session" => Ok(Self::Session), "channel" => Ok(Self::Channel), "continuation" => Ok(Self::Continuation), "app" => Ok(Self::App), "unknown" => Ok(Self::Unknown)]);

deep_contracts::enumeration!(UserAskV2DataDisposition ["handled" => Ok(Self::Handled)]);

deep_contracts::record!(UserAskV2Data {
    pub msg: i64 => req, RULE_4;
    pub text: String => req, RULE_15;
    pub tasks: Vec<String> => req, RULE_378;
    pub from: UserAskV2DataFrom => req;
    pub sender: String => opt, RULE_6;
    pub server: String => opt, RULE_6;
    pub request: String => opt, RULE_380;
    pub disposition: UserAskV2DataDisposition => opt;
} [opt disposition, req from, req msg, opt request, opt sender, opt server, req tasks, req text]);

deep_contracts::record!(UserAskV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: UserAskKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AgentStopWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: UserAskV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct UtilityCalledKind;

impl Contract for UtilityCalledKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"utility.called\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"utility.called\"");
    }
}

deep_contracts::enumeration!(UtilityCalledDataTask ["title" => Ok(Self::Title), "summary" => Ok(Self::Summary)]);

deep_contracts::enumeration!(UtilityCalledDataEndpoint ["http_chat" => Ok(Self::HttpChat), "http_messages" => Ok(Self::HttpMessages), "local_http" => Ok(Self::LocalHttp)]);

deep_contracts::record!(UtilityCalledDataUsage {
    pub input: i64 => req, RULE_4;
    pub output: i64 => req, RULE_4;
} [req input, req output]);

deep_contracts::record!(UtilityCalledData {
    pub run: String => req, RULE_145;
    pub task: UtilityCalledDataTask => req;
    pub endpoint: UtilityCalledDataEndpoint => req;
    pub model: String => req, RULE_6;
    pub usage: UtilityCalledDataUsage => req;
} [req endpoint, req model, req run, req task, req usage]);

deep_contracts::record!(UtilityCalled {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: UtilityCalledKind => req;
    pub subject: String => opt, RULE_340;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: UtilityCalledData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct VariantSpentKind;

impl Contract for VariantSpentKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"variant.spent\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"variant.spent\"");
    }
}

deep_contracts::enumeration!(VariantSpentDataNamed ["digest" => Ok(Self::Digest), "checkout" => Ok(Self::Checkout)]);

deep_contracts::record!(VariantSpentData {
    pub task_ref: String => req, RULE_6;
    pub check: String => req, RULE_6;
    pub variant: i64 => req, RULE_5;
    pub digests: Vec<String> => req, RULE_214;
    pub call: String => req, RULE_6;
    pub named: VariantSpentDataNamed => req;
} [req call, req check, req digests, req named, req task_ref, req variant]);

deep_contracts::record!(VariantSpent {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: VariantSpentKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: VariantSpentData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(VerdictMadeRequirementsItemRuns {
    pub clean: i64 => req, RULE_172;
    pub needed: i64 => req, RULE_172;
    pub counted: Vec<String> => req, RULE_383;
} [req clean, req counted, req needed]);

deep_contracts::enumeration!(VerdictMadeRequirementsItemProof ["statement" => Ok(Self::Statement), "static_check" => Ok(Self::StaticCheck), "test_run" => Ok(Self::TestRun), "journey" => Ok(Self::Journey), "decision" => Ok(Self::Decision)]);

deep_contracts::record!(VerdictMadeRequirementsItem {
    pub req: String => req, RULE_382;
    pub outcome: DeadEndRecordedDataLinesItemOutcome => req;
    pub check: String => req, RULE_6;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub runs: VerdictMadeRequirementsItemRuns => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub evidence: Vec<String> => req, RULE_214;
    pub proof: VerdictMadeRequirementsItemProof => req;
    pub ask: String => opt, RULE_116;
} [opt ask, req check, req depth, req evidence, req oracle, req outcome, req points_to, req proof, req req, req runs, req smallest]);

pub type VerdictMadeRequirements = Vec<VerdictMadeRequirementsItem>;

deep_contracts::record!(VerdictMadeKey {
    pub commit: String => req, RULE_112;
    pub doc_revisions: Vec<String> => req, RULE_13;
    pub check_digests: Vec<String> => req, RULE_384;
    pub state_digests: Vec<String> => req, RULE_214;
    pub environment: String => req, RULE_6;
    pub tools: Vec<String> => req, RULE_13;
} [req check_digests, req commit, req doc_revisions, req environment, req state_digests, req tools]);

#[derive(Debug, Clone, PartialEq)]
pub struct VerdictMadeKind;

impl Contract for VerdictMadeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"verdict.made\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"verdict.made\"");
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct VerdictMadeDataPassOutcome;

impl Contract for VerdictMadeDataPassOutcome {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"PASS\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"PASS\"");
    }
}

deep_contracts::record!(VerdictMadeDataPassRequirementsItem {
    pub req: String => req, RULE_382;
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub check: String => req, RULE_6;
    pub depth: String => req, RULE_6;
    pub oracle: CheckOracle => req;
    pub runs: VerdictMadeRequirementsItemRuns => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub evidence: Vec<String> => req, RULE_214;
    pub proof: VerdictMadeRequirementsItemProof => req;
    pub ask: String => opt, RULE_116;
} [opt ask, req check, req depth, req evidence, req oracle, req outcome, req points_to, req proof, req req, req runs, req smallest]);

deep_contracts::record!(VerdictMadeDataPass {
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeDataPassRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

#[derive(Debug, Clone, PartialEq)]
pub struct VerdictMadeDataFailOutcome;

impl Contract for VerdictMadeDataFailOutcome {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"FAIL\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"FAIL\"");
    }
}

deep_contracts::record!(VerdictMadeDataFail {
    pub outcome: VerdictMadeDataFailOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

#[derive(Debug, Clone, PartialEq)]
pub struct VerdictMadeDataInvalidOutcome;

impl Contract for VerdictMadeDataInvalidOutcome {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"INVALID\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"INVALID\"");
    }
}

deep_contracts::record!(VerdictMadeDataInvalid {
    pub outcome: VerdictMadeDataInvalidOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

deep_contracts::record!(VerdictMadeDataBlocked {
    pub outcome: PromiseBlockedDataStatus => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

#[derive(Debug, Clone, PartialEq)]
pub struct VerdictMadeDataInconclusiveOutcome;

impl Contract for VerdictMadeDataInconclusiveOutcome {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"INCONCLUSIVE\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"INCONCLUSIVE\"");
    }
}

deep_contracts::record!(VerdictMadeDataInconclusive {
    pub outcome: VerdictMadeDataInconclusiveOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

#[derive(Debug, Clone, PartialEq)]
pub enum VerdictMadeData {
    Pass(VerdictMadeDataPass),
    Fail(VerdictMadeDataFail),
    Invalid(VerdictMadeDataInvalid),
    Blocked(VerdictMadeDataBlocked),
    Inconclusive(VerdictMadeDataInconclusive),
}

impl Contract for VerdictMadeData {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "outcome")?.as_str() {
            "\"PASS\"" => Ok(Self::Pass(<VerdictMadeDataPass as Contract>::read(node, at)?)),
            "\"FAIL\"" => Ok(Self::Fail(<VerdictMadeDataFail as Contract>::read(node, at)?)),
            "\"INVALID\"" => Ok(Self::Invalid(<VerdictMadeDataInvalid as Contract>::read(node, at)?)),
            "\"BLOCKED\"" => Ok(Self::Blocked(<VerdictMadeDataBlocked as Contract>::read(node, at)?)),
            "\"INCONCLUSIVE\"" => Ok(Self::Inconclusive(<VerdictMadeDataInconclusive as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/outcome")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Pass(inner) => inner.write_json(out),
            Self::Fail(inner) => inner.write_json(out),
            Self::Invalid(inner) => inner.write_json(out),
            Self::Blocked(inner) => inner.write_json(out),
            Self::Inconclusive(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(VerdictMade {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: VerdictMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: VerdictMadeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type VerdictMadeV2Requirements = Vec<VerdictMadeRequirementsItem>;

pub type VerdictMadeV2Key = VerdictMadeKey;

deep_contracts::enumeration!(VerdictMadeV2DataPassWhyItemReason ["untrusted_project" => Ok(Self::UntrustedProject), "target_unresolved" => Ok(Self::TargetUnresolved), "threshold_without_unit" => Ok(Self::ThresholdWithoutUnit), "open_items" => Ok(Self::OpenItems), "option_switched" => Ok(Self::OptionSwitched), "denied_call_ran" => Ok(Self::DeniedCallRan), "checks_not_started" => Ok(Self::ChecksNotStarted), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(VerdictMadeV2DataPassWhyItem {
    pub reason: VerdictMadeV2DataPassWhyItemReason => req;
    pub text: String => req, RULE_6;
} [req reason, req text]);

deep_contracts::record!(VerdictMadeV2DataPass {
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeDataPassRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV2DataFail {
    pub outcome: VerdictMadeDataFailOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV2DataInvalid {
    pub outcome: VerdictMadeDataInvalidOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV2DataBlocked {
    pub outcome: PromiseBlockedDataStatus => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV2DataInconclusive {
    pub outcome: VerdictMadeDataInconclusiveOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
} [req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

#[derive(Debug, Clone, PartialEq)]
pub enum VerdictMadeV2Data {
    Pass(VerdictMadeV2DataPass),
    Fail(VerdictMadeV2DataFail),
    Invalid(VerdictMadeV2DataInvalid),
    Blocked(VerdictMadeV2DataBlocked),
    Inconclusive(VerdictMadeV2DataInconclusive),
}

impl Contract for VerdictMadeV2Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "outcome")?.as_str() {
            "\"PASS\"" => Ok(Self::Pass(<VerdictMadeV2DataPass as Contract>::read(node, at)?)),
            "\"FAIL\"" => Ok(Self::Fail(<VerdictMadeV2DataFail as Contract>::read(node, at)?)),
            "\"INVALID\"" => Ok(Self::Invalid(<VerdictMadeV2DataInvalid as Contract>::read(node, at)?)),
            "\"BLOCKED\"" => Ok(Self::Blocked(<VerdictMadeV2DataBlocked as Contract>::read(node, at)?)),
            "\"INCONCLUSIVE\"" => Ok(Self::Inconclusive(<VerdictMadeV2DataInconclusive as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/outcome")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Pass(inner) => inner.write_json(out),
            Self::Fail(inner) => inner.write_json(out),
            Self::Invalid(inner) => inner.write_json(out),
            Self::Blocked(inner) => inner.write_json(out),
            Self::Inconclusive(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(VerdictMadeV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: VerdictMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: VerdictMadeV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type VerdictMadeV3Requirements = Vec<VerdictMadeRequirementsItem>;

pub type VerdictMadeV3Key = VerdictMadeKey;

deep_contracts::record!(VerdictMadeV3DataPassDirectivesItem {
    pub file: String => req, RULE_6;
    pub line: i64 => req, RULE_49;
    pub directive: String => req, RULE_6;
    pub hid: Vec<String> => req, RULE_13;
} [req directive, req file, req hid, req line]);

deep_contracts::record!(VerdictMadeV3DataPass {
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeDataPassRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV3DataFail {
    pub outcome: VerdictMadeDataFailOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV3DataInvalid {
    pub outcome: VerdictMadeDataInvalidOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV3DataBlocked {
    pub outcome: PromiseBlockedDataStatus => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV3DataInconclusive {
    pub outcome: VerdictMadeDataInconclusiveOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict, opt why]);

#[derive(Debug, Clone, PartialEq)]
pub enum VerdictMadeV3Data {
    Pass(VerdictMadeV3DataPass),
    Fail(VerdictMadeV3DataFail),
    Invalid(VerdictMadeV3DataInvalid),
    Blocked(VerdictMadeV3DataBlocked),
    Inconclusive(VerdictMadeV3DataInconclusive),
}

impl Contract for VerdictMadeV3Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "outcome")?.as_str() {
            "\"PASS\"" => Ok(Self::Pass(<VerdictMadeV3DataPass as Contract>::read(node, at)?)),
            "\"FAIL\"" => Ok(Self::Fail(<VerdictMadeV3DataFail as Contract>::read(node, at)?)),
            "\"INVALID\"" => Ok(Self::Invalid(<VerdictMadeV3DataInvalid as Contract>::read(node, at)?)),
            "\"BLOCKED\"" => Ok(Self::Blocked(<VerdictMadeV3DataBlocked as Contract>::read(node, at)?)),
            "\"INCONCLUSIVE\"" => Ok(Self::Inconclusive(<VerdictMadeV3DataInconclusive as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/outcome")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Pass(inner) => inner.write_json(out),
            Self::Fail(inner) => inner.write_json(out),
            Self::Invalid(inner) => inner.write_json(out),
            Self::Blocked(inner) => inner.write_json(out),
            Self::Inconclusive(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(VerdictMadeV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: VerdictMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: VerdictMadeV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type VerdictMadeV4Requirements = Vec<VerdictMadeRequirementsItem>;

pub type VerdictMadeV4Key = VerdictMadeKey;

deep_contracts::record!(VerdictMadeV4DataPassUnprovenItem {
    pub doc: String => req, RULE_175;
    pub entry: String => req, RULE_6;
    pub input: String => req, RULE_6;
} [req doc, req entry, req input]);

deep_contracts::record!(VerdictMadeV4DataPass {
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeDataPassRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
    pub unproven: Vec<VerdictMadeV4DataPassUnprovenItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, opt unproven, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV4DataFail {
    pub outcome: VerdictMadeDataFailOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
    pub unproven: Vec<VerdictMadeV4DataPassUnprovenItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, opt unproven, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV4DataInvalid {
    pub outcome: VerdictMadeDataInvalidOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
    pub unproven: Vec<VerdictMadeV4DataPassUnprovenItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, opt unproven, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV4DataBlocked {
    pub outcome: PromiseBlockedDataStatus => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
    pub unproven: Vec<VerdictMadeV4DataPassUnprovenItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, opt unproven, req verdict, opt why]);

deep_contracts::record!(VerdictMadeV4DataInconclusive {
    pub outcome: VerdictMadeDataInconclusiveOutcome => req;
    pub verdict: String => req, RULE_128;
    pub claim: String => req, RULE_162;
    pub reasons: Vec<String> => req, RULE_13;
    pub requirements: Vec<VerdictMadeRequirementsItem> => req;
    pub smallest: Option<String> => req, RULE_16;
    pub points_to: Option<String> => req, RULE_16;
    pub commit: String => req, RULE_112;
    pub key: VerdictMadeKey => req;
    pub why: Vec<VerdictMadeV2DataPassWhyItem> => opt;
    pub directives: Vec<VerdictMadeV3DataPassDirectivesItem> => opt;
    pub unproven: Vec<VerdictMadeV4DataPassUnprovenItem> => opt;
} [req claim, req commit, opt directives, req key, req outcome, req points_to, req reasons, req requirements, req smallest, opt unproven, req verdict, opt why]);

#[derive(Debug, Clone, PartialEq)]
pub enum VerdictMadeV4Data {
    Pass(VerdictMadeV4DataPass),
    Fail(VerdictMadeV4DataFail),
    Invalid(VerdictMadeV4DataInvalid),
    Blocked(VerdictMadeV4DataBlocked),
    Inconclusive(VerdictMadeV4DataInconclusive),
}

impl Contract for VerdictMadeV4Data {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "outcome")?.as_str() {
            "\"PASS\"" => Ok(Self::Pass(<VerdictMadeV4DataPass as Contract>::read(node, at)?)),
            "\"FAIL\"" => Ok(Self::Fail(<VerdictMadeV4DataFail as Contract>::read(node, at)?)),
            "\"INVALID\"" => Ok(Self::Invalid(<VerdictMadeV4DataInvalid as Contract>::read(node, at)?)),
            "\"BLOCKED\"" => Ok(Self::Blocked(<VerdictMadeV4DataBlocked as Contract>::read(node, at)?)),
            "\"INCONCLUSIVE\"" => Ok(Self::Inconclusive(<VerdictMadeV4DataInconclusive as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/outcome")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Pass(inner) => inner.write_json(out),
            Self::Fail(inner) => inner.write_json(out),
            Self::Invalid(inner) => inner.write_json(out),
            Self::Blocked(inner) => inner.write_json(out),
            Self::Inconclusive(inner) => inner.write_json(out),
        }
    }
}

deep_contracts::record!(VerdictMadeV4 {
    pub v: AgentStopV4V => req;
    pub id: String => req, RULE_0;
    pub kind: VerdictMadeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: VerdictMadeV4Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
pub type VerdictOutcome = LandingIntentDataOutcome;
} {}}

deep_contracts::hub! {{
pub type VerdictReason = VerdictMadeV2DataPassWhyItemReason;
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct VerdictStaleKind;

impl Contract for VerdictStaleKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"verdict.stale\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"verdict.stale\"");
    }
}

deep_contracts::record!(VerdictStaleData {
    pub verdict: String => req, RULE_128;
    pub because: String => req, RULE_6;
} [req because, req verdict]);

deep_contracts::record!(VerdictStale {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: VerdictStaleKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: VerdictStaleData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(VerdictRequirementRuns {
    pub clean: i64 => req, RULE_172;
    pub needed: i64 => req, RULE_172;
    pub counted: Vec<String> => req, RULE_386;
} [req clean, req counted, req needed]);

deep_contracts::record!(VerdictRequirement {
    pub req: String => req, RULE_385;
    pub outcome: DeadEndRecordedDataLinesItemOutcome => req;
    pub check: String => req, RULE_3;
    pub depth: String => req, RULE_3;
    pub oracle: CheckOracle => req;
    pub runs: VerdictRequirementRuns => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub evidence: Vec<String> => req, RULE_9;
    pub proof: VerdictMadeRequirementsItemProof => req;
    pub ask: String => opt, RULE_106;
} [opt ask, req check, req depth, req evidence, req oracle, req outcome, req points_to, req proof, req req, req runs, req smallest]);

deep_contracts::record!(VerdictPassed {
    pub req: String => req, RULE_385;
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub check: String => req, RULE_3;
    pub depth: String => req, RULE_3;
    pub oracle: CheckOracle => req;
    pub runs: VerdictRequirementRuns => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub evidence: Vec<String> => req, RULE_9;
    pub proof: VerdictMadeRequirementsItemProof => req;
    pub ask: String => opt, RULE_106;
} [opt ask, req check, req depth, req evidence, req oracle, req outcome, req points_to, req proof, req req, req runs, req smallest]);

deep_contracts::record!(VerdictKey {
    pub commit: String => req, RULE_268;
    pub doc_revisions: Vec<String> => req, RULE_40;
    pub check_digests: Vec<String> => req, RULE_388;
    pub state_digests: Vec<String> => req, RULE_9;
    pub environment: String => req, RULE_3;
    pub tools: Vec<String> => req, RULE_40;
} [req check_digests, req commit, req doc_revisions, req environment, req state_digests, req tools]);

deep_contracts::record!(VerdictPass {
    pub verdict: String => req, RULE_389;
    pub claim: String => req, RULE_390;
    pub outcome: VerdictMadeDataPassOutcome => req;
    pub reasons: Vec<String> => req, RULE_40;
    pub requirements: Vec<VerdictPassed> => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub commit: String => req, RULE_268;
    pub key: VerdictKey => req;
    pub checkout: String => req, RULE_3;
} [req checkout, req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

deep_contracts::record!(VerdictFail {
    pub verdict: String => req, RULE_389;
    pub claim: String => req, RULE_390;
    pub outcome: VerdictMadeDataFailOutcome => req;
    pub reasons: Vec<String> => req, RULE_40;
    pub requirements: Vec<VerdictRequirement> => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub commit: String => req, RULE_268;
    pub key: VerdictKey => req;
    pub checkout: String => req, RULE_3;
} [req checkout, req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

deep_contracts::record!(VerdictInvalid {
    pub verdict: String => req, RULE_389;
    pub claim: String => req, RULE_390;
    pub outcome: VerdictMadeDataInvalidOutcome => req;
    pub reasons: Vec<String> => req, RULE_40;
    pub requirements: Vec<VerdictRequirement> => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub commit: String => req, RULE_268;
    pub key: VerdictKey => req;
    pub checkout: String => req, RULE_3;
} [req checkout, req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

deep_contracts::record!(VerdictBlocked {
    pub verdict: String => req, RULE_389;
    pub claim: String => req, RULE_390;
    pub outcome: PromiseBlockedDataStatus => req;
    pub reasons: Vec<String> => req, RULE_40;
    pub requirements: Vec<VerdictRequirement> => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub commit: String => req, RULE_268;
    pub key: VerdictKey => req;
    pub checkout: String => req, RULE_3;
} [req checkout, req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

deep_contracts::record!(VerdictInconclusive {
    pub verdict: String => req, RULE_389;
    pub claim: String => req, RULE_390;
    pub outcome: VerdictMadeDataInconclusiveOutcome => req;
    pub reasons: Vec<String> => req, RULE_40;
    pub requirements: Vec<VerdictRequirement> => req;
    pub smallest: Option<String> => req;
    pub points_to: Option<String> => req;
    pub commit: String => req, RULE_268;
    pub key: VerdictKey => req;
    pub checkout: String => req, RULE_3;
} [req checkout, req claim, req commit, req key, req outcome, req points_to, req reasons, req requirements, req smallest, req verdict]);

#[derive(Debug, Clone, PartialEq)]
pub enum Verdict {
    Pass(VerdictPass),
    Fail(VerdictFail),
    Invalid(VerdictInvalid),
    Blocked(VerdictBlocked),
    Inconclusive(VerdictInconclusive),
}

impl Contract for Verdict {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match deep_contracts::tag(node, at, "outcome")?.as_str() {
            "\"PASS\"" => Ok(Self::Pass(<VerdictPass as Contract>::read(node, at)?)),
            "\"FAIL\"" => Ok(Self::Fail(<VerdictFail as Contract>::read(node, at)?)),
            "\"INVALID\"" => Ok(Self::Invalid(<VerdictInvalid as Contract>::read(node, at)?)),
            "\"BLOCKED\"" => Ok(Self::Blocked(<VerdictBlocked as Contract>::read(node, at)?)),
            "\"INCONCLUSIVE\"" => Ok(Self::Inconclusive(<VerdictInconclusive as Contract>::read(node, at)?)),
            other => Err(format!("{at}{}: {other} is not a listed tag", "/outcome")),
        }
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Self::Pass(inner) => inner.write_json(out),
            Self::Fail(inner) => inner.write_json(out),
            Self::Invalid(inner) => inner.write_json(out),
            Self::Blocked(inner) => inner.write_json(out),
            Self::Inconclusive(inner) => inner.write_json(out),
        }
    }
}
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WaiverEndedKind;

impl Contract for WaiverEndedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"waiver.ended\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"waiver.ended\"");
    }
}

deep_contracts::enumeration!(WaiverEndedDataWhy ["date" => Ok(Self::Date), "condition" => Ok(Self::Condition), "revoked" => Ok(Self::Revoked)]);

deep_contracts::record!(WaiverEndedData {
    pub waiver: String => req, RULE_0;
    pub why: WaiverEndedDataWhy => req;
} [req waiver, req why]);

deep_contracts::record!(WaiverEnded {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WaiverEndedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WaiverEndedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WaiverGrantedKind;

impl Contract for WaiverGrantedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"waiver.granted\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"waiver.granted\"");
    }
}

deep_contracts::record!(WaiverGrantedData {
    pub check: String => req, RULE_6;
    pub error: String => req, RULE_6;
    pub owner: String => req, RULE_6;
    pub approved_by: String => req, RULE_6;
    pub until: i64 => opt, RULE_4;
    pub condition: String => opt, RULE_6;
} [req approved_by, req check, opt condition, req error, req owner, opt until]);

deep_contracts::record!(WaiverGranted {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WaiverGrantedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WaiverGrantedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WikiReadKind;

impl Contract for WikiReadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"wiki.read\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"wiki.read\"");
    }
}

deep_contracts::record!(WikiReadData {
    pub source: String => req, RULE_6;
    pub count: i64 => req, RULE_4;
    pub last: Option<String> => req, RULE_16;
} [req count, req last, req source]);

deep_contracts::record!(WikiRead {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WikiReadKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WikiReadData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkAttemptKind;

impl Contract for WorkAttemptKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.attempt\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.attempt\"");
    }
}

deep_contracts::enumeration!(WorkAttemptDataStep ["started" => Ok(Self::Started), "ended" => Ok(Self::Ended)]);

deep_contracts::enumeration!(WorkAttemptDataCause ["none" => Ok(Self::None), "PASS" => Ok(Self::Pass), "landed with the budget window open" => Ok(Self::LandedWithTheBudgetWindowOpen), "gave up its slot" => Ok(Self::GaveUpItsSlot), "replaced by you" => Ok(Self::ReplacedByYou), "sent back past its rounds" => Ok(Self::SentBackPastItsRounds), "stalled" => Ok(Self::Stalled), "context full" => Ok(Self::ContextFull), "plan window or spend cap" => Ok(Self::PlanWindowOrSpendCap), "crashed or interrupted" => Ok(Self::CrashedOrInterrupted)]);

deep_contracts::record!(WorkAttemptData {
    pub ask: String => req, RULE_116;
    pub step: WorkAttemptDataStep => req;
    pub issue: i64 => req, RULE_5;
    pub attempt: i64 => req, RULE_5;
    pub run: String => req, RULE_145;
    pub agent: String => req, RULE_6;
    pub model: Option<String> => req, RULE_14;
    pub worktree: Option<String> => req, RULE_14;
    pub branch: Option<String> => req, RULE_14;
    pub reason: Option<String> => req, RULE_14;
    pub cause: WorkAttemptDataCause => req;
    pub verdict: Option<String> => req, RULE_14;
} [req agent, req ask, req attempt, req branch, req cause, req issue, req model, req reason, req run, req step, req verdict, req worktree]);

deep_contracts::record!(WorkAttempt {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkAttemptKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkAttemptData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(WorkAttemptV2DataCause ["none" => Ok(Self::None), "PASS" => Ok(Self::Pass), "landed with the budget window open" => Ok(Self::LandedWithTheBudgetWindowOpen), "landed with your call open" => Ok(Self::LandedWithYourCallOpen), "gave up its slot" => Ok(Self::GaveUpItsSlot), "replaced by you" => Ok(Self::ReplacedByYou), "sent back past its rounds" => Ok(Self::SentBackPastItsRounds), "stalled" => Ok(Self::Stalled), "context full" => Ok(Self::ContextFull), "plan window or spend cap" => Ok(Self::PlanWindowOrSpendCap), "crashed or interrupted" => Ok(Self::CrashedOrInterrupted)]);

deep_contracts::record!(WorkAttemptV2Data {
    pub ask: String => req, RULE_116;
    pub step: WorkAttemptDataStep => req;
    pub issue: i64 => req, RULE_5;
    pub attempt: i64 => req, RULE_5;
    pub run: String => req, RULE_145;
    pub agent: String => req, RULE_6;
    pub model: Option<String> => req, RULE_14;
    pub worktree: Option<String> => req, RULE_14;
    pub branch: Option<String> => req, RULE_14;
    pub reason: Option<String> => req, RULE_14;
    pub cause: WorkAttemptV2DataCause => req;
    pub verdict: Option<String> => req, RULE_14;
} [req agent, req ask, req attempt, req branch, req cause, req issue, req model, req reason, req run, req step, req verdict, req worktree]);

deep_contracts::record!(WorkAttemptV2 {
    pub v: AgentStopV2V => req;
    pub id: String => req, RULE_0;
    pub kind: WorkAttemptKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkAttemptV2Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(WorkAttemptV3DataCause ["none" => Ok(Self::None), "PASS" => Ok(Self::Pass), "landed with the budget window open" => Ok(Self::LandedWithTheBudgetWindowOpen), "landed with your call open" => Ok(Self::LandedWithYourCallOpen), "gave up its slot" => Ok(Self::GaveUpItsSlot), "replaced by you" => Ok(Self::ReplacedByYou), "sent back past its rounds" => Ok(Self::SentBackPastItsRounds), "stalled" => Ok(Self::Stalled), "context full" => Ok(Self::ContextFull), "plan window or spend cap" => Ok(Self::PlanWindowOrSpendCap), "crashed or interrupted" => Ok(Self::CrashedOrInterrupted), "passed in its race" => Ok(Self::PassedInItsRace), "replaced by a better score" => Ok(Self::ReplacedByABetterScore)]);

deep_contracts::record!(WorkAttemptV3Data {
    pub ask: String => req, RULE_116;
    pub step: WorkAttemptDataStep => req;
    pub issue: i64 => req, RULE_5;
    pub attempt: i64 => req, RULE_5;
    pub run: String => req, RULE_145;
    pub agent: String => req, RULE_6;
    pub model: Option<String> => req, RULE_14;
    pub worktree: Option<String> => req, RULE_14;
    pub branch: Option<String> => req, RULE_14;
    pub reason: Option<String> => req, RULE_14;
    pub cause: WorkAttemptV3DataCause => req;
    pub verdict: Option<String> => req, RULE_14;
    pub brief: Option<String> => req, RULE_110;
    pub score: Option<f64> => req, RULE_206;
    pub claim: Option<String> => req, RULE_283;
} [req agent, req ask, req attempt, req branch, req brief, req cause, req claim, req issue, req model, req reason, req run, req score, req step, req verdict, req worktree]);

deep_contracts::record!(WorkAttemptV3 {
    pub v: AgentStopV3V => req;
    pub id: String => req, RULE_0;
    pub kind: WorkAttemptKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkAttemptV3Data => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkBrokeKind;

impl Contract for WorkBrokeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.broke\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.broke\"");
    }
}

deep_contracts::enumeration!(WorkBrokeDataCause ["revert" => Ok(Self::Revert), "follow_up_fix" => Ok(Self::FollowUpFix), "is_it_done" => Ok(Self::IsItDone), "issue" => Ok(Self::Issue)]);

deep_contracts::record!(WorkBrokeData {
    pub ask: String => req, RULE_116;
    pub cause: WorkBrokeDataCause => req;
} [req ask, req cause]);

deep_contracts::record!(WorkBroke {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkBrokeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkBrokeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkComparedKind;

impl Contract for WorkComparedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.compared\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.compared\"");
    }
}

deep_contracts::enumeration!(WorkComparedDataCandidatesItemOutcome ["proposed" => Ok(Self::Proposed), "dropped" => Ok(Self::Dropped), "kept" => Ok(Self::Kept)]);

deep_contracts::record!(WorkComparedDataCandidatesItem {
    pub key: String => req, RULE_100;
    pub request: String => req, RULE_6;
    pub answer: Option<String> => req, RULE_14;
    pub check: Option<String> => req, RULE_14;
    pub sha256: Option<String> => req, RULE_110;
    pub outcome: WorkComparedDataCandidatesItemOutcome => req;
    pub why: Option<String> => req, RULE_14;
    pub result: Option<String> => req, RULE_278;
    pub against: Option<String> => req, RULE_278;
    pub decision: Option<String> => req, RULE_281;
} [req against, req answer, req check, req decision, req key, req outcome, req request, req result, req sha256, req why]);

deep_contracts::record!(WorkComparedData {
    pub ask: String => req, RULE_116;
    pub commit: String => req, RULE_112;
    pub reference: String => req, RULE_364;
    pub landed: Vec<String> => req, RULE_391;
    pub job: Option<String> => req, RULE_278;
    pub run: Option<String> => req, RULE_278;
    pub requests: i64 => req, RULE_4;
    pub more: i64 => req, RULE_4;
    pub refused: Option<String> => req, RULE_14;
    pub candidates: Vec<WorkComparedDataCandidatesItem> => req, RULE_171;
} [req ask, req candidates, req commit, req job, req landed, req more, req reference, req refused, req requests, req run]);

deep_contracts::record!(WorkCompared {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkComparedKind => req;
    pub subject: String => req, RULE_106;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkComparedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkDeliveryKind;

impl Contract for WorkDeliveryKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.delivery\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.delivery\"");
    }
}

deep_contracts::enumeration!(WorkDeliveryDataPhase ["recorded" => Ok(Self::Recorded), "asked" => Ok(Self::Asked), "claimed" => Ok(Self::Claimed), "sent" => Ok(Self::Sent), "tried" => Ok(Self::Tried), "gone" => Ok(Self::Gone), "refused" => Ok(Self::Refused), "unknown" => Ok(Self::Unknown)]);

deep_contracts::record!(WorkDeliveryData {
    pub key: String => req, RULE_6;
    pub task_ref: String => req, RULE_6;
    pub source: String => req, RULE_6;
    pub thread: String => req, RULE_6;
    pub phase: WorkDeliveryDataPhase => req;
    pub detail: deep_contracts::Value => req;
} [req detail, req key, req phase, req source, req task_ref, req thread]);

deep_contracts::record!(WorkDelivery {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkDeliveryKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkDeliveryData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
deep_contracts::enumeration!(WorkItemAuthorsItemRole ["owner" => Ok(Self::Owner), "collaborator" => Ok(Self::Collaborator), "outside" => Ok(Self::Outside)]);

deep_contracts::record!(WorkItemAuthorsItem {
    pub handle: String => req, RULE_6;
    pub role: WorkItemAuthorsItemRole => req;
} [req handle, req role]);

deep_contracts::record!(WorkItem {
    pub source_id: String => req, RULE_6;
    pub link: String => req, RULE_6;
    pub title: String => req, RULE_15;
    pub body: String => req, RULE_6;
    pub criteria: Vec<String> => req, RULE_13;
    pub authors: Vec<WorkItemAuthorsItem> => req;
    pub updated: String => req, RULE_6;
} [req authors, req body, req criteria, req link, req source_id, req title, req updated]);
} {}}

deep_contracts::hub! {{
deep_contracts::record!(WorkItemV2AuthorsItem {
    pub handle: String => req, RULE_6;
    pub role: WorkItemAuthorsItemRole => req;
    pub automated: bool => opt;
} [opt automated, req handle, req role]);

deep_contracts::record!(WorkItemV2 {
    pub source_id: String => req, RULE_6;
    pub link: String => req, RULE_6;
    pub title: String => req, RULE_15;
    pub body: String => req, RULE_6;
    pub criteria: Vec<String> => req, RULE_13;
    pub authors: Vec<WorkItemV2AuthorsItem> => req;
    pub updated: String => req, RULE_6;
} [req authors, req body, req criteria, req link, req source_id, req title, req updated]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkLeftKind;

impl Contract for WorkLeftKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.left\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.left\"");
    }
}

deep_contracts::record!(WorkLeftData {
    pub ask: String => req, RULE_116;
    pub issue: i64 => req, RULE_5;
    pub why: Option<String> => req, RULE_14;
} [req ask, req issue, req why]);

deep_contracts::record!(WorkLeft {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkLeftKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkLeftData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkNoticeKind;

impl Contract for WorkNoticeKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.notice\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.notice\"");
    }
}

deep_contracts::record!(WorkNoticeDataLeftItem {
    pub issue: i64 => req, RULE_5;
    pub word: String => req, RULE_6;
} [req issue, req word]);

deep_contracts::record!(WorkNoticeDataSpent {
    pub attempts: i64 => req, RULE_4;
    pub sessions: i64 => req, RULE_4;
    pub usd: Option<f64> => req, RULE_377;
    pub tokens: i64 => req, RULE_4;
} [req attempts, req sessions, req tokens, req usd]);

deep_contracts::record!(WorkNoticeData {
    pub ask: String => req, RULE_116;
    pub from: i64 => req, RULE_4;
    pub to: i64 => req, RULE_4;
    pub landed: Vec<i64> => req, RULE_143;
    pub left: Vec<WorkNoticeDataLeftItem> => req;
    pub spent: WorkNoticeDataSpent => req;
} [req ask, req from, req landed, req left, req spent, req to]);

deep_contracts::record!(WorkNotice {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkNoticeKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkNoticeData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkReadKind;

impl Contract for WorkReadKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.read\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.read\"");
    }
}

deep_contracts::record!(WorkReadData {
    pub source: String => req, RULE_6;
    pub position: Option<String> => req, RULE_14;
    pub state: deep_contracts::Value => req;
} [req position, req source, req state]);

deep_contracts::record!(WorkRead {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkReadKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkReadData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkRunKind;

impl Contract for WorkRunKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.run\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.run\"");
    }
}

deep_contracts::enumeration!(WorkRunDataStep ["asked" => Ok(Self::Asked), "paused" => Ok(Self::Paused)]);

deep_contracts::record!(WorkRunData {
    pub ask: String => req, RULE_116;
    pub step: WorkRunDataStep => req;
    pub scope: String => req, RULE_6;
} [req ask, req scope, req step]);

deep_contracts::record!(WorkRun {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkRunKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkRunData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkStateKind;

impl Contract for WorkStateKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"work.state\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"work.state\"");
    }
}

deep_contracts::enumeration!(WorkStateDataWord ["queued" => Ok(Self::Queued), "working" => Ok(Self::Working), "says done" => Ok(Self::SaysDone), "PASS" => Ok(Self::Pass), "sent back" => Ok(Self::SentBack), "BLOCKED" => Ok(Self::Blocked), "INVALID" => Ok(Self::Invalid), "INCONCLUSIVE" => Ok(Self::Inconclusive), "needs you" => Ok(Self::NeedsYou), "stale" => Ok(Self::Stale), "finished" => Ok(Self::Finished), "closed" => Ok(Self::Closed), "closed before the gate" => Ok(Self::ClosedBeforeTheGate)]);

deep_contracts::record!(WorkStateData {
    pub ask: String => req, RULE_116;
    pub issue: i64 => req, RULE_5;
    pub word: WorkStateDataWord => req;
    pub waits_on: Option<String> => req, RULE_14;
    pub why: String => req, RULE_6;
} [req ask, req issue, req waits_on, req why, req word]);

deep_contracts::record!(WorkState {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkStateKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkStateData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkspaceCreatedKind;

impl Contract for WorkspaceCreatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"workspace.created\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"workspace.created\"");
    }
}

deep_contracts::record!(WorkspaceCreatedData {
    pub workspace: String => req, RULE_366;
    pub folder: String => req, RULE_6;
    pub topic: String => req, RULE_6;
    pub task_ref: Option<String> => req, RULE_16;
} [req folder, req task_ref, req topic, req workspace]);

deep_contracts::record!(WorkspaceCreated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkspaceCreatedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkspaceCreatedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkspaceMovedKind;

impl Contract for WorkspaceMovedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"workspace.moved\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"workspace.moved\"");
    }
}

deep_contracts::record!(WorkspaceMovedData {
    pub workspace: String => req, RULE_366;
    pub folder: String => req, RULE_6;
    pub from: String => req, RULE_6;
} [req folder, req from, req workspace]);

deep_contracts::record!(WorkspaceMoved {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkspaceMovedKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkspaceMovedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorkspaceTaskKind;

impl Contract for WorkspaceTaskKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"workspace.task\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"workspace.task\"");
    }
}

deep_contracts::enumeration!(WorkspaceTaskDataStep ["entered" => Ok(Self::Entered), "finished" => Ok(Self::Finished), "filed" => Ok(Self::Filed)]);

deep_contracts::record!(WorkspaceTaskData {
    pub workspace: String => req, RULE_366;
    pub task: i64 => req, RULE_5;
    pub step: WorkspaceTaskDataStep => req;
    pub source_id: String => req, RULE_6;
    pub link: String => req, RULE_6;
    pub title: String => req, RULE_15;
    pub body: String => req, RULE_6;
    pub criteria: Vec<String> => req, RULE_13;
    pub authors: Vec<WorkItemAuthorsItem> => req;
    pub updated: String => req, RULE_6;
    pub blocked_by: Vec<i64> => req, RULE_143;
    pub issue: Option<i64> => req, RULE_37;
    pub commit: Option<String> => req, RULE_284;
    pub kept: Option<String> => req, RULE_284;
} [req authors, req blocked_by, req body, req commit, req criteria, req issue, req kept, req link, req source_id, req step, req task, req title, req updated, req workspace]);

deep_contracts::record!(WorkspaceTask {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorkspaceTaskKind => req;
    pub writer: AcceptanceStateWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorkspaceTaskData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorktreeCreatedKind;

impl Contract for WorktreeCreatedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"worktree.created\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"worktree.created\"");
    }
}

deep_contracts::record!(WorktreeCreatedData {
    pub path: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub owner: String => req, RULE_124;
    pub base: String => req, RULE_112;
} [req base, req branch, req owner, req path]);

deep_contracts::record!(WorktreeCreated {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorktreeCreatedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: String => req, RULE_109;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorktreeCreatedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

deep_contracts::hub! {{
#[derive(Debug, Clone, PartialEq)]
pub struct WorktreeRemovedKind;

impl Contract for WorktreeRemovedKind {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        deep_contracts::constant(node, at, "\"worktree.removed\"").map(|()| Self)
    }
    fn write_json(&self, out: &mut String) {
        out.push_str("\"worktree.removed\"");
    }
}

deep_contracts::record!(WorktreeRemovedData {
    pub path: String => req, RULE_6;
    pub branch: Option<String> => req, RULE_16;
    pub owner: String => req, RULE_124;
} [req branch, req owner, req path]);

deep_contracts::record!(WorktreeRemoved {
    pub v: AcceptanceStateV => req;
    pub id: String => req, RULE_0;
    pub kind: WorktreeRemovedKind => req;
    pub subject: String => opt, RULE_2;
    pub writer: NoteOpenedWriter => req;
    pub actor: String => req, RULE_3;
    pub scope: String => req, RULE_3;
    pub ts: i64 => req, RULE_4;
    pub seq: deep_contracts::Seq => opt;
    pub log_pos: i64 => opt, RULE_5;
    pub data: WorktreeRemovedData => req;
    pub evidence: Vec<String> => opt, RULE_9;
} [req actor, req data, opt evidence, req id, req kind, opt log_pos, req scope, opt seq, opt subject, req ts, req v, req writer]);
} {}}

/// Decodes `json` into the generated type for `schema` and returns its RFC 8785 text.
pub fn roundtrip(schema: &str, json: &str) -> Result<String, String> {
    let doc = deep_contracts::Doc::of(json)?;
    let node = doc.root();
    let mut out = String::with_capacity(json.len());
    match schema {
        "acceptance.state@1" => deep_contracts::hub!({deep_contracts::encode::<AcceptanceState>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "access@1" => deep_contracts::hub!({deep_contracts::encode::<Access>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "action.entered@1" => deep_contracts::hub!({deep_contracts::encode::<ActionEntered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "action.reported@1" => deep_contracts::hub!({deep_contracts::encode::<ActionReported>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.caps@1" => deep_contracts::hub!({deep_contracts::encode::<AdapterCaps>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.caps@2" => deep_contracts::hub!({deep_contracts::encode::<AdapterCapsV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.caps@3" => deep_contracts::hub!({deep_contracts::encode::<AdapterCapsV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.event@1" => deep_contracts::hub!({deep_contracts::encode::<AdapterEvent>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@1" => deep_contracts::hub!({deep_contracts::encode::<AdapterFacts>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@10" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV10>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@11" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV11>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@12" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV12>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@13" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV13>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@14" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV14>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@15" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV15>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@16" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV16>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@2" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@3" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@4" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@5" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@6" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV6>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@7" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV7>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@8" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV8>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.facts@9" => deep_contracts::hub!({deep_contracts::encode::<AdapterFactsV9>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "adapter.unsupported@1" => deep_contracts::hub!({deep_contracts::encode::<AdapterUnsupported>(node, Some(&RULE_72), &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agent.reach@1" => deep_contracts::hub!({deep_contracts::encode::<AgentReach>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agent.stop@1" => deep_contracts::hub!({deep_contracts::encode::<AgentStop>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agent.stop@2" => deep_contracts::hub!({deep_contracts::encode::<AgentStopV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agent.stop@3" => deep_contracts::hub!({deep_contracts::encode::<AgentStopV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agent.stop@4" => deep_contracts::hub!({deep_contracts::encode::<AgentStopV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agent.stop@5" => deep_contracts::hub!({deep_contracts::encode::<AgentStopV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "agents.synced@1" => deep_contracts::hub!({deep_contracts::encode::<AgentsSynced>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "answer.refused@1" => deep_contracts::app!({deep_contracts::encode::<AnswerRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "approval.held@1" => deep_contracts::hub!({deep_contracts::encode::<ApprovalHeld>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "approval.started@1" => deep_contracts::hub!({deep_contracts::encode::<ApprovalStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "approval.withdrawn@1" => deep_contracts::hub!({deep_contracts::encode::<ApprovalWithdrawn>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "archive.quiet@1" => deep_contracts::hub!({deep_contracts::encode::<ArchiveQuiet>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@1" => deep_contracts::hub!({deep_contracts::encode::<AskAnswered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@2" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@3" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@4" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@5" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@6" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV6>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@7" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV7>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.answered@8" => deep_contracts::hub!({deep_contracts::encode::<AskAnsweredV8>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.batched@1" => deep_contracts::hub!({deep_contracts::encode::<AskBatched>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.cancelled@1" => deep_contracts::hub!({deep_contracts::encode::<AskCancelled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@1" => deep_contracts::hub!({deep_contracts::encode::<AskCreated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@2" => deep_contracts::hub!({deep_contracts::encode::<AskCreatedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@3" => deep_contracts::hub!({deep_contracts::encode::<AskCreatedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@4" => deep_contracts::hub!({deep_contracts::encode::<AskCreatedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@5" => deep_contracts::hub!({deep_contracts::encode::<AskCreatedV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@6" => deep_contracts::hub!({deep_contracts::encode::<AskCreatedV6>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.created@7" => deep_contracts::hub!({deep_contracts::encode::<AskCreatedV7>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.defaulted@1" => deep_contracts::hub!({deep_contracts::encode::<AskDefaulted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.escalated@1" => deep_contracts::hub!({deep_contracts::encode::<AskEscalated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.handed@1" => deep_contracts::hub!({deep_contracts::encode::<AskHanded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.later@1" => deep_contracts::hub!({deep_contracts::encode::<AskLater>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.moot@1" => deep_contracts::hub!({deep_contracts::encode::<AskMoot>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.moot@2" => deep_contracts::hub!({deep_contracts::encode::<AskMootV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.moot@3" => deep_contracts::hub!({deep_contracts::encode::<AskMootV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.routed@1" => deep_contracts::hub!({deep_contracts::encode::<AskRouted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.routed@2" => deep_contracts::hub!({deep_contracts::encode::<AskRoutedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.sources@1" => deep_contracts::hub!({deep_contracts::encode::<AskSources>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.sources@2" => deep_contracts::hub!({deep_contracts::encode::<AskSourcesV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.superseded@1" => deep_contracts::hub!({deep_contracts::encode::<AskSuperseded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ask.unanswerable@1" => deep_contracts::hub!({deep_contracts::encode::<AskUnanswerable>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "attempt.started@1" => deep_contracts::hub!({deep_contracts::encode::<AttemptStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "brief.drafted@1" => deep_contracts::hub!({deep_contracts::encode::<BriefDrafted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "brief.drafted@2" => deep_contracts::hub!({deep_contracts::encode::<BriefDraftedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "brief.drafted@3" => deep_contracts::hub!({deep_contracts::encode::<BriefDraftedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "brief.made@1" => deep_contracts::hub!({deep_contracts::encode::<BriefMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "brief.made@2" => deep_contracts::hub!({deep_contracts::encode::<BriefMadeV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "brief.uncited@1" => deep_contracts::hub!({deep_contracts::encode::<BriefUncited>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "build.rolled_back@1" => deep_contracts::hub!({deep_contracts::encode::<BuildRolledBack>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "call.overrun@1" => deep_contracts::hub!({deep_contracts::encode::<CallOverrun>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "capability.refused@1" => deep_contracts::hub!({deep_contracts::encode::<CapabilityRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "card.taken_over@1" => deep_contracts::app!({deep_contracts::encode::<CardTakenOver>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "card.used@1" => deep_contracts::app!({deep_contracts::encode::<CardUsed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "card_rule.set@1" => deep_contracts::app!({deep_contracts::encode::<CardRuleSet>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "channel.answered@1" => deep_contracts::hub!({deep_contracts::encode::<ChannelAnswered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "channel.conflict@1" => deep_contracts::hub!({deep_contracts::encode::<ChannelConflict>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "channel.delivered@1" => deep_contracts::hub!({deep_contracts::encode::<ChannelDelivered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "channel.refused@1" => deep_contracts::hub!({deep_contracts::encode::<ChannelRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "check.code@1" => deep_contracts::hub!({deep_contracts::encode::<CheckCode>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "check.held@1" => deep_contracts::hub!({deep_contracts::encode::<CheckHeld>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "check.suggested@1" => deep_contracts::hub!({deep_contracts::encode::<CheckSuggested>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "check@1" => deep_contracts::hub!({deep_contracts::encode::<Check>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ci.archived@1" => deep_contracts::hub!({deep_contracts::encode::<CiArchived>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.made@1" => deep_contracts::hub!({deep_contracts::encode::<ClaimMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.made@2" => deep_contracts::hub!({deep_contracts::encode::<ClaimMadeV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.made@3" => deep_contracts::hub!({deep_contracts::encode::<ClaimMadeV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.progress@1" => deep_contracts::hub!({deep_contracts::encode::<ClaimProgress>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.sent_back@1" => deep_contracts::hub!({deep_contracts::encode::<ClaimSentBack>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.sized@1" => deep_contracts::hub!({deep_contracts::encode::<ClaimSized>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "claim.stalled@1" => deep_contracts::hub!({deep_contracts::encode::<ClaimStalled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "command.staged@1" => deep_contracts::hub!({deep_contracts::encode::<CommandStaged>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "command.staged@2" => deep_contracts::hub!({deep_contracts::encode::<CommandStagedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "commit.made@1" => deep_contracts::hub!({deep_contracts::encode::<CommitMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "commits.unpushed@1" => deep_contracts::hub!({deep_contracts::encode::<CommitsUnpushed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "composition.reopened@1" => deep_contracts::hub!({deep_contracts::encode::<CompositionReopened>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "composition.tested@1" => deep_contracts::hub!({deep_contracts::encode::<CompositionTested>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "composition.used@1" => deep_contracts::hub!({deep_contracts::encode::<CompositionUsed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "credential.loaded@1" => deep_contracts::hub!({deep_contracts::encode::<CredentialLoaded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "dead_end.recorded@1" => deep_contracts::hub!({deep_contracts::encode::<DeadEndRecorded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "deadline.moved@1" => deep_contracts::hub!({deep_contracts::encode::<DeadlineMoved>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "decision.applied@1" => deep_contracts::hub!({deep_contracts::encode::<DecisionApplied>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "decision.created@1" => deep_contracts::hub!({deep_contracts::encode::<DecisionCreated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "decision.judged@1" => deep_contracts::hub!({deep_contracts::encode::<DecisionJudged>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "decision.overruled@1" => deep_contracts::hub!({deep_contracts::encode::<DecisionOverruled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "decision.overruled@2" => deep_contracts::hub!({deep_contracts::encode::<DecisionOverruledV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "decision.revoked@1" => deep_contracts::hub!({deep_contracts::encode::<DecisionRevoked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "default.undone@1" => deep_contracts::hub!({deep_contracts::encode::<DefaultUndone>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.checked@1" => deep_contracts::hub!({deep_contracts::encode::<DefinitionChecked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.drafted@1" => deep_contracts::hub!({deep_contracts::encode::<DefinitionDrafted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@1" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLocked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@10" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV10>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@11" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV11>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@2" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@3" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@4" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@5" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@6" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV6>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@7" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV7>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@8" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV8>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.locked@9" => deep_contracts::hub!({deep_contracts::encode::<DefinitionLockedV9>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.revised@1" => deep_contracts::hub!({deep_contracts::encode::<DefinitionRevised>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.revised@2" => deep_contracts::hub!({deep_contracts::encode::<DefinitionRevisedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "definition.stood_in@1" => deep_contracts::hub!({deep_contracts::encode::<DefinitionStoodIn>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "delivery.outcome@1" => deep_contracts::hub!({deep_contracts::encode::<DeliveryOutcome>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "delivery.outcome@2" => deep_contracts::hub!({deep_contracts::encode::<DeliveryOutcomeV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "doc.patched@1" => deep_contracts::canvas!({deep_contracts::encode::<DocPatched>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "doc.patched@2" => deep_contracts::canvas!({deep_contracts::encode::<DocPatchedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "doctor.fixed@1" => deep_contracts::hub!({deep_contracts::encode::<DoctorFixed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "doctor.item@1" => deep_contracts::hub!({deep_contracts::encode::<DoctorItem>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "error@1" => deep_contracts::hub!({deep_contracts::encode::<Error>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "error@2" => deep_contracts::hub!({deep_contracts::encode::<ErrorV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "error@3" => deep_contracts::hub!({deep_contracts::encode::<ErrorV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "error@4" => deep_contracts::hub!({deep_contracts::encode::<ErrorV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "error@5" => deep_contracts::hub!({deep_contracts::encode::<ErrorV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "evidence.put@1" => deep_contracts::hub!({deep_contracts::encode::<EvidencePut>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "evidence.removed@1" => deep_contracts::hub!({deep_contracts::encode::<EvidenceRemoved>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "evidence.stored@1" => deep_contracts::hub!({deep_contracts::encode::<EvidenceStored>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "exit.code@1" => deep_contracts::hub!({deep_contracts::encode::<ExitCode>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "extension.compose@1" => deep_contracts::hub!({deep_contracts::encode::<ExtensionCompose>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "extension.contract@1" => deep_contracts::hub!({deep_contracts::encode::<ExtensionContract>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "extension.edges@1" => deep_contracts::hub!({deep_contracts::encode::<ExtensionEdges>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "extension.host@1" => deep_contracts::hub!({deep_contracts::encode::<ExtensionHost>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "extension.manifest@1" => deep_contracts::hub!({deep_contracts::encode::<ExtensionManifest>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "extension.rolled_back@1" => deep_contracts::hub!({deep_contracts::encode::<ExtensionRolledBack>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "fix.recorded@1" => deep_contracts::hub!({deep_contracts::encode::<FixRecorded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "forge.refused@1" => deep_contracts::hub!({deep_contracts::encode::<ForgeRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "goal.locked@1" => deep_contracts::hub!({deep_contracts::encode::<GoalLocked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "guard.overridden@1" => deep_contracts::hub!({deep_contracts::encode::<GuardOverridden>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "guard@1" => deep_contracts::hub!({deep_contracts::encode::<Guard>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "handler.failed@1" => deep_contracts::hub!({deep_contracts::encode::<HandlerFailed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "handler.set_aside@1" => deep_contracts::hub!({deep_contracts::encode::<HandlerSetAside>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "heavy.command@1" => deep_contracts::hub!({deep_contracts::encode::<HeavyCommand>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "heavy.command@2" => deep_contracts::hub!({deep_contracts::encode::<HeavyCommandV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "helper.crashed@1" => deep_contracts::hub!({deep_contracts::encode::<HelperCrashed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "holds.watch@1" => deep_contracts::hub!({deep_contracts::encode::<HoldsWatch>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "holds.watch@2" => deep_contracts::hub!({deep_contracts::encode::<HoldsWatchV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.ack@1" => deep_contracts::hook!({deep_contracts::encode::<HookAck>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.ack@2" => deep_contracts::hook!({deep_contracts::encode::<HookAckV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.joined@1" => deep_contracts::hook!({deep_contracts::encode::<HookJoined>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.reply@1" => deep_contracts::hook!({deep_contracts::encode::<HookReply>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.reply@2" => deep_contracts::hook!({deep_contracts::encode::<HookReplyV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.request@1" => deep_contracts::hook!({deep_contracts::encode::<HookRequest>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.request@2" => deep_contracts::hook!({deep_contracts::encode::<HookRequestV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.request@3" => deep_contracts::hook!({deep_contracts::encode::<HookRequestV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hook.template@1" => deep_contracts::hook!({deep_contracts::encode::<HookTemplate>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "host.changed@1" => deep_contracts::hub!({deep_contracts::encode::<HostChanged>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "host.link@1" => deep_contracts::hub!({deep_contracts::encode::<HostLink>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "host.undone@1" => deep_contracts::hub!({deep_contracts::encode::<HostUndone>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "hub.stopped@1" => deep_contracts::hub!({deep_contracts::encode::<HubStopped>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "issue.drafted@1" => deep_contracts::hub!({deep_contracts::encode::<IssueDrafted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "job.ended@1" => deep_contracts::hub!({deep_contracts::encode::<JobEnded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "job.ended@2" => deep_contracts::hub!({deep_contracts::encode::<JobEndedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "job.ended@3" => deep_contracts::hub!({deep_contracts::encode::<JobEndedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "job.event@1" => deep_contracts::hub!({deep_contracts::encode::<JobEvent>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "job.recorded@1" => deep_contracts::hub!({deep_contracts::encode::<JobRecorded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "job.recorded@2" => deep_contracts::hub!({deep_contracts::encode::<JobRecordedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "landing.intent@1" => deep_contracts::hub!({deep_contracts::encode::<LandingIntent>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "landing.made@1" => deep_contracts::hub!({deep_contracts::encode::<LandingMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "layer.refused@1" => deep_contracts::canvas!({deep_contracts::encode::<LayerRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "layer.rows@1" => deep_contracts::canvas!({deep_contracts::encode::<LayerRows>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn.applied@1" => deep_contracts::hub!({deep_contracts::encode::<LearnApplied>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn.applied@2" => deep_contracts::hub!({deep_contracts::encode::<LearnAppliedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn.proposed@1" => deep_contracts::hub!({deep_contracts::encode::<LearnProposed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn.rolled_back@1" => deep_contracts::hub!({deep_contracts::encode::<LearnRolledBack>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn.rolled_back@2" => deep_contracts::hub!({deep_contracts::encode::<LearnRolledBackV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn.widened@1" => deep_contracts::hub!({deep_contracts::encode::<LearnWidened>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "learn_check.made@1" => deep_contracts::hub!({deep_contracts::encode::<LearnCheckMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.acquired@1" => deep_contracts::hub!({deep_contracts::encode::<LeaseAcquired>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.acquired@2" => deep_contracts::hub!({deep_contracts::encode::<LeaseAcquiredV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.acquired@3" => deep_contracts::hub!({deep_contracts::encode::<LeaseAcquiredV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.acquired@4" => deep_contracts::hub!({deep_contracts::encode::<LeaseAcquiredV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.denied@1" => deep_contracts::hub!({deep_contracts::encode::<LeaseDenied>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.kind@1" => deep_contracts::hub!({deep_contracts::encode::<LeaseKind>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.released@1" => deep_contracts::hub!({deep_contracts::encode::<LeaseReleased>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.released@2" => deep_contracts::hub!({deep_contracts::encode::<LeaseReleasedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "lease.stale@1" => deep_contracts::hub!({deep_contracts::encode::<LeaseStale>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "machine.slept@1" => deep_contracts::hub!({deep_contracts::encode::<MachineSlept>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.handshake@1" => deep_contracts::hook!({deep_contracts::encode::<McpHandshake>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.meta@1" => deep_contracts::hook!({deep_contracts::encode::<McpMeta>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.remote_called@1" => deep_contracts::hook!({deep_contracts::encode::<McpRemoteCalled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.tools_listed@1" => deep_contracts::hook!({deep_contracts::encode::<McpToolsListed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.tools_listed@2" => deep_contracts::hook!({deep_contracts::encode::<McpToolsListedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.tools_listed@3" => deep_contracts::hook!({deep_contracts::encode::<McpToolsListedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.tools_listed@4" => deep_contracts::hook!({deep_contracts::encode::<McpToolsListedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "mcp.tools_listed@5" => deep_contracts::hook!({deep_contracts::encode::<McpToolsListedV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "merge.dry_run@1" => deep_contracts::hub!({deep_contracts::encode::<MergeDryRun>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "model.call@1" => deep_contracts::hub!({deep_contracts::encode::<ModelCall>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "move.refused@1" => deep_contracts::hub!({deep_contracts::encode::<MoveRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "note.closed@1" => deep_contracts::hub!({deep_contracts::encode::<NoteClosed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "note.opened@1" => deep_contracts::hub!({deep_contracts::encode::<NoteOpened>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "notice.delivered@1" => deep_contracts::hub!({deep_contracts::encode::<NoticeDelivered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "notice.delivered@2" => deep_contracts::hub!({deep_contracts::encode::<NoticeDeliveredV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "notice.sent@1" => deep_contracts::hub!({deep_contracts::encode::<NoticeSent>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "notice.subscribed@1" => deep_contracts::hub!({deep_contracts::encode::<NoticeSubscribed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "open_item.closed@1" => deep_contracts::hub!({deep_contracts::encode::<OpenItemClosed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "open_item.closed@2" => deep_contracts::hub!({deep_contracts::encode::<OpenItemClosedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "open_item.opened@1" => deep_contracts::hub!({deep_contracts::encode::<OpenItemOpened>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "open_item.opened@2" => deep_contracts::hub!({deep_contracts::encode::<OpenItemOpenedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "open_item.opened@3" => deep_contracts::hub!({deep_contracts::encode::<OpenItemOpenedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "open_item.opened@4" => deep_contracts::hub!({deep_contracts::encode::<OpenItemOpenedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "pack.refused@1" => deep_contracts::hub!({deep_contracts::encode::<PackRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "package.envelope@1" => deep_contracts::hub!({deep_contracts::encode::<PackageEnvelope>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "package.signature@1" => deep_contracts::hub!({deep_contracts::encode::<PackageSignature>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "permission.answer@1" => deep_contracts::app!({deep_contracts::encode::<PermissionAnswer>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "permission.request@1" => deep_contracts::app!({deep_contracts::encode::<PermissionRequest>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "plan.proposed@1" => deep_contracts::hub!({deep_contracts::encode::<PlanProposed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "plan.proposed@2" => deep_contracts::hub!({deep_contracts::encode::<PlanProposedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "pr.merged@1" => deep_contracts::hub!({deep_contracts::encode::<PrMerged>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "process.ended@1" => deep_contracts::hub!({deep_contracts::encode::<ProcessEnded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "process.ended@2" => deep_contracts::hub!({deep_contracts::encode::<ProcessEndedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "process.starting@1" => deep_contracts::hub!({deep_contracts::encode::<ProcessStarting>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "process.tracked@1" => deep_contracts::hub!({deep_contracts::encode::<ProcessTracked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "product.built@1" => deep_contracts::hub!({deep_contracts::encode::<ProductBuilt>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "promise.blocked@1" => deep_contracts::hub!({deep_contracts::encode::<PromiseBlocked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "promise.due@1" => deep_contracts::hub!({deep_contracts::encode::<PromiseDue>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "promise.set@1" => deep_contracts::hub!({deep_contracts::encode::<PromiseSet>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "promise.woken@1" => deep_contracts::hub!({deep_contracts::encode::<PromiseWoken>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "push.record@1" => deep_contracts::hub!({deep_contracts::encode::<PushRecord>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "pushes.read@1" => deep_contracts::hub!({deep_contracts::encode::<PushesRead>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "question.proceeded@1" => deep_contracts::app!({deep_contracts::encode::<QuestionProceeded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "quote.checked@1" => deep_contracts::hub!({deep_contracts::encode::<QuoteChecked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "race.started@1" => deep_contracts::hub!({deep_contracts::encode::<RaceStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.answer@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingAnswer>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.batch@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingBatch>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.dropped@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingDropped>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.finished@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingFinished>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.recorded@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingRecorded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.rollup@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingRollup>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.slice@1" => deep_contracts::hub!({deep_contracts::encode::<ReadingSlice>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "reading.slice@2" => deep_contracts::hub!({deep_contracts::encode::<ReadingSliceV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "ref.unguarded@1" => deep_contracts::hub!({deep_contracts::encode::<RefUnguarded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "request.cost@1" => deep_contracts::hub!({deep_contracts::encode::<RequestCost>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "resource.created@1" => deep_contracts::hub!({deep_contracts::encode::<ResourceCreated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "review.pass@1" => deep_contracts::hub!({deep_contracts::encode::<ReviewPass>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "review.read@1" => deep_contracts::hub!({deep_contracts::encode::<ReviewRead>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "review.settled@1" => deep_contracts::hub!({deep_contracts::encode::<ReviewSettled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "row.set@1" => deep_contracts::app!({deep_contracts::encode::<RowSet>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "row.set@2" => deep_contracts::app!({deep_contracts::encode::<RowSetV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "row.set@3" => deep_contracts::app!({deep_contracts::encode::<RowSetV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "row.set@4" => deep_contracts::app!({deep_contracts::encode::<RowSetV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "row.set@5" => deep_contracts::app!({deep_contracts::encode::<RowSetV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.cleaned@1" => deep_contracts::hub!({deep_contracts::encode::<RunCleaned>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.finished@1" => deep_contracts::hub!({deep_contracts::encode::<RunFinished>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.finished@2" => deep_contracts::hub!({deep_contracts::encode::<RunFinishedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.finished@3" => deep_contracts::hub!({deep_contracts::encode::<RunFinishedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.finished@4" => deep_contracts::hub!({deep_contracts::encode::<RunFinishedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.finished@5" => deep_contracts::hub!({deep_contracts::encode::<RunFinishedV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.kept@1" => deep_contracts::hub!({deep_contracts::encode::<RunKept>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.stale@1" => deep_contracts::hub!({deep_contracts::encode::<RunStale>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.started@1" => deep_contracts::hub!({deep_contracts::encode::<RunStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.started@2" => deep_contracts::hub!({deep_contracts::encode::<RunStartedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.started@3" => deep_contracts::hub!({deep_contracts::encode::<RunStartedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.started@4" => deep_contracts::hub!({deep_contracts::encode::<RunStartedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.stopped_at_limit@1" => deep_contracts::hub!({deep_contracts::encode::<RunStoppedAtLimit>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.under_load@1" => deep_contracts::hub!({deep_contracts::encode::<RunUnderLoad>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "run.under_load@2" => deep_contracts::hub!({deep_contracts::encode::<RunUnderLoadV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "runner.answered@1" => deep_contracts::hub!({deep_contracts::encode::<RunnerAnswered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "sandbox.denied@1" => deep_contracts::hub!({deep_contracts::encode::<SandboxDenied>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "sandbox.denied@2" => deep_contracts::hub!({deep_contracts::encode::<SandboxDeniedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "sandbox.refused@1" => deep_contracts::hub!({deep_contracts::encode::<SandboxRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "schedule.run@1" => deep_contracts::hub!({deep_contracts::encode::<ScheduleRun>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "seed.cloned@1" => deep_contracts::hub!({deep_contracts::encode::<SeedCloned>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "send.made@1" => deep_contracts::hub!({deep_contracts::encode::<SendMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.activity@1" => deep_contracts::hub!({deep_contracts::encode::<SessionActivity>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.archived@1" => deep_contracts::hub!({deep_contracts::encode::<SessionArchived>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.attention@1" => deep_contracts::hub!({deep_contracts::encode::<SessionAttention>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.attention@2" => deep_contracts::hub!({deep_contracts::encode::<SessionAttentionV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.child_started@1" => deep_contracts::hub!({deep_contracts::encode::<SessionChildStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.context_fit@1" => deep_contracts::hub!({deep_contracts::encode::<SessionContextFit>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.continued@1" => deep_contracts::hub!({deep_contracts::encode::<SessionContinued>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.end@1" => deep_contracts::hub!({deep_contracts::encode::<SessionEnd>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.end@2" => deep_contracts::hub!({deep_contracts::encode::<SessionEndV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.gone@1" => deep_contracts::hub!({deep_contracts::encode::<SessionGone>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.loaded@1" => deep_contracts::hub!({deep_contracts::encode::<SessionLoaded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.loaded@2" => deep_contracts::hub!({deep_contracts::encode::<SessionLoadedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.named@1" => deep_contracts::hub!({deep_contracts::encode::<SessionNamed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.never_started@1" => deep_contracts::hub!({deep_contracts::encode::<SessionNeverStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.note@1" => deep_contracts::hub!({deep_contracts::encode::<SessionNote>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.paused@1" => deep_contracts::hub!({deep_contracts::encode::<SessionPaused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.pushed@1" => deep_contracts::hub!({deep_contracts::encode::<SessionPushed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.reading@1" => deep_contracts::hub!({deep_contracts::encode::<SessionReading>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.reading@2" => deep_contracts::hub!({deep_contracts::encode::<SessionReadingV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.reading@3" => deep_contracts::hub!({deep_contracts::encode::<SessionReadingV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.rules_delivered@1" => deep_contracts::hub!({deep_contracts::encode::<SessionRulesDelivered>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.start@1" => deep_contracts::hub!({deep_contracts::encode::<SessionStart>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.start@2" => deep_contracts::hub!({deep_contracts::encode::<SessionStartV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.start@3" => deep_contracts::hub!({deep_contracts::encode::<SessionStartV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.start@4" => deep_contracts::hub!({deep_contracts::encode::<SessionStartV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.start@5" => deep_contracts::hub!({deep_contracts::encode::<SessionStartV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.state@1" => deep_contracts::hub!({deep_contracts::encode::<SessionState>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.state@2" => deep_contracts::hub!({deep_contracts::encode::<SessionStateV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "session.state@3" => deep_contracts::hub!({deep_contracts::encode::<SessionStateV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "setup.step@1" => deep_contracts::hub!({deep_contracts::encode::<SetupStep>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "source.called@1" => deep_contracts::hub!({deep_contracts::encode::<SourceCalled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spend.approved@1" => deep_contracts::hub!({deep_contracts::encode::<SpendApproved>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spend.approved@2" => deep_contracts::hub!({deep_contracts::encode::<SpendApprovedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spend.approved@3" => deep_contracts::hub!({deep_contracts::encode::<SpendApprovedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spend.asked@1" => deep_contracts::hub!({deep_contracts::encode::<SpendAsked>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spend.charged@1" => deep_contracts::hub!({deep_contracts::encode::<SpendCharged>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spend.reserved@1" => deep_contracts::hub!({deep_contracts::encode::<SpendReserved>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "spool.refused@1" => deep_contracts::hub!({deep_contracts::encode::<SpoolRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "stack.served@1" => deep_contracts::hub!({deep_contracts::encode::<StackServed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "stack.waiting@1" => deep_contracts::hub!({deep_contracts::encode::<StackWaiting>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "staged.undone@1" => deep_contracts::hub!({deep_contracts::encode::<StagedUndone>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.approval@1" => deep_contracts::hub!({deep_contracts::encode::<StartApproval>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.approval@2" => deep_contracts::hub!({deep_contracts::encode::<StartApprovalV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.approval@3" => deep_contracts::hub!({deep_contracts::encode::<StartApprovalV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.approval@4" => deep_contracts::hub!({deep_contracts::encode::<StartApprovalV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.approval@5" => deep_contracts::hub!({deep_contracts::encode::<StartApprovalV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.paused@1" => deep_contracts::hub!({deep_contracts::encode::<StartPaused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.refused@1" => deep_contracts::hub!({deep_contracts::encode::<StartRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.refused@2" => deep_contracts::hub!({deep_contracts::encode::<StartRefusedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.session@1" => deep_contracts::hub!({deep_contracts::encode::<StartSession>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "start.started@1" => deep_contracts::hub!({deep_contracts::encode::<StartStarted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "state.read@1" => deep_contracts::hub!({deep_contracts::encode::<StateRead>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "stop.held@1" => deep_contracts::hub!({deep_contracts::encode::<StopHeld>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "store.item@1" => deep_contracts::hub!({deep_contracts::encode::<StoreItem>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "suggestion.filed@1" => deep_contracts::hub!({deep_contracts::encode::<SuggestionFiled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "suggestion.settled@1" => deep_contracts::hub!({deep_contracts::encode::<SuggestionSettled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "task.closed@1" => deep_contracts::hub!({deep_contracts::encode::<TaskClosed>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "task.completed@1" => deep_contracts::hub!({deep_contracts::encode::<TaskCompleted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "task.created@1" => deep_contracts::hub!({deep_contracts::encode::<TaskCreated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "task.withdrawn@1" => deep_contracts::hub!({deep_contracts::encode::<TaskWithdrawn>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "terminal.refused@1" => deep_contracts::hub!({deep_contracts::encode::<TerminalRefused>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.after@1" => deep_contracts::hub!({deep_contracts::encode::<ToolAfter>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.after@2" => deep_contracts::hub!({deep_contracts::encode::<ToolAfterV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.after@3" => deep_contracts::hub!({deep_contracts::encode::<ToolAfterV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.after@4" => deep_contracts::hub!({deep_contracts::encode::<ToolAfterV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.after@5" => deep_contracts::hub!({deep_contracts::encode::<ToolAfterV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.before@1" => deep_contracts::hub!({deep_contracts::encode::<ToolBefore>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.before@2" => deep_contracts::hub!({deep_contracts::encode::<ToolBeforeV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.before@3" => deep_contracts::hub!({deep_contracts::encode::<ToolBeforeV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.before@4" => deep_contracts::hub!({deep_contracts::encode::<ToolBeforeV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.before@5" => deep_contracts::hub!({deep_contracts::encode::<ToolBeforeV5>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "tool.span@1" => deep_contracts::hub!({deep_contracts::encode::<ToolSpan>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "transcript.archived@1" => deep_contracts::hub!({deep_contracts::encode::<TranscriptArchived>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "transcript.archived@2" => deep_contracts::hub!({deep_contracts::encode::<TranscriptArchivedV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "transcript.archived@3" => deep_contracts::hub!({deep_contracts::encode::<TranscriptArchivedV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "transcript.archived@4" => deep_contracts::hub!({deep_contracts::encode::<TranscriptArchivedV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "turn.usage@1" => deep_contracts::hub!({deep_contracts::encode::<TurnUsage>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "turn.usage@2" => deep_contracts::hub!({deep_contracts::encode::<TurnUsageV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "user.ask@1" => deep_contracts::hub!({deep_contracts::encode::<UserAsk>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "user.ask@2" => deep_contracts::hub!({deep_contracts::encode::<UserAskV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "utility.called@1" => deep_contracts::hub!({deep_contracts::encode::<UtilityCalled>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "variant.spent@1" => deep_contracts::hub!({deep_contracts::encode::<VariantSpent>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.made@1" => deep_contracts::hub!({deep_contracts::encode::<VerdictMade>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.made@2" => deep_contracts::hub!({deep_contracts::encode::<VerdictMadeV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.made@3" => deep_contracts::hub!({deep_contracts::encode::<VerdictMadeV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.made@4" => deep_contracts::hub!({deep_contracts::encode::<VerdictMadeV4>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.outcome@1" => deep_contracts::hub!({deep_contracts::encode::<VerdictOutcome>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.reason@1" => deep_contracts::hub!({deep_contracts::encode::<VerdictReason>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict.stale@1" => deep_contracts::hub!({deep_contracts::encode::<VerdictStale>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "verdict@1" => deep_contracts::hub!({deep_contracts::encode::<Verdict>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "waiver.ended@1" => deep_contracts::hub!({deep_contracts::encode::<WaiverEnded>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "waiver.granted@1" => deep_contracts::hub!({deep_contracts::encode::<WaiverGranted>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "wiki.read@1" => deep_contracts::hub!({deep_contracts::encode::<WikiRead>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.attempt@1" => deep_contracts::hub!({deep_contracts::encode::<WorkAttempt>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.attempt@2" => deep_contracts::hub!({deep_contracts::encode::<WorkAttemptV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.attempt@3" => deep_contracts::hub!({deep_contracts::encode::<WorkAttemptV3>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.broke@1" => deep_contracts::hub!({deep_contracts::encode::<WorkBroke>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.compared@1" => deep_contracts::hub!({deep_contracts::encode::<WorkCompared>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.delivery@1" => deep_contracts::hub!({deep_contracts::encode::<WorkDelivery>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.item@1" => deep_contracts::hub!({deep_contracts::encode::<WorkItem>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.item@2" => deep_contracts::hub!({deep_contracts::encode::<WorkItemV2>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.left@1" => deep_contracts::hub!({deep_contracts::encode::<WorkLeft>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.notice@1" => deep_contracts::hub!({deep_contracts::encode::<WorkNotice>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.read@1" => deep_contracts::hub!({deep_contracts::encode::<WorkRead>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.run@1" => deep_contracts::hub!({deep_contracts::encode::<WorkRun>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "work.state@1" => deep_contracts::hub!({deep_contracts::encode::<WorkState>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "workspace.created@1" => deep_contracts::hub!({deep_contracts::encode::<WorkspaceCreated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "workspace.moved@1" => deep_contracts::hub!({deep_contracts::encode::<WorkspaceMoved>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "workspace.task@1" => deep_contracts::hub!({deep_contracts::encode::<WorkspaceTask>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "worktree.created@1" => deep_contracts::hub!({deep_contracts::encode::<WorktreeCreated>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        "worktree.removed@1" => deep_contracts::hub!({deep_contracts::encode::<WorktreeRemoved>(node, None, &mut out)} {Err(format!("no generated type for {schema}"))})?,
        _ => return Err(format!("no generated type for {schema}")),
    }
    Ok(out)
}
