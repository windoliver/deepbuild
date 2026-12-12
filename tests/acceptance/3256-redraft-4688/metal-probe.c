#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

extern void *MTLCreateSystemDefaultDevice(void);
extern void *MTLCopyAllDevices(void);
extern void *MTLCopyAllDevicesWithObserver(void **observer, void *handler);

static void note(const char *what) {
  const char *path = getenv("PROBE_3256_LOG");
  if (path == NULL) return;
  FILE *log = fopen(path, "a");
  if (log == NULL) return;
  fprintf(log, "%d %s\n", (int)getpid(), what);
  fclose(log);
}

static void *created(void) {
  note("MTLCreateSystemDefaultDevice");
  return MTLCreateSystemDefaultDevice();
}

static void *copied(void) {
  note("MTLCopyAllDevices");
  return MTLCopyAllDevices();
}

static void *observed(void **observer, void *handler) {
  note("MTLCopyAllDevicesWithObserver");
  return MTLCopyAllDevicesWithObserver(observer, handler);
}

__attribute__((used)) static const struct { const void *replacement; const void *original; } interposed[] __attribute__((section("__DATA,__interpose"))) = {
  { (const void *)created, (const void *)MTLCreateSystemDefaultDevice },
  { (const void *)copied, (const void *)MTLCopyAllDevices },
  { (const void *)observed, (const void *)MTLCopyAllDevicesWithObserver },
};
