import { quad, type JsonObject, type Ortho, type Rgb, type Tri, type V3 } from '../../428/reference.ts';
import type { Light } from './reference.ts';

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode';
const CCBY = 'https://creativecommons.org/licenses/by/4.0/legalcode';
const lic = (id: 'CC0-1.0' | 'CC-BY-4.0', credit: string): JsonObject => ({ id, terms: id === 'CC0-1.0' ? CC0 : CCBY, shareable: true, credit });

export interface Backdrop { items: Record<string, JsonObject>; tris: Tri[]; color: (p: V3) => Rgb }
export interface SampleSetup {
  name: string;
  path: string;
  sha256: string;
  size: number;
  license: JsonObject;
  view: Ortho;
  light: Light;
  backdrop: Backdrop | null;
  judged: number[];
}

const whiteBackdrop = (z: number, half: number): Backdrop => ({
  items: {
    backdrop_white: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true } },
    backdrop: { kind: 'mark.box@1', params: { size: [2 * half, 2 * half, half / 1000] }, at: { pos: [0, 0, z - half / 2000], rot: [0, 0, 0] }, material: 'backdrop_white' },
  },
  tris: quad(-half, -half, half, half, z, -1, -1),
  color: () => [1, 1, 1],
});

const glb = (name: string): string => `Models/${name}/glTF-Binary/${name}.glb`;

export const SAMPLES: SampleSetup[] = [
  {
    name: 'IridescenceLamp', path: glb('IridescenceLamp'), sha256: '17cfdc79ec9e38fadb28db159734c5f9592ca423977b546e5057e350ba29ff13', size: 4083912,
    license: lic('CC-BY-4.0', '© 2022 Wayfair, LLC; by Eric Chadwick (IridescenceLamp, CC BY 4.0)'),
    view: { target: [0, 0.126, 0], viewWidth: 0.24, size: [960, 720] }, light: 'none', backdrop: whiteBackdrop(-0.2, 1), judged: [1],
  },
  {
    name: 'AnisotropyBarnLamp', path: glb('AnisotropyBarnLamp'), sha256: '0e728826c30bd6f3a18a0911db9f5f9ddc2dafa8e20bf9c3312c9625d1e32a24', size: 7833440,
    license: lic('CC-BY-4.0', '© 2023 Wayfair, LLC; by Eric Chadwick (AnisotropyBarnLamp, CC BY 4.0)'),
    view: { target: [0, 0.003, 0], viewWidth: 0.06, size: [600, 600] }, light: 'sun', backdrop: null, judged: [0],
  },
  {
    name: 'SpecularTest', path: glb('SpecularTest'), sha256: 'cf789c68c3ab4b74877da3c5992c612c213f9c901ed4fafbf9be362f434e48d9', size: 223376,
    license: lic('CC-BY-4.0', '© 2021 Analytical Graphics, Inc.; by Ed Mackey (SpecularTest, CC BY 4.0)'),
    view: { target: [0.105, 0, 0], viewWidth: 0.6, size: [1200, 1600] }, light: 'furnace', backdrop: null, judged: [6, 12, 18],
  },
  {
    name: 'AttenuationTest', path: glb('AttenuationTest'), sha256: '7ca161b7f8a9e4b2ac1f7f75816b5848bb31f3b4c226c4cb731b487c8809b756', size: 57532,
    license: lic('CC-BY-4.0', '© 2021 Analytical Graphics, Inc.; by Ed Mackey (AttenuationTest, CC BY 4.0)'),
    view: { target: [1.25, 0, 0], viewWidth: 12, size: [960, 1120] }, light: 'none', backdrop: whiteBackdrop(-0.5, 30), judged: [6],
  },
  {
    name: 'TransmissionTest', path: glb('TransmissionTest'), sha256: 'dd9732dae5517f8605ad4324d78b077b969c3e8357c056280d0a4e4b67797d15', size: 1473792,
    license: lic('CC0-1.0', '2020, Adobe (TransmissionTest, CC0 1.0)'),
    view: { target: [-0.016, 0, 0], viewWidth: 1, size: [1000, 760] }, light: 'none', backdrop: whiteBackdrop(-0.2, 2), judged: [1, 9],
  },
  {
    name: 'SheenChair', path: glb('SheenChair'), sha256: 'f0af2a2b102d28d540236306ae19f8fb36842df76bd38cf76f063f9bd2853399', size: 4125648,
    license: lic('CC0-1.0', '© 2020 Wayfair, LLC; by Eric Chadwick (SheenChair, CC0 1.0)'),
    view: { target: [0.1, 0.45, 0], viewWidth: 0.04, size: [400, 400] }, light: 'sun', backdrop: null, judged: [0],
  },
];
