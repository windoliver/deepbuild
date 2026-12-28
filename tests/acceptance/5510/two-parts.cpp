#include <Alembic/AbcCoreOgawa/All.h>
#include <Alembic/AbcGeom/All.h>

#include <iostream>
#include <string>
#include <vector>

using namespace Alembic::AbcGeom;

static std::vector<V3f> triangleCentredAt(float x) {
  return {V3f(x - 1.0f, 0.0f, 0.0f), V3f(x + 1.0f, 0.0f, 0.0f), V3f(x, 3.0f, 0.0f)};
}

static void writePart(OObject top, uint32_t twoPerSecond, const char *name, const std::vector<float> &centres) {
  OPolyMesh part(top, name, twoPerSecond);
  std::vector<int32_t> corners = {0, 1, 2};
  std::vector<int32_t> counts = {3};
  for (float x : centres) {
    std::vector<V3f> p = triangleCentredAt(x);
    part.getSchema().set(OPolyMeshSchema::Sample(V3fArraySample(p), Int32ArraySample(corners), Int32ArraySample(counts)));
  }
}

int main(int argc, char **argv) {
  if (argc != 3) { std::cerr << "usage: two-parts <stationary|moving> <out.abc>\n"; return 2; }
  std::string which = argv[1];
  if (which != "stationary" && which != "moving") { std::cerr << "unknown case " << which << "\n"; return 2; }
  OArchive archive(Alembic::AbcCoreOgawa::WriteArchive(), argv[2]);
  uint32_t twoPerSecond = archive.addTimeSampling(TimeSampling(0.5, 0.0));
  OObject top(archive, kTop);
  writePart(top, twoPerSecond, "left", {0.0f, 0.0f});
  writePart(top, twoPerSecond, "right", {10.0f, which == "moving" ? 12.0f : 10.0f});
  return 0;
}
