// SPDX-License-Identifier: AGPL-3.0-only
// Port and render callbacks share one AudioWorklet thread. Keep at most POOL
// transferable blocks in flight, including old epochs. Never replay a late block.
const POOL = 24;
export class Pipeline {
  constructor(channel, notify) {
    this.channel = channel;
    this.notify = notify;
    this.free = [];
    this.ready = Array(POOL).fill(null);
    this.epoch = 0;
    this.missed = 0;
    this.streak = 0;
    this.frames = 0;
    this.running = false;
    this.failed = false;
    this.serial = 0;
    this.lag = 8;
    this.revision = 0;
    this.channel.onmessage = ({ data }) => this.accept(data);
    this.channel.onmessageerror = () => this.fault();
  }
  fault() {
    if (!this.failed) this.notify({ type: 'fault' });
    this.failed = true;
  }
  clear(running) {
    this.running = running;
    this.epoch++;
    this.serial = 0;
    this.streak = 0;
    for (let i = 0; i < POOL; i++) {
      const saved = this.ready[i];
      if (saved) this.free.push(saved.block);
      this.ready[i] = null;
    }
    this.channel.postMessage({ type: 'clear', epoch: this.epoch });
  }
  accept(result) {
    if (result.revision !== this.revision) return;
    const index = result.serial % POOL;
    if (
      result.epoch !== this.epoch ||
      result.serial < this.serial - this.lag ||
      this.ready[index] !== null
    ) {
      this.free.push(result.block);
      return;
    }
    this.ready[index] = result;
  }
  process(input, output, rate) {
    if (!this.running || this.failed) return;
    const frames = output[0].length;
    if (frames === 0 || frames > 2048 || output.length !== 2) {
      this.fault();
      return;
    }
    if (frames !== this.frames) {
      this.clear(true);
      this.revision++;
      this.frames = frames;
      this.lag = Math.min(14, Math.max(3, Math.round((rate * 0.022) / frames)));
      this.free = Array.from({ length: POOL }, () => new Float32Array(frames * 2));
      this.report();
    }
    const serial = this.serial++;
    const due = serial - this.lag;
    if (due >= 0) {
      const index = due % POOL;
      const result = this.ready[index];
      if (result?.serial === due) {
        this.streak = 0;
        this.ready[index] = null;
        const b = result.block;
        for (let i = 0; i < frames; i++) {
          output[0][i] = b[2 * i];
          output[1][i] = b[2 * i + 1];
        }
        this.free.push(b);
      } else {
        // AudioWorklet output buffers are zeroed by the browser.
        this.streak++;
        this.missed++;
        if (this.streak >= Math.max(8, Math.ceil((rate * 0.25) / frames))) this.fault();
        if (this.missed === 1 || this.missed % 10 === 0) this.report();
      }
    }
    const block = this.free.pop();
    if (block) {
      const l = input[0],
        r = input[1] ?? l;
      if (!l) block.fill(0);
      else
        for (let i = 0; i < frames; i++) {
          block[i * 2] = l[i];
          block[i * 2 + 1] = r[i];
        }
      this.channel.postMessage({ serial, revision: this.revision, epoch: this.epoch, block }, [
        block.buffer,
      ]);
    }
    if (serial % 128 === 0) this.report();
  }
  report() {
    this.notify({
      type: 'timing',
      frames: this.frames,
      delay: this.lag * this.frames,
      missed: this.missed,
    });
  }
}
