#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include "quickjs.h"

#define IN_CAP (256 * 1024)
#define OUT_CAP (1024 * 1024)
#define DEPTH_CAP 64

static uint8_t in_buf[IN_CAP];
static uint8_t out_buf[OUT_CAP];
static uint32_t out_len;
static uint32_t out_nodes;
static int out_full;

static JSRuntime *rt;
static JSContext *ctx;
static JSValue view = JS_UNDEFINED;
static JSValue draw = JS_UNDEFINED;
static JSValue ask_fn = JS_UNDEFINED;
static uint8_t *package;
static uint32_t package_len;
static JSAtom a_k, a_s, a_c, a_handler;
static int64_t fuel;

extern const char prelude_js[];
extern const uint32_t prelude_js_len;

__attribute__((export_name("in_at"))) uint32_t in_at(void) { return (uint32_t)(uintptr_t)in_buf; }
__attribute__((export_name("in_cap"))) uint32_t in_cap(void) { return IN_CAP; }
__attribute__((export_name("out_at"))) uint32_t out_at(void) { return (uint32_t)(uintptr_t)out_buf; }
__attribute__((export_name("set_fuel"))) void set_fuel(int64_t ticks) { fuel = ticks; }
__attribute__((export_name("fuel_left"))) int64_t fuel_left(void) { return fuel; }

static int spend(JSContext *c, void *opaque) {
    (void)c;
    (void)opaque;
    return --fuel < 0;
}

static void put(const void *p, uint32_t n) {
    if (out_full || n > OUT_CAP - out_len) {
        out_full = 1;
        return;
    }
    memcpy(out_buf + out_len, p, n);
    out_len += n;
}
static void put_u8(uint8_t v) { put(&v, 1); }
static void put_u16(uint16_t v) { put(&v, 2); }
static void put_u32(uint32_t v) { put(&v, 4); }
static void put_f64(double v) { put(&v, 8); }

static void put_text(const char *s, size_t n) {
    if (n > OUT_CAP) {
        out_full = 1;
        return;
    }
    put_u32((uint32_t)n);
    put(s, (uint32_t)n);
}

static int32_t failed(void) {
    JSValue e = JS_GetException(ctx);
    const char *s = JS_ToCString(ctx, e);
    out_len = 0;
    out_full = 0;
    const char *m = s ? s : "the panel threw a value that has no text";
    size_t n = strlen(m);
    if (n > 4096) n = 4096;
    put(m, (uint32_t)n);
    if (s) JS_FreeCString(ctx, s);
    JS_FreeValue(ctx, e);
    return -(int32_t)out_len - 1;
}

static void put_string(JSValueConst v) {
    size_t n;
    const char *s = JS_ToCStringLen(ctx, &n, v);
    if (!s) {
        out_full = 1;
        return;
    }
    put_text(s, n);
    JS_FreeCString(ctx, s);
}

static uint32_t length_of(JSValueConst list) {
    int64_t n = 0;
    if (!JS_IsArray(list) || JS_GetLength(ctx, list, &n) < 0 || n < 0 || n > 0xFFFF) {
        out_full = 1;
        return 0;
    }
    return (uint32_t)n;
}

static void put_value(JSValueConst v) {
    if (JS_IsNumber(v)) {
        double d;
        JS_ToFloat64(ctx, &d, v);
        put_u8(0);
        put_f64(d);
    } else if (JS_IsBool(v)) {
        put_u8(2);
        put_u8(JS_ToBool(ctx, v));
    } else if (JS_IsObject(v)) {
        JSValue h = JS_GetProperty(ctx, v, a_handler);
        uint32_t index = 0;
        int ok = JS_IsNumber(h) && JS_ToUint32(ctx, &index, h) == 0;
        JS_FreeValue(ctx, h);
        if (!ok) {
            out_full = 1;
            return;
        }
        put_u8(3);
        put_u32(index);
    } else {
        put_u8(1);
        put_string(v);
    }
}

