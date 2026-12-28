#include <Alembic/AbcCoreOgawa/All.h>
#include <Alembic/AbcGeom/All.h>
#include <cstdio>
#include <string>
#include <vector>

using namespace Alembic::AbcGeom;

static const std::vector<std::vector<V3f>> BLOB_SAMPLES = {
  {V3f(0, 0, 0), V3f(0, 0, 1), V3f(1, 0, 1), V3f(1, 0, 0)},
  {V3f(0, 0, 0), V3f(0, 0, 1), V3f(0.5f, 0, 1.5f), V3f(1, 0, 1), V3f(1, 0, 0)},
  {V3f(0, 0.1f, 0), V3f(0, 0.1f, 1), V3f(1, 0.1f, 1), V3f(1, 0.1f, 0)},
};

static void writeBlob(OObject parent) {
  OArchive archive = parent.getArchive();
  uint32_t shapeRate = archive.addTimeSampling(TimeSampling(1.0 / 24.0, 0.0));
  OXform blob(parent, "blob");
  XformSample still;
  blob.getSchema().set(still);
  OPolyMesh shape(blob, "blobShape", shapeRate);
  for (const std::vector<V3f> &points : BLOB_SAMPLES) {
    std::vector<int32_t> indices;
    std::vector<V2f> uvs;
    for (size_t i = 0; i < points.size(); ++i) {
      indices.push_back(int32_t(i));
      uvs.push_back(V2f(points[i].x, points[i].z / 1.5f));
    }
    std::vector<uint32_t> uvIndices(indices.begin(), indices.end());
    std::vector<int32_t> counts = {int32_t(points.size())};
    OV2fGeomParam::Sample uv(V2fArraySample(uvs), UInt32ArraySample(uvIndices), kFacevaryingScope);
    OPolyMeshSchema::Sample sample(V3fArraySample(points), Int32ArraySample(indices), Int32ArraySample(counts), uv);
    shape.getSchema().set(sample);
  }
}

int main(int argc, char **argv) {
  if (argc != 4 || std::string(argv[1]) != "blob") {
    std::fprintf(stderr, "usage: alembic-writer blob <out.abc> <writer name>\n");
    return 2;
  }
  OArchive archive = CreateArchiveWithInfo(Alembic::AbcCoreOgawa::WriteArchive(), argv[2], argv[3], "acceptance fixture, metres, +Y up");
  writeBlob(archive.getTop());
  return 0;
}
