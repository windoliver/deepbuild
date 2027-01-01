#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/uio.h>
#include <unistd.h>

#define ANSWER_TEXT "outcome"
#define LINE_MAX_BYTES (2 * PATH_MAX + 256)

int fdatasync(int fd);

struct shared {
  long long armed;
  long long count;
  long long fail_at;
  _Atomic long long data_end;
  _Atomic long long sync_ids;
};

static struct shared *state;
static const char *root;
static size_t root_length;
static int log_fd = -1;
static int data_fd = -1;

__attribute__((constructor)) static void start(void) {
  const char *state_path = getenv("SAVE_SHIM_STATE");
  const char *log_path = getenv("SAVE_SHIM_LOG");
  const char *data_path = getenv("SAVE_SHIM_DATA");
  const char *watched_root = getenv("SAVE_SHIM_ROOT");
  if (!state_path || !log_path || !data_path || !watched_root) return;
  int fd = open(state_path, O_RDWR | O_CLOEXEC);
  if (fd < 0) return;
  void *at = mmap(NULL, sizeof(struct shared), PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  close(fd);
  if (at == MAP_FAILED) return;
  log_fd = open(log_path, O_WRONLY | O_APPEND | O_CREAT | O_CLOEXEC, 0600);
  data_fd = open(data_path, O_WRONLY | O_CREAT | O_CLOEXEC, 0600);
  if (log_fd < 0 || data_fd < 0) return;
  root = watched_root;
  root_length = strlen(root);
  state = at;
}

static void emit(const char *line) {
  int kept = errno;
  ssize_t ignored = write(log_fd, line, strlen(line));
  (void)ignored;
  errno = kept;
}

static int watched(const char *path) {
  return strncmp(path, root, root_length) == 0 && (path[root_length] == '/' || path[root_length] == 0);
}

static void tell_answer(int fd, const struct iovec *v, int parts) {
  struct stat st;
  int kept = errno;
  if (state && fstat(fd, &st) == 0 && S_ISSOCK(st.st_mode)) {
    for (int i = 0; i < parts; i++) {
      if (!memmem(v[i].iov_base, v[i].iov_len, ANSWER_TEXT, strlen(ANSWER_TEXT))) continue;
      char line[64];
      snprintf(line, sizeof line, "A\t%d\n", (int)getpid());
      emit(line);
      break;
    }
  }
  errno = kept;
}

static long long keep_bytes(const struct iovec *v, int parts, size_t length) {
  long long at = atomic_fetch_add(&state->data_end, (long long)length);
  long long to = at;
  size_t left = length;
  for (int i = 0; i < parts && left > 0; i++) {
    size_t n = v[i].iov_len < left ? v[i].iov_len : left;
    size_t done = 0;
    while (done < n) {
      ssize_t w = pwrite(data_fd, (const char *)v[i].iov_base + done, n - done, (off_t)(to + (long long)done));
      if (w <= 0) return at;
      done += (size_t)w;
    }
    to += (long long)n;
    left -= n;
  }
  return at;
}

static void wrote(int fd, const struct iovec *v, int parts, ssize_t done, long long offset) {
  struct stat st;
  char path[PATH_MAX];
  int kept = errno;
  if (state && done > 0 && fd != log_fd && fd != data_fd && fstat(fd, &st) == 0 && S_ISREG(st.st_mode) && fcntl(fd, F_GETPATH, path) != -1 && watched(path)) {
    if (offset < 0) offset = (long long)lseek(fd, 0, SEEK_CUR) - done;
    long long at = keep_bytes(v, parts, (size_t)done);
    char line[LINE_MAX_BYTES];
    snprintf(line, sizeof line, "W\t%lld:%llu\t%lld\t%zd\t%lld\t%s\n", (long long)st.st_dev, (unsigned long long)st.st_ino, offset, done, at, path);
    emit(line);
  }
  errno = kept;
}

static long long sync_began(const char *op, int fd) {
  struct stat st;
  char path[PATH_MAX];
  int kept = errno;
  long long id = 0;
  if (state && fstat(fd, &st) == 0) {
    if (fcntl(fd, F_GETPATH, path) == -1) strlcpy(path, "a file with no path", sizeof path);
    id = atomic_fetch_add(&state->sync_ids, 1) + 1;
    char line[LINE_MAX_BYTES];
    snprintf(line, sizeof line, "B\t%lld\t%s\t%lld:%llu\t%s\n", id, op, (long long)st.st_dev, (unsigned long long)st.st_ino, path);
    emit(line);
  }
  errno = kept;
  return id;
}
static void sync_ended(long long id, int result) {
  if (id == 0 || result == -1) return;
  char line[64];
  snprintf(line, sizeof line, "S\t%lld\n", id);
  emit(line);
}

static int shim_fsync(int fd) {
  long long id = sync_began("fsync", fd);
  int r = fsync(fd);
  sync_ended(id, r);
  return r;
}
static int shim_fdatasync(int fd) {
  long long id = sync_began("fdatasync", fd);
  int r = fdatasync(fd);
  sync_ended(id, r);
  return r;
}
static int shim_fcntl(int fd, int cmd, ...) {
  va_list given;
  va_start(given, cmd);
  void *arg = va_arg(given, void *);
  va_end(given);
  if (cmd != F_FULLFSYNC && cmd != F_BARRIERFSYNC) return fcntl(fd, cmd, arg);
  long long id = sync_began(cmd == F_FULLFSYNC ? "F_FULLFSYNC" : "F_BARRIERFSYNC", fd);
  int r = fcntl(fd, cmd, arg);
  sync_ended(id, r);
  return r;
}

static ssize_t shim_write(int fd, const void *b, size_t n) {
  struct iovec v = {(void *)b, n};
  tell_answer(fd, &v, 1);
  ssize_t r = write(fd, b, n);
  wrote(fd, &v, 1, r, -1);
  return r;
}
static ssize_t shim_writev(int fd, const struct iovec *v, int c) {
  tell_answer(fd, v, c);
  ssize_t r = writev(fd, v, c);
  wrote(fd, v, c, r, -1);
  return r;
}
static ssize_t shim_pwrite(int fd, const void *b, size_t n, off_t o) {
  struct iovec v = {(void *)b, n};
  ssize_t r = pwrite(fd, b, n, o);
  wrote(fd, &v, 1, r, (long long)o);
  return r;
}
static ssize_t shim_sendmsg(int fd, const struct msghdr *m, int flags) {
  tell_answer(fd, m->msg_iov, (int)m->msg_iovlen);
  return sendmsg(fd, m, flags);
}
static ssize_t shim_send(int fd, const void *b, size_t n, int flags) {
  struct iovec v = {(void *)b, n};
  tell_answer(fd, &v, 1);
  return send(fd, b, n, flags);
}
static int shim_rename(const char *from, const char *to) {
  char before[PATH_MAX], after[PATH_MAX];
  int known = state && realpath(from, before) != NULL;
  int r = rename(from, to);
  int kept = errno;
  if (r == 0 && known && realpath(to, after) && watched(after)) {
    char line[LINE_MAX_BYTES];
    snprintf(line, sizeof line, "R\t%s\t%s\n", before, after);
    emit(line);
  }
  errno = kept;
  return r;
}

#define INTERPOSE(replacement, original)                                                                        \
  __attribute__((used)) static const struct {                                                                   \
    const void *shim;                                                                                           \
    const void *real;                                                                                           \
  } interpose_##original __attribute__((section("__DATA,__interpose"))) = {(const void *)replacement, (const void *)original};
INTERPOSE(shim_fsync, fsync)
INTERPOSE(shim_fdatasync, fdatasync)
INTERPOSE(shim_fcntl, fcntl)
INTERPOSE(shim_write, write)
INTERPOSE(shim_writev, writev)
INTERPOSE(shim_pwrite, pwrite)
INTERPOSE(shim_sendmsg, sendmsg)
INTERPOSE(shim_send, send)
INTERPOSE(shim_rename, rename)
