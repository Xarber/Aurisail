// SPDX-License-Identifier: AGPL-3.0-only
import { expect, vi, test, afterEach } from 'vitest';
import { webgpu } from '../packages/shader-engine/webgpu.ts';
import { webgl } from '../packages/shader-engine/webgl.ts';
import { createRenderer } from '../packages/shader-engine/engine.ts';
import { flatTexture, makeTexture } from '../packages/shader-engine/renderer.ts';

const body = 'return accent;';
afterEach(() => vi.unstubAllGlobals());
test('WebGPU staging, async timestamp readback and device loss', async () => {
  for (const key of ['GPUShaderStage', 'GPUTextureUsage', 'GPUBufferUsage', 'GPUMapMode'])
    vi.stubGlobal(key, {});
  const finish = vi.fn(),
    destroy = vi.fn(),
    submit = vi.fn(),
    setPipeline = vi.fn(),
    onLost = vi.fn();
  const span = new BigUint64Array([2n, 1282002n]);
  const frame = { setPipeline, setBindGroup: vi.fn(), draw: vi.fn(), end: vi.fn() };
  const texture = { createView: vi.fn(), destroy };
  let resolveLoss: () => void = () => {};
  const loss = new Promise<void>((resolve) => {
    resolveLoss = resolve;
  });
  const pipeline = {};
  const device = {
    lost: loss,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    destroy,
    queue: { writeBuffer: vi.fn(), writeTexture: vi.fn(), submit },
    createBuffer: () => ({
      destroy,
      mapAsync: async () => {},
      getMappedRange: () => span.buffer,
      unmap: vi.fn(),
    }),
    createTexture: () => texture,
    createSampler: vi.fn(),
    createBindGroupLayout: vi.fn(),
    createBindGroup: vi.fn(),
    createPipelineLayout: vi.fn(),
    createQuerySet: () => ({ destroy }),
    pushErrorScope: vi.fn(),
    popErrorScope: async () => null,
    createShaderModule: vi.fn().mockReturnValue({ getCompilationInfo: async () => ({ messages: [] }) }),
    createRenderPipelineAsync: async () => pipeline,
    createCommandEncoder: () => ({
      beginRenderPass: () => frame,
      finish,
      resolveQuerySet: vi.fn(),
      copyBufferToBuffer: vi.fn(),
    }),
  };
  const ctx = { configure: vi.fn(), getCurrentTexture: () => texture, unconfigure: vi.fn() };
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  const gpu = {
    requestAdapter: async () => ({
      features: new Set(['timestamp-query']),
      requestDevice: async () => device,
    }),
    getPreferredCanvasFormat: () => '',
  } as unknown as GPU;
  const r = await webgpu(canvas, onLost, gpu);
  const data = new Float32Array(68);
  r.texture(flatTexture([]));
  expect(device.queue.writeTexture).toHaveBeenCalledOnce();
  expect(() => r.texture(new Uint8Array(0))).toThrow();
  const draft = await r.compile(body);
  draft.discard();
  draft.activate();
  r.draw(data);
  expect(submit).not.toHaveBeenCalled();
  (await r.compile(body)).activate();
  r.draw(data);
  r.draw(data);
  expect(setPipeline).toHaveBeenLastCalledWith(pipeline);
  await vi.waitFor(() => expect(r.gpuTime()).toBeCloseTo(1.282));
  device.createShaderModule.mockReturnValueOnce({
    getCompilationInfo: async () => ({
      messages: [{ type: 'error', lineNum: 100, message: 'diagnostic' }],
    }),
  });
  await expect(r.compile(body)).rejects.toThrow('diagnostic');
  resolveLoss();
  await loss;
  expect(onLost).toHaveBeenCalledOnce();
  r.dispose();
  r.dispose();
  r.draw(data);
  expect(ctx.unconfigure).toHaveBeenCalledOnce();
  expect(submit).toHaveBeenCalledTimes(2);
  await expect(r.compile(body)).rejects.toThrow('closed');
  await expect(
    webgpu({ getContext: () => null } as unknown as HTMLCanvasElement, onLost, gpu),
  ).rejects.toThrow('canvas');
});
test('auto fallback, compilation cleanup and local poster extraction', async () => {
  const gl = {
    createTexture: vi.fn(() => ({})),
    bindTexture: vi.fn(),
    useProgram: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    deleteShader: vi.fn(),
    getShaderInfoLog: () => 'ERROR: 0:80: diagnostic',
    createProgram: vi.fn(() => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    deleteProgram: vi.fn(),
    getUniformLocation: () => ({}),
    uniform1i: vi.fn(),
    viewport: vi.fn(),
    uniform4fv: vi.fn(),
    drawArrays: vi.fn(),
    deleteTexture: vi.fn(),
    getExtension: () => null,
  };
  const canvas = {
    getContext: (kind: string) => (kind === 'webgl2' ? gl : null),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as HTMLCanvasElement;
  const doc = {
    createElement: () => canvas,
    defaultView: { navigator: { gpu: { requestAdapter: async () => null } } },
  } as unknown as Document;
  await expect(createRenderer(doc, 'webgpu', vi.fn())).rejects.toThrow('unavailable');
  const renderer = await createRenderer(doc, 'auto', vi.fn());
  expect(renderer.name).toBe('webgl2');
  expect(renderer.gpuTime()).toBeUndefined();
  expect(() => renderer.texture(new Uint8Array(0))).toThrow();
  const data = new Float32Array(68);
  const stale = await renderer.compile(body);
  stale.discard();
  stale.activate();
  renderer.draw(data);
  expect(gl.drawArrays).not.toHaveBeenCalled();
  (await renderer.compile(body)).activate();
  (await renderer.compile(body)).activate();
  gl.getShaderParameter.mockReturnValueOnce(false);
  await expect(renderer.compile(body)).rejects.toThrow('diagnostic');
  gl.getProgramParameter.mockReturnValueOnce(false);
  await expect(renderer.compile(body)).rejects.toThrow('link');
  renderer.draw(data);
  expect(gl.drawArrays).toHaveBeenCalledOnce();
  renderer.dispose();
  renderer.dispose();
  expect(gl.deleteTexture).toHaveBeenCalledOnce();
  await expect(renderer.compile(body)).rejects.toThrow('closed');
  expect(() => webgl({ getContext: () => null } as unknown as HTMLCanvasElement, vi.fn())).toThrow(
    'unavailable',
  );
  const drawImage = vi.fn();
  const img = { decode: async () => {}, naturalHeight: 200, naturalWidth: 400 };
  const offscreen = {
    getContext: () => ({ drawImage, getImageData: () => ({ data: flatTexture([21, 12, 34]) }) }),
  };
  const pixels = await makeTexture('blob:mock', {
    createElement: (s: string) => (s === 'canvas' ? offscreen : img),
  } as unknown as Document);
  expect(pixels[0]).toBe(21);
  expect(drawImage).toHaveBeenCalledWith(img, 100, 0, 200, 200, 0, 0, 128, 128);
});
