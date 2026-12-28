#include <Alembic/AbcCoreOgawa/All.h>
#include <Alembic/AbcGeom/All.h>
#include <cstdio>
#include <vector>

using namespace Alembic::AbcGeom;

static void writeBlob(OObject parent) {
  OArchive archive = parent.getArchive();
  uint32_t shapeRate = archive.addTimeSampling(TimeSampling(1.0 / 24.0, 0.0));
  OXform blob(parent, "blob");
  XformSample still;
  blob.getSchema().set(still);
  OPolyMesh shape(blob, "blobShape", shapeRate);
  std::vector<std::vector<V3f>> samples = {
    {V3f(0, 0, 0), V3f(0, 0, 1), V3f(1, 0, 1), V3f(1, 0, 0)},
    {V3f(0, 0, 0), V3f(0, 0, 1), V3f(0.5f, 0, 1.5f), V3f(1, 0, 1), V3f(1, 0, 0)},
    {V3f(0, 0.1f, 0), V3f(0, 0.1f, 1), V3f(1, 0.1f, 1), V3f(1, 0.1f, 0)},
  };
  for (const std::vector<V3f> &points : samples) {
    std::vector<int32_t> indices;
    for (size_t i = 0; i < points.size(); ++i) indices.push_back(int32_t(i));
    std::vector<int32_t> counts = {int32_t(points.size())};
    OPolyMeshSchema::Sample sample{V3fArraySample(points), Int32ArraySample(indices), Int32ArraySample(counts)};
    shape.getSchema().set(sample);
  }
}

int main(int argc, char **argv) {
  if (argc != 3) {
    std::fprintf(stderr, "usage: alembic-writer <out.abc> <writer name>\n");
    return 2;
  }
  OArchive archive = CreateArchiveWithInfo(Alembic::AbcCoreOgawa::WriteArchive(), argv[1], argv[2], "acceptance fixture, metres, +Y up");
  writeBlob(archive.getTop());
  return 0;
}
