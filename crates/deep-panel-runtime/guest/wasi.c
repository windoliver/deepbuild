#include <stdint.h>
#include <wasi/api.h>
static uint64_t ticks;

int32_t __imported_wasi_snapshot_preview1_clock_time_get(int32_t id, int64_t precision, int32_t time) {
    *(uint64_t *)(uintptr_t)time = ++ticks;
    return 0;
}

int32_t __imported_wasi_snapshot_preview1_fd_close(int32_t fd) { return __WASI_ERRNO_BADF; }

int32_t __imported_wasi_snapshot_preview1_fd_fdstat_get(int32_t fd, int32_t stat) { return __WASI_ERRNO_BADF; }

int32_t __imported_wasi_snapshot_preview1_fd_seek(int32_t fd, int64_t offset, int32_t whence, int32_t out) { return __WASI_ERRNO_BADF; }

int32_t __imported_wasi_snapshot_preview1_fd_write(int32_t fd, int32_t iovs, int32_t len, int32_t out) {
    const __wasi_ciovec_t *v = (const __wasi_ciovec_t *)(uintptr_t)iovs;
    uint32_t n = 0;
    for (int32_t i = 0; i < len; i++) n += v[i].buf_len;
    *(uint32_t *)(uintptr_t)out = n;
    return 0;
}

