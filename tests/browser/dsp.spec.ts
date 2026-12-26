// SPDX-License-Identifier: AGPL-3.0-only
import { test, expect } from '@playwright/test';
test('a generated constant reaches the shared engine and worklet with a silent destination', async ({
  page,
}) => {
  await page.goto('/#preview');
  const results = await page.evaluate(async () => {
    const worker = new Worker('/audio/processor.mjs', { type: 'module' });
    const ctx = new AudioContext({ sampleRate: 48000 });
    const control = new MessageChannel();
    const seen: string[] = [];
    const stats = { input: 0, output: 0, delay: 0, peak: 0, reset: 1, unexpected: false, fault: false };
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error('Processor startup failed')), 5000);
        worker.onerror = () => reject(Error('worker failed'));
        worker.onmessage = ({ data }) => {
          seen.push(data.type);
          if (data.block || data.audio) stats.unexpected = true;
          if (data.type === 'loaded')
            worker.postMessage({
              type: 'set',
              live: true,
              id: 1,
              rate: 48000,
              preset: { schema: 1, name: 'Pulse', settings: { enabled: true, gain: -6 } },
            });
          if (data.type === 'meter') {
            stats.input = Math.max(stats.input, data.input);
            stats.output = Math.max(stats.output, data.output);
          }
          if (data.type === 'ready') {
            clearTimeout(timeout);
            resolve();
          }
          if (data.type === 'fault' || data.type === 'invalid') {
            stats.fault = true;
            reject(Error(data.message ?? 'unavailable'));
          }
        };
      });
      await ctx.audioWorklet.addModule('/audio/worklet.mjs');
      const node = new AudioWorkletNode(ctx, 'aurisail', {
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit',
      });
      node.port.onmessage = ({ data }) => {
        if (data.type === 'timing') stats.delay = data.delay;
        if (data.type === 'fault') stats.fault = true;
        if (data.block || data.audio) stats.unexpected = true;
      };
      worker.postMessage({ type: 'attach', port: control.port1 }, [control.port1]);
      node.port.postMessage({ type: 'attach', port: control.port2, running: true }, [control.port2]);
      const silence = ctx.createGain();
      silence.gain.value = 0;
      const src = ctx.createConstantSource();
      src.offset.value = 0.125;
      const analyser = ctx.createAnalyser();
      src.connect(node).connect(analyser).connect(silence).connect(ctx.destination);
      await ctx.resume();
      src.start();
      const f = new Float32Array(analyser.fftSize);
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 40));
        analyser.getFloatTimeDomainData(f);
        stats.peak = Math.max(stats.peak, ...f);
        if (stats.peak > 0 && stats.output > 0) break;
      }
      node.port.postMessage({ type: 'clear', running: false });
      await new Promise((r) => setTimeout(r, 180));
      analyser.getFloatTimeDomainData(f);
      stats.reset = Math.max(...f);
      src.stop();
      node.port.postMessage({ type: 'close' });
      return { ...stats, seen };
    } finally {
      worker.terminate();
      await ctx.close();
    }
  });
  expect(results.fault).toBeFalsy();
  expect(results.input).toBeCloseTo(0.125, 4);
  expect(results.output).toBeCloseTo(0.062648, 4);
  expect(results.peak).toBeCloseTo(results.output, 4);
  expect(results.reset).toBe(0);
  expect(results.delay).toBe(1024);
  expect(results.unexpected).toBe(false);
  expect(results.seen).toContain('meter');
});
