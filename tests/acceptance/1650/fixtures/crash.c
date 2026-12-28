#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define MIB (1024 * 1024)

static void tell_pid(const char *file) {
  printf("pid %d\n", getpid());
  fflush(stdout);
  if (!file) return;
  FILE *f = fopen(file, "w");
  if (!f) return;
  fprintf(f, "%d\n", getpid());
  fclose(f);
}

#ifdef PADDED
__attribute__((noinline, used)) uint64_t padding(uint64_t n) {
  uint64_t s = n;
  for (uint64_t i = 0; i < n; i++) s = (s * 6364136223846793005ULL + i) ^ (s >> 29) ^ (i << 7) ^ (s * 31);
  return s;
}
#endif

__attribute__((noinline)) void crash_here(volatile int *target) {
  *target = 1650;
}

__attribute__((noinline)) void crash_there(volatile int *target) {
  int lead = 3;
  for (int i = 0; i < lead; i++) target[i] = i;
}

__attribute__((noinline)) void stuck_here(volatile uint64_t *count) {
  for (;;) *count += 1;
}

static void beat(const char *file, long mib) {
  char text[64];
  FILE *f = fopen(file, "w");
  if (!f) return;
  snprintf(text, sizeof text, "%d %ld\n", getpid(), mib);
  fputs(text, f);
  fclose(f);
}

static int alloc(long total, const char *file) {
  uint64_t state = 0x9E3779B97F4A7C15ULL;
  for (long i = 0; i < total; i++) {
    uint64_t *block = malloc(MIB);
    if (!block) return 3;
    for (size_t w = 0; w < MIB / sizeof(uint64_t); w++) {
      state ^= state << 13;
      state ^= state >> 7;
      state ^= state << 17;
      block[w] = state;
    }
    beat(file, i + 1);
  }
  printf("allocated %ld MiB\n", total);
  fflush(stdout);
  for (;;) pause();
}

int main(int argc, char **argv) {
  alarm(120);
  if (argc >= 2 && strcmp(argv[1], "here") == 0) {
    tell_pid(argc >= 3 ? argv[2] : NULL);
    crash_here(NULL);
    return 0;
  }
  if (argc >= 2 && strcmp(argv[1], "there") == 0) {
    tell_pid(argc >= 3 ? argv[2] : NULL);
    crash_there(NULL);
    return 0;
  }
  if (argc == 4 && strcmp(argv[1], "alloc") == 0) {
    tell_pid(NULL);
    return alloc(atol(argv[2]), argv[3]);
  }
  if (argc == 2 && strcmp(argv[1], "stuck") == 0) {
    tell_pid(NULL);
    volatile uint64_t count = 0;
    stuck_here(&count);
  }
  fprintf(stderr, "usage: crash here|there [pid file] | alloc <MiB> <beat file> | stuck\n");
  return 2;
}
