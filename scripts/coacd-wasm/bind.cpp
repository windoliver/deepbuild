#include <coacd.h>
#include <emscripten/bind.h>

#include <exception>
#include <string>
#include <vector>

using namespace emscripten;

struct Hulls {
  std::vector<double> flat;
  std::string error;
};

Hulls decompose(val vertices, val faces, double threshold, int max_hulls, int max_points) {
  coacd::Mesh input;
  const unsigned nv = vertices["length"].as<unsigned>() / 3;
  const unsigned nf = faces["length"].as<unsigned>() / 3;
  input.vertices.resize(nv);
  input.indices.resize(nf);
  for (unsigned i = 0; i < nv; i++) input.vertices[i] = {vertices[i * 3].as<double>(), vertices[i * 3 + 1].as<double>(), vertices[i * 3 + 2].as<double>()};
  for (unsigned i = 0; i < nf; i++) input.indices[i] = {faces[i * 3].as<int>(), faces[i * 3 + 1].as<int>(), faces[i * 3 + 2].as<int>()};
  Hulls out;
  try {
    auto parts = coacd::CoACD(input, threshold, max_hulls, "off", 50, 2000, 20, 150, 3, false, true, true, max_points, false, 0.01, "ch", 0, false);
    out.flat.push_back(static_cast<double>(parts.size()));
    for (auto &p : parts) {
      out.flat.push_back(static_cast<double>(p.vertices.size()));
      out.flat.push_back(static_cast<double>(p.indices.size()));
      for (auto &v : p.vertices) out.flat.insert(out.flat.end(), {v[0], v[1], v[2]});
      for (auto &f : p.indices) out.flat.insert(out.flat.end(), {static_cast<double>(f[0]), static_cast<double>(f[1]), static_cast<double>(f[2])});
    }
  } catch (const std::exception &e) {
    out.error = e.what();
  }
  return out;
}

EMSCRIPTEN_BINDINGS(coacd) {
  register_vector<double>("Doubles");
  value_object<Hulls>("Hulls").field("flat", &Hulls::flat).field("error", &Hulls::error);
  function("decompose", &decompose);
}