static void walk(JSValueConst node, int depth) {
    if (out_full) return;
    if (depth > DEPTH_CAP) {
        out_full = 1;
        return;
    }
    out_nodes++;
    if (!JS_IsObject(node)) {
        put_u8(0);
        put_string(node);
        return;
    }
    JSValue k = JS_GetProperty(ctx, node, a_k);
    int32_t kind = 0;
    JS_ToInt32(ctx, &kind, k);
    JS_FreeValue(ctx, k);
    if (kind <= 0 || kind > 255) {
        out_full = 1;
        return;
    }
    put_u8((uint8_t)kind);
    JSValue s = JS_GetProperty(ctx, node, a_s);
    uint32_t ns = length_of(s);
    put_u16((uint16_t)(ns / 2));
    for (uint32_t i = 0; i + 1 < ns && !out_full; i += 2) {
        JSValue op = JS_GetPropertyUint32(ctx, s, i);
        JSValue value = JS_GetPropertyUint32(ctx, s, i + 1);
        int32_t o = 0;
        JS_ToInt32(ctx, &o, op);
        put_u8((uint8_t)o);
        put_value(value);
        JS_FreeValue(ctx, op);
        JS_FreeValue(ctx, value);
    }
    JS_FreeValue(ctx, s);
    JSValue c = JS_GetProperty(ctx, node, a_c);
    uint32_t nc = length_of(c);
    put_u16((uint16_t)nc);
    for (uint32_t i = 0; i < nc && !out_full; i++) {
        JSValue child = JS_GetPropertyUint32(ctx, c, i);
        walk(child, depth + 1);
        JS_FreeValue(ctx, child);
    }
    JS_FreeValue(ctx, c);
}

static uint32_t read_u32(const uint8_t *p) {
    uint32_t v;
    memcpy(&v, p, 4);
    return v;
}

static int file_of(const char *name, const uint8_t **source, uint32_t *len) {
    uint32_t at = 4 + read_u32(package);
    size_t want = strlen(name);
    while (at + 4 <= package_len) {
        uint32_t n = read_u32(package + at);
        if (n > package_len - at - 4) return 0;
        const uint8_t *file = package + at + 4;
        at += 4 + n;
        if (at + 4 > package_len) return 0;
        uint32_t m = read_u32(package + at);
        if (m > package_len - at - 4) return 0;
        if (n == want && memcmp(file, name, n) == 0) {
            *source = package + at + 4;
            *len = m;
            return 1;
        }
        at += 4 + m;
    }
    return 0;
}

