import { presetsFile, projectFile, type Files } from '../5965/projects.ts';

export const FIRST_UID = 'uid://b1firstvalue';
const SECOND_UID = 'uid://b2secondvalue';
export const FIRST = 'loot/first.tres';
export const SECOND = 'second.tres';
export const OWNERS = ['game/loot/first.tres', 'game/second.tres'];
export const PRINTED = 'one 37 two 37';

const strip = (uid: string, width: number): string => [
  `[gd_resource type="GradientTexture1D" load_steps=2 format=3 uid="${uid}"]`, '',
  '[sub_resource type="Gradient" id="1"]', '',
  '[resource]', 'gradient = SubResource("1")', `width = ${width}`, '',
].join('\n');

const sceneShowingTheFirst = (name: string): string => [
  '[gd_scene load_steps=2 format=3]', '',
  `[ext_resource type="Texture2D" uid="${FIRST_UID}" path="res://${FIRST}" id="1"]`, '',
  `[node name="${name}" type="Sprite2D"]`, 'texture = ExtResource("1")', '',
].join('\n');

export const SECOND_WITH_ITS_OWN_UID = strip(SECOND_UID, 23);

export const projectWithTwoUids = (): Files => ({
  'export_presets.cfg': presetsFile(),
  [FIRST]: strip(FIRST_UID, 37),
  'main.gd': ['extends Node2D', '', '', 'func _ready() -> void:', '\tprint("one %d two %d" % [$One.texture.get_width(), $Two.texture.get_width()])', '\tget_tree().quit()', ''].join('\n'),
  'main.tscn': [
    '[gd_scene load_steps=4 format=3]', '',
    '[ext_resource type="Script" path="res://main.gd" id="1"]',
    '[ext_resource type="PackedScene" path="res://one.tscn" id="2"]',
    '[ext_resource type="PackedScene" path="res://two.tscn" id="3"]', '',
    '[node name="Main" type="Node2D"]', 'script = ExtResource("1")', '',
    '[node name="One" parent="." instance=ExtResource("2")]', '',
    '[node name="Two" parent="." instance=ExtResource("3")]', '',
  ].join('\n'),
  'one.tscn': sceneShowingTheFirst('One'),
  'project.godot': projectFile(),
  [SECOND]: SECOND_WITH_ITS_OWN_UID,
  'two.tscn': sceneShowingTheFirst('Two'),
});

export const projectWithOneUidTwice = (): Files => ({ ...projectWithTwoUids(), [SECOND]: strip(FIRST_UID, 23) });
