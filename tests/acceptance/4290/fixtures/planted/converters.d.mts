export type PlantedName =
  | 'places_joint_at_zero'
  | 'leaves_links_at_zero_pose'
  | 'leaves_item_at_zero_pose'
  | 'leaves_lower_links_behind'
  | 'places_at_far_end'
  | 'writes_every_start'
  | 'swaps_reversed_limit';
export type Converted = { document: Buffer; look: Buffer; report: Buffer; refused?: undefined } | { refused: string };
export declare const PLANTED: PlantedName[];
export declare function plantedConverter(name: PlantedName): (params: Record<string, unknown>, file: string | Uint8Array) => Converted;