static JSModuleDef *compiled(JSContext *c, const char *text, uint32_t len, const char *name) {
    JSValue f = JS_Eval(c, text, len, name, JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    if (JS_IsException(f)) return NULL;
    JSModuleDef *m = JS_VALUE_GET_PTR(f);
    JS_FreeValue(c, f);
    return m;
}

static JSModuleDef *resolve(JSContext *c, const char *name, void *opaque) {
    (void)opaque;
    if (strcmp(name, "@deepbuild/panel") == 0) return compiled(c, prelude_js, prelude_js_len, "@deepbuild/panel");
    const uint8_t *source;
    uint32_t len;
    if (file_of(name, &source, &len)) {
        char *text = malloc(len + 1);
        if (!text) {
            JS_ThrowOutOfMemory(c);
            return NULL;
        }
        memcpy(text, source, len);
        text[len] = 0;
        JSModuleDef *m = compiled(c, text, len, name);
        free(text);
        return m;
    }
    JS_ThrowReferenceError(c, "a panel imports only @deepbuild/panel and its own files, not %s", name);
    return NULL;
}

static int settle(void) {
    JSContext *c;
    for (;;) {
        int r = JS_ExecutePendingJob(rt, &c);
        if (r <= 0) return r;
    }
}

__attribute__((export_name("load"))) int32_t load(uint32_t len, uint32_t heap) {
    out_len = 0;
    out_full = 0;
    if (rt || len > IN_CAP || len < 8) return -1;
    package = malloc(len);
    if (!package) return -1;
    memcpy(package, in_buf, len);
    package_len = len;
    uint32_t name_len = read_u32(package);
    if (name_len > len - 8) return -1;
    char *entry = malloc(name_len + 1);
    if (!entry) return -1;
    memcpy(entry, package + 4, name_len);
    entry[name_len] = 0;
    const uint8_t *source;
    uint32_t source_len;
    if (!file_of(entry, &source, &source_len)) return -1;
    rt = JS_NewRuntime();
    if (!rt) return -1;
    JS_SetMemoryLimit(rt, heap);
    JS_SetMaxStackSize(rt, 256 * 1024);
    JS_SetInterruptHandler(rt, spend, NULL);
    JS_SetModuleLoaderFunc(rt, NULL, resolve, NULL);
    ctx = JS_NewContext(rt);
    if (!ctx) return -1;
    a_k = JS_NewAtom(ctx, "k");
    a_s = JS_NewAtom(ctx, "s");
    a_c = JS_NewAtom(ctx, "c");
    a_handler = JS_NewAtom(ctx, "handler");
    char *text = malloc(source_len + 1);
    if (!text) return -1;
    memcpy(text, source, source_len);
    text[source_len] = 0;
    JSValue f = JS_Eval(ctx, text, source_len, entry, JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    free(text);
    free(entry);
    if (JS_IsException(f)) return failed();
    JSModuleDef *m = JS_VALUE_GET_PTR(f);
    JSValue r = JS_EvalFunction(ctx, f);
    if (JS_IsException(r)) return failed();
    if (settle() < 0) return failed();
    if (JS_PromiseState(ctx, r) == JS_PROMISE_REJECTED) {
        JS_Throw(ctx, JS_PromiseResult(ctx, r));
        JS_FreeValue(ctx, r);
        return failed();
    }
    JS_FreeValue(ctx, r);
    JSValue ns = JS_GetModuleNamespace(ctx, m);
    JSValue def = JS_GetPropertyStr(ctx, ns, "default");
    JS_FreeValue(ctx, ns);
    JSValue global = JS_GetGlobalObject(ctx);
    JSValue api = JS_GetPropertyStr(ctx, global, "__panel");
    JS_FreeValue(ctx, global);
    JSValue mount = JS_GetPropertyStr(ctx, api, "mount");
    draw = JS_GetPropertyStr(ctx, api, "draw");
    ask_fn = JS_GetPropertyStr(ctx, api, "ask");
    JS_FreeValue(ctx, api);
    view = JS_Call(ctx, mount, JS_UNDEFINED, 1, (JSValueConst *)&def);
    JS_FreeValue(ctx, mount);
    JS_FreeValue(ctx, def);
    if (JS_IsException(view)) return failed();
    if (settle() < 0) return failed();
    return 0;
}

__attribute__((export_name("render"))) int32_t render(void) {
    if (!ctx) return -1;
    out_len = 0;
    out_full = 0;
    out_nodes = 0;
    JSValue tree = JS_Call(ctx, draw, JS_UNDEFINED, 0, NULL);
    if (!JS_IsException(tree) && settle() < 0) {
        JS_FreeValue(ctx, tree);
        return failed();
    }
    if (JS_IsException(tree)) return failed();
    put(&(uint32_t){0x31545450}, 4);
    put_u32(0);
    walk(tree, 0);
    JS_FreeValue(ctx, tree);
    if (out_full) {
        out_len = 0;
        out_full = 0;
        static const char m[] = "the panel's tree is past panel.tree@1's caps: 1 MiB, 65,535 children or ops a node, 64 deep";
        put(m, sizeof m - 1);
        return -(int32_t)out_len - 1;
    }
    memcpy(out_buf + 4, &out_nodes, 4);
    return (int32_t)out_len;
}

__attribute__((export_name("ask"))) int32_t ask(uint32_t len) {
    if (!ctx || len > IN_CAP) return -1;
    out_len = 0;
    out_full = 0;
    JSValue text = JS_NewStringLen(ctx, (const char *)in_buf, len);
    if (JS_IsException(text)) return failed();
    JSValue r = JS_Call(ctx, ask_fn, JS_UNDEFINED, 1, (JSValueConst *)&text);
    JS_FreeValue(ctx, text);
    if (JS_IsException(r)) return failed();
    if (settle() < 0) {
        JS_FreeValue(ctx, r);
        return failed();
    }
    size_t n;
    const char *s = JS_ToCStringLen(ctx, &n, r);
    JS_FreeValue(ctx, r);
    if (!s) return failed();
    if (n > OUT_CAP) {
        JS_FreeCString(ctx, s);
        return -1;
    }
    put(s, (uint32_t)n);
    JS_FreeCString(ctx, s);
    return (int32_t)out_len;
}
