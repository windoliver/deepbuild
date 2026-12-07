// The Node-API addon benchmarks/thread-reader.mjs loads (#1554), whose threadInstructions() is the benchmarks' reader of
// one thread beside process-reader.mjs's of a whole process; it reads null, never 0, where this can't be built or
// loaded (off macOS, no cc or no Node headers beside the node that runs it). read() gives the calling thread's instructions retired so far,
// kernel work included, from macOS's thread_selfcounts, or 0 where the call is missing or fails. The call isn't in the
// SDK headers, so it is looked up at run time. Type 1 is THSC_CPI: instructions, then cycles.
#include <dlfcn.h>
#include <node_api.h>
#include <stdint.h>

typedef int (*self_counts)(int type, void *buf, size_t nbytes);

static napi_value read_count(napi_env env, napi_callback_info info) {
  static self_counts call;
  if (!call) call = (self_counts)dlsym(RTLD_DEFAULT, "thread_selfcounts");
  uint64_t counts[2] = {0, 0};
  if (call && call(1, counts, sizeof counts)) counts[0] = 0;
  napi_value count;
  napi_create_double(env, (double)counts[0], &count);
  return count;
}

NAPI_MODULE_INIT() {
  napi_value read;
  napi_create_function(env, "read", NAPI_AUTO_LENGTH, read_count, NULL, &read);
  napi_set_named_property(env, exports, "read", read);
  return exports;
}
