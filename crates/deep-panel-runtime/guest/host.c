#include <stdint.h>
#include <stdlib.h>
#include "panel.wasm2c.h"
#include "wasm-rt-impl.h"
#include "wasm-rt-exceptions.h"

typedef struct {
    w2c_panel instance;
} guest;

static int ready;

guest *guest_new(void) {
    if (!ready) {
        wasm_rt_init();
        ready = 1;
    }
    guest *g = calloc(1, sizeof(guest));
    if (!g) return NULL;
    wasm_rt_trap_t trap = wasm_rt_impl_try();
    if (trap) {
        free(g);
        return NULL;
    }
    wasm2c_panel_instantiate(&g->instance);
    w2c_panel_0x5Finitialize(&g->instance);
    return g;
}

void guest_free(guest *g) {
    wasm2c_panel_free(&g->instance);
    free(g);
}

uint8_t *guest_memory(guest *g, uint64_t *size) {
    wasm_rt_memory_t *m = w2c_panel_memory(&g->instance);
    *size = m->size;
    return m->data;
}

uint32_t guest_in_at(guest *g) { return w2c_panel_in_at(&g->instance); }
uint32_t guest_in_cap(guest *g) { return w2c_panel_in_cap(&g->instance); }
uint32_t guest_out_at(guest *g) { return w2c_panel_out_at(&g->instance); }
void guest_set_fuel(guest *g, int64_t ticks) { w2c_panel_set_fuel(&g->instance, (uint64_t)ticks); }
int64_t guest_fuel_left(guest *g) { return (int64_t)w2c_panel_fuel_left(&g->instance); }

int32_t guest_load(guest *g, uint32_t len, uint32_t heap, int32_t *out) {
    wasm_rt_trap_t trap = wasm_rt_impl_try();
    if (trap) return (int32_t)trap;
    *out = (int32_t)w2c_panel_load(&g->instance, len, heap);
    return 0;
}

int32_t guest_render(guest *g, int32_t *out) {
    wasm_rt_trap_t trap = wasm_rt_impl_try();
    if (trap) return (int32_t)trap;
    *out = (int32_t)w2c_panel_render(&g->instance);
    return 0;
}

int32_t guest_press(guest *g, uint32_t handler, int32_t *out) {
    wasm_rt_trap_t trap = wasm_rt_impl_try();
    if (trap) return (int32_t)trap;
    *out = (int32_t)w2c_panel_press(&g->instance, handler);
    return 0;
}

int32_t guest_advance(guest *g, double ms, int32_t *out) {
    wasm_rt_trap_t trap = wasm_rt_impl_try();
    if (trap) return (int32_t)trap;
    *out = (int32_t)w2c_panel_advance(&g->instance, ms);
    return 0;
}

int32_t guest_focuses(guest *g, int32_t *out) {
    wasm_rt_trap_t trap = wasm_rt_impl_try();
    if (trap) return (int32_t)trap;
    *out = (int32_t)w2c_panel_focuses(&g->instance);
    return 0;
}
