// SPDX-License-Identifier: AGPL-3.0-only
import { Pipeline } from './pipeline.mjs';
class LocalProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.done = false;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'attach') {
        this.pipeline = new Pipeline(data.port, (message) => this.port.postMessage(message));
        this.pipeline.clear(data.running);
      } else if (data.type === 'clear') {
        this.pipeline?.clear(data.running);
      } else if (data.type === 'close') {
        this.done = true;
        this.pipeline?.channel.close();
        this.port.close();
      }
    };
  }
  process(inputs, outputs) {
    this.pipeline?.process(inputs[0], outputs[0], sampleRate);
    return !this.done;
  }
}
registerProcessor('aurisail', LocalProcessor);
