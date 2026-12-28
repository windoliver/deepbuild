#include <Alembic/AbcCoreOgawa/All.h>
#include <Alembic/AbcGeom/All.h>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

using namespace Alembic::AbcGeom;

static const int COLUMNS = 40;
static const int ROWS = 25;
static const double SPACING = 0.025;
static const double LIFT = 1.0;
static const double SPEED = 0.5;
static const double WAVE = 0.1;
static const int SHAPE_SAMPLES = 120;
static const int TRANSFORM_SAMPLES = 239;

static std::vector<V3f> clothAt(double t) {
  std::vector<V3f> points;
  for (int j = 0; j < ROWS; ++j)
    for (int i = 0; i < COLUMNS; ++i) {
      double x = i * SPACING;
      double z = j * SPACING;
      points.push_back(V3f(float(x), float(WAVE * std::sin(2.0 * M_PI * (t + x))), float(z)));
    }
  return points;
}

static void writeCloth(OObject parent) {
  OArchive archive = parent.getArchive();
  uint32_t shapeRate = archive.addTimeSampling(TimeSampling(1.0 / 24.0, 0.0));
  uint32_t transformRate = archive.addTimeSampling(TimeSampling(1.0 / 48.0, 0.0));
  OXform cloth(parent, "cloth", transformRate);
  for (int k = 0; k < TRANSFORM_SAMPLES; ++k) {
    XformSample sample;
    sample.setTranslation(V3d(SPEED * k / 48.0, LIFT, 0.0));
    cloth.getSchema().set(sample);
  }
  std::vector<int32_t> indices;
  std::vector<int32_t> counts;
  for (int j = 0; j + 1 < ROWS; ++j)
    for (int i = 0; i + 1 < COLUMNS; ++i) {
      int a = j * COLUMNS + i;
      indices.push_back(a);
      indices.push_back(a + COLUMNS);
      indices.push_back(a + COLUMNS + 1);
      indices.push_back(a + 1);
      counts.push_back(4);
    }
  std::vector<V2f> uvs;
  for (int j = 0; j < ROWS; ++j)
    for (int i = 0; i < COLUMNS; ++i) uvs.push_back(V2f(float(i) / (COLUMNS - 1), float(j) / (ROWS - 1)));
  std::vector<uint32_t> uvIndices(indices.begin(), indices.end());
  OPolyMesh shape(cloth, "clothShape", shapeRate);
  for (int k = 0; k < SHAPE_SAMPLES; ++k) {
    std::vector<V3f> points = clothAt(k / 24.0);
    OV2fGeomParam::Sample uv(V2fArraySample(uvs), UInt32ArraySample(uvIndices), kFacevaryingScope);
    OPolyMeshSchema::Sample sample(V3fArraySample(points), Int32ArraySample(indices), Int32ArraySample(counts), uv);
    shape.getSchema().set(sample);
  }
}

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

static void writeRopeAndSpray(OObject parent) {
  OXform rope(parent, "rope");
  XformSample ropePlace;
  ropePlace.setTranslation(V3d(0, 2, 0));
  rope.getSchema().set(ropePlace);
  OCurves ropeShape(rope, "ropeShape");
  std::vector<V3f> ropePoints = {V3f(0, 0, 0), V3f(0.3f, 0.1f, 0), V3f(0.6f, 0, 0), V3f(0.9f, 0.1f, 0)};
  std::vector<int32_t> ropeCounts = {4};
  ropeShape.getSchema().set(OCurvesSchema::Sample(V3fArraySample(ropePoints), Int32ArraySample(ropeCounts), kLinear, kNonPeriodic));
  OXform spray(parent, "spray");
  XformSample sprayPlace;
  sprayPlace.setTranslation(V3d(0, 3, 0));
  spray.getSchema().set(sprayPlace);
  OPoints sprayShape(spray, "sprayShape");
  std::vector<V3f> sprayPoints = {V3f(0, 0, 0), V3f(0.1f, 0, 0), V3f(0, 0.1f, 0), V3f(0, 0, 0.1f), V3f(0.1f, 0.1f, 0.1f)};
  std::vector<uint64_t> ids = {0, 1, 2, 3, 4};
  sprayShape.getSchema().set(OPointsSchema::Sample(V3fArraySample(sprayPoints), UInt64ArraySample(ids)));
}

int main(int argc, char **argv) {
  if (argc != 4) {
    std::fprintf(stderr, "usage: alembic-writer cloth|blob|mixed <out.abc> <writer name>\n");
    return 2;
  }
  std::string what = argv[1];
  OArchive archive = CreateArchiveWithInfo(Alembic::AbcCoreOgawa::WriteArchive(), argv[2], argv[3], "acceptance fixture, metres, +Y up");
  if (what == "cloth") writeCloth(archive.getTop());
  else if (what == "blob") writeBlob(archive.getTop());
  else if (what == "mixed") {
    writeCloth(archive.getTop());
    writeRopeAndSpray(archive.getTop());
  } else {
    std::fprintf(stderr, "unknown fixture %s\n", what.c_str());
    return 2;
  }
  return 0;
}
