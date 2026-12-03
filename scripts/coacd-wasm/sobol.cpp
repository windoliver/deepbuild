#include "sobol.h"

#include <cstdint>

void i4_sobol(int dim_num, int *seed, float quasi[]) {
  uint32_t index = *seed < 0 ? 0u : static_cast<uint32_t>(*seed);
  uint32_t x = 0, y = 0, v = 0x80000000u, w = 0x80000000u;
  for (int bit = 0; bit < 32 && index; bit++, index >>= 1) {
    if (index & 1u) {
      x ^= v;
      y ^= w;
    }
    v >>= 1;
    w ^= w >> 1;
  }
  const float scale = 1.0f / 4294967296.0f;
  if (dim_num > 0) quasi[0] = static_cast<float>(x) * scale;
  if (dim_num > 1) quasi[1] = static_cast<float>(y) * scale;
  for (int d = 2; d < dim_num; d++) quasi[d] = 0.5f;
  *seed += 1;
}
