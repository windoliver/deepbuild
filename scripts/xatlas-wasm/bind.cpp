#include <xatlas.h>

#include <cstdint>
#include <cstdlib>
#include <cstring>

extern "C" {

uint32_t *unwrap(uint32_t items, uint32_t vertexCount, const float *positions, uint32_t faceCount, const uint32_t *indices, const bool *ignored, const uint32_t *materials, float texelsPerUnit, uint32_t padding, int rotate) {
  xatlas::Atlas *atlas = xatlas::Create();
  for (uint32_t i = 0; i < items; i++) {
    xatlas::MeshDecl mesh;
    mesh.vertexPositionData = positions + static_cast<size_t>(i) * vertexCount * 3;
    mesh.vertexPositionStride = sizeof(float) * 3;
    mesh.vertexCount = vertexCount;
    mesh.indexData = indices;
    mesh.indexCount = faceCount * 3;
    mesh.indexFormat = xatlas::IndexFormat::UInt32;
    mesh.faceIgnoreData = ignored + static_cast<size_t>(i) * faceCount;
    mesh.faceMaterialData = materials;
    if (xatlas::AddMesh(atlas, mesh, items) != xatlas::AddMeshError::Success) {
      xatlas::Destroy(atlas);
      return nullptr;
    }
  }
  xatlas::ChartOptions chart;
  chart.fixWinding = true;
  xatlas::PackOptions pack;
  pack.texelsPerUnit = texelsPerUnit;
  pack.padding = padding;
  pack.rotateCharts = false;
  pack.bruteForce = true;
  pack.rotateChartsToAxis = rotate != 0;
  xatlas::Generate(atlas, chart, pack);
  size_t words = 3;
  for (uint32_t m = 0; m < atlas->meshCount; m++) words += 2 + atlas->meshes[m].vertexCount * 4 + atlas->meshes[m].indexCount;
  uint32_t *out = static_cast<uint32_t *>(malloc(words * sizeof(uint32_t)));
  size_t at = 0;
  out[at++] = atlas->width;
  out[at++] = atlas->height;
  out[at++] = atlas->meshCount;
  for (uint32_t m = 0; m < atlas->meshCount; m++) {
    const xatlas::Mesh &mesh = atlas->meshes[m];
    out[at++] = mesh.vertexCount;
    out[at++] = mesh.indexCount;
    for (uint32_t v = 0; v < mesh.vertexCount; v++) {
      const xatlas::Vertex &vertex = mesh.vertexArray[v];
      out[at++] = vertex.xref;
      out[at++] = static_cast<uint32_t>(vertex.chartIndex);
      memcpy(&out[at++], &vertex.uv[0], sizeof(float));
      memcpy(&out[at++], &vertex.uv[1], sizeof(float));
    }
    memcpy(&out[at], mesh.indexArray, mesh.indexCount * sizeof(uint32_t));
    at += mesh.indexCount;
  }
  xatlas::Destroy(atlas);
  return out;
}
}
