const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const text = (bytes) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

class DeepMix extends AudioWorkletProcessor {
  #sound = null;
  #planned = false;
  #playing = false;
  #pos = 0;
  #at = 0;
  #underruns = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      try {
        this.#take(data);
      } catch (e) {
        this.port.postMessage({ planned: String(e?.message ?? e), ask: data.ask });
      }
    };
  }

  #given(bytes) {
    const at = this.#sound.deep_sound_alloc(bytes.length);
    new Uint8Array(this.#sound.memory.buffer, at, bytes.length).set(bytes);
    return [at, bytes.length];
  }

  #taken(packed) {
    const [at, length] = [Number(packed >> 32n), Number(packed & 0x7fffffffn)];
    const bytes = new Uint8Array(this.#sound.memory.buffer, at, length).slice();
    this.#sound.deep_sound_free(at, length);
    return (packed & 0x80000000n) ? { failed: bytes } : { bytes };
  }

  #take(m) {
    const sound = this.#sound;
    if (m.module) this.#sound = new WebAssembly.Instance(new WebAssembly.Module(m.module), {}).exports;
    else if (m.source) sound.deep_sound_source(...this.#given(ascii(m.source)), ...this.#given(new Uint8Array(m.held)));
    else if (m.plan) {
      const { failed } = this.#taken(sound.deep_sound_plan(...this.#given(new Uint8Array(m.plan))));
      this.#planned = !failed;
      this.port.postMessage({ planned: failed ? text(failed) : null });
    } else if (m.play) [this.#playing, this.#pos, this.#at] = [true, m.play.pos, m.play.at];
    else if (m.pause) this.#playing = false;
    else if (m.ask !== undefined) {
      const answer = { ask: m.ask, underruns: this.#underruns, f32le: null, blocks: null };
      if (m.pcm) answer.f32le = this.#taken(sound.deep_sound_samples(...this.#given(ascii(m.pcm.file)), m.pcm.from, m.pcm.frames)).bytes;
      if (m.mix && this.#planned) answer.f32le = this.#taken(sound.deep_sound_kept(m.mix.from, m.mix.frames)).bytes ?? null;
      if (m.blocks && this.#planned) answer.blocks = this.#taken(sound.deep_sound_blocks(m.blocks.from, m.blocks.to)).bytes ?? null;
      this.port.postMessage(answer, answer.f32le ? [answer.f32le.buffer] : []);
    }
  }

  process(inputs, outputs) {
    const [left, right] = outputs[0];
    const skip = Math.max(0, this.#at - currentFrame);
    if (!this.#playing || skip >= left.length) return true;
    const frames = left.length - skip;
    if (!this.#planned) {
      this.#underruns += 1;
      return true;
    }
    const sound = this.#sound;
    sound.deep_sound_seek(this.#pos + currentFrame + skip - this.#at);
    const rendered = sound.deep_sound_render(frames);
    const mixed = new Float32Array(sound.memory.buffer, rendered, 2 * frames);
    for (let i = 0; i < frames; i++) {
      left[skip + i] = mixed[2 * i];
      right[skip + i] = mixed[2 * i + 1];
    }
    return true;
  }
}

registerProcessor('deep-mix', DeepMix);
