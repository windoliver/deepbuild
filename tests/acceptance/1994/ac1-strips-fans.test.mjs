import { after, test } from 'node:test';
import { TEST_MS, asImported, asTriangleList, glbJson, holds, imported, judgeFails, judgePasses, none, quadGlb, quadProblems, tidy } from './helpers.mjs';

const AC1 = 'AC1 #1994.effb7a4f';

after(tidy);

const [A, B, C, D] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
const FORMS = [
  { node: 0, name: 'the triangle list with indices', mode: 4, corners: [A, B, C, D], indices: [0, 1, 2, 0, 2, 3] },
  { node: 1, name: 'the triangle list without indices', mode: 4, corners: [A, B, C, A, C, D] },
  { node: 2, name: 'the triangle strip with indices', mode: 5, corners: [A, B, C, D], indices: [0, 1, 3, 2] },
  { node: 3, name: 'the triangle strip without indices', mode: 5, corners: [A, B, D, C] },
  { node: 4, name: 'the triangle fan with indices', mode: 6, corners: [C, A, D, B], indices: [1, 3, 0, 2] },
  { node: 5, name: 'the triangle fan without indices', mode: 6, corners: [A, B, C, D] },
];
const WHO = 'the import of the unit quad three ways';
const judged = (answer) => quadProblems(answer, FORMS, [A, B, C, D], WHO);

test(`${AC1} a .glb of one unit quad as a triangle list, a triangle strip and a triangle fan, each with and without indices, imports all six with 2 triangles, every face normal within 1e-6 of +Z and the same four corner positions`, { timeout: TEST_MS }, () => {
  const glb = quadGlb(FORMS);
  const primitives = glbJson(glb).meshes.map((mesh) => mesh.primitives[0]);
  holds(primitives.map((primitive) => primitive.mode).join() === '4,4,5,5,6,6', 'the file holds a triangle list, a triangle strip and a triangle fan, two of each');
  holds(primitives.map((primitive) => primitive.indices !== undefined).join() === 'true,false,true,false,true,false', 'each of the three is there with and without indices');

  judgePasses(judged(asImported(FORMS.map((form) => [asTriangleList(form)]))), 'an import that makes each form its two triangles, winding kept');
  judgeFails(judged(asImported(FORMS.map((form) => (form.mode === 4 ? [asTriangleList(form)] : [])))), 'imports with 0 triangles, not 2', 'an import that skips the strip and the fan');
  judgeFails(judged(asImported(FORMS.map((form) => [asTriangleList(form, false)]))), 'is −Z, not within 1e-6 of +Z', 'an import that converts a strip without turning every second triangle');
  judgeFails(judged({ imported: { nodes: [] } }), 'imports with 0 triangles, not 2', 'a reader that answers nothing');

  none(judged(imported(glb, 'quad')), WHO);
});
