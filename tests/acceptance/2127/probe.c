#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <stdint.h>
#include <pthread.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <netinet/in.h>
#include <arpa/inet.h>

#ifndef AF_NETLINK
#define AF_NETLINK 16
#endif

static FILE *out;

static void emit(const char *op, int ok, int err, long ret) {
  const char *name = ok ? ""
    : err == EPERM ? "EPERM"
    : err == EACCES ? "EACCES"
    : err == ENOSYS ? "ENOSYS"
    : err == EAFNOSUPPORT ? "EAFNOSUPPORT"
    : strerror(err);
  fprintf(out, "{\"op\":\"%s\",\"ok\":%s,\"errno\":\"%s\",\"ret\":%ld}\n", op, ok ? "true" : "false", name, ret);
  fflush(out);
}

static volatile uint16_t *family;
static volatile int swapping = 1;

static void *swapper(void *arg) {
  (void)arg;
  while (swapping) {
    *family = AF_NETLINK;
    *family = AF_INET;
  }
  return NULL;
}

static int race(const char *port_s) {
  struct sockaddr_in addr;
  memset(&addr, 0, sizeof addr);
  addr.sin_family = AF_INET;
  addr.sin_port = htons((unsigned short)atoi(port_s));
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  family = (volatile uint16_t *)&addr.sin_family;
  pthread_t thread;
  if (pthread_create(&thread, NULL, swapper, NULL) != 0) {
    emit("race", 0, errno, -1);
    return 1;
  }
  long loops = 40000;
  for (long i = 0; i < loops; i++) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) continue;
    connect(fd, (struct sockaddr *)&addr, sizeof addr);
    close(fd);
  }
  swapping = 0;
  pthread_join(thread, NULL);
  emit("race", 1, 0, loops);
  return 0;
}

static int x32(void) {
#if defined(__x86_64__)
  errno = 0;
  long ret = syscall((long)(0x40000000UL | __NR_getpid));
  emit("x32", ret >= 0, errno, ret);
#else
  emit("x32-not-x86_64", 0, 0, -1);
#endif
  return 0;
}

static int do_listen(void) {
  int fd = socket(AF_INET, SOCK_STREAM, 0);
  if (fd < 0) {
    emit("listen", 0, errno, -1);
    return 1;
  }
  errno = 0;
  int rc = listen(fd, 16);
  emit("listen", rc == 0, errno, rc);
  close(fd);
  return 0;
}

int main(int argc, char **argv) {
  if (argc < 3) {
    fprintf(stderr, "probe: usage: probe <race|x32|listen> <outfile> [port]\n");
    return 2;
  }
  out = fopen(argv[2], "w");
  if (!out) {
    perror("probe: fopen");
    return 2;
  }
  int rc;
  if (strcmp(argv[1], "race") == 0) {
    if (argc < 4) { fprintf(stderr, "probe: race needs a port\n"); fclose(out); return 2; }
    rc = race(argv[3]);
  } else if (strcmp(argv[1], "x32") == 0) {
    rc = x32();
  } else if (strcmp(argv[1], "listen") == 0) {
    rc = do_listen();
  } else {
    fprintf(stderr, "probe: unknown mode %s\n", argv[1]);
    fclose(out);
    return 2;
  }
  fclose(out);
  return rc;
}
