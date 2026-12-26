// SPDX-License-Identifier: AGPL-3.0-only
// Only the dedicated local processor may send blocks to this module.
export class Engine {
  static async load() {
    const response = await fetch(new URL('./aurisail.wasm', import.meta.url), {
      credentials: 'omit',
      mode: 'same-origin',
      redirect: 'error',
    });
    if (!response.ok) throw Error('DSP library unavailable.');
    return new Engine(await WebAssembly.compile(await response.arrayBuffer()));
  }
  constructor(module) {
    if (WebAssembly.Module.imports(module).length) throw Error('Unexpected DSP library.');
    this.api = new WebAssembly.Instance(module).exports;
    // Initialize thread-local scratch before the first view of growing memory.
    this.config = this.api.settings_ptr();
    this.filter = this.api.wav_ptr();
    this.audio = this.api.frames_ptr();
    this.meter = this.api.meter_ptr();
    this.curve = this.api.response_ptr();
    this.refresh();
  }
  refresh() {
    const buffer = this.api.memory.buffer;
    this.block = new Float32Array(buffer, this.audio, 4096);
    this.readings = new Float32Array(buffer, this.meter, 8);
  }
  check(len) {
    if (len)
      throw Error(
        new TextDecoder().decode(new Uint8Array(this.api.memory.buffer, this.api.message_ptr(), len)),
      );
  }
  update(rate, preset, apply, wav) {
    if (!Number.isInteger(rate) || rate < 8000 || rate > 192000) throw Error('Unsupported output rate.');
    const data = new TextEncoder().encode(JSON.stringify(preset));
    if (data.length > 131072) throw Error('Preset too large.');
    new Uint8Array(this.api.memory.buffer, this.config, data.length).set(data);
    let len = wav === null ? -1 : 0;
    if (wav != null) {
      if (!(wav instanceof ArrayBuffer) || wav.byteLength < 44 || wav.byteLength > 2097152)
        throw Error('Choose a WAV impulse up to 2 MiB.');
      len = wav.byteLength;
      new Uint8Array(this.api.memory.buffer, this.filter, len).set(new Uint8Array(wav));
    }
    try {
      this.check(
        apply || len > 0
          ? this.api.configure(rate, data.length, len)
          : this.api.design(rate, data.length),
      );
      return new Float32Array(this.api.memory.buffer, this.curve, 257).slice();
    } finally {
      if (len > 0) new Uint8Array(this.api.memory.buffer, this.filter, len).fill(0);
      this.refresh();
    }
  }
  process(frame) {
    if (!frame.length || frame.length > 4096 || frame.length % 2) throw Error('Invalid stereo block.');
    this.block.set(frame);
    this.check(this.api.process(frame.length / 2));
    frame.set(this.block.subarray(0, frame.length));
    return this.readings;
  }
  reset() {
    this.api.reset();
  }
}
