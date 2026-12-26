// SPDX-License-Identifier: AGPL-3.0-only
import { program, floatCount } from './program.ts';
import { edge, lineError, textureBytes, type Renderer } from './renderer.ts';

function timers(device: GPUDevice) {
  const queries = device.createQuerySet({ type: 'timestamp', count: 2 });
  const result = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  });
  const mapped = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  let busy = false,
    last: number | undefined;
  const writes = { querySet: queries, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  return {
    get value() {
      return last;
    },
    sample() {
      return busy ? undefined : writes;
    },
    encode(encoder: GPUCommandEncoder) {
      encoder.resolveQuerySet(queries, 0, 2, result, 0);
      encoder.copyBufferToBuffer(result, 0, mapped, 0, 16);
    },
    read() {
      busy = true;
      void mapped
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const pair = new BigUint64Array(mapped.getMappedRange());
          const elapsed = Number((pair[1] ?? 0n) - (pair[0] ?? 0n)) / 1e6;
          // Quantization may produce a zero interval for a very short render.
          last = elapsed > 0 && elapsed < 2000 ? elapsed : undefined;
          mapped.unmap();
        })
        .catch(() => {
          last = undefined;
        })
        .finally(() => {
          busy = false;
        });
    },
    destroy() {
      queries.destroy();
      result.destroy();
      mapped.destroy();
    },
  };
}
export async function webgpu(
  canvas: HTMLCanvasElement,
  onLost: () => void,
  gpu: GPU | undefined = navigator.gpu,
): Promise<Renderer> {
  const adapter = await gpu?.requestAdapter({ powerPreference: 'low-power' });
  if (!gpu || !adapter) throw Error('WebGPU is unavailable.');
  const timestamp = adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: timestamp ? ['timestamp-query'] : [] });
  let disposed = false;
  const lost = () => {
    if (!disposed) onLost();
  };
  void device.lost.then(lost);
  device.addEventListener('uncapturederror', lost);
  try {
    const context = canvas.getContext('webgpu');
    if (!context) throw Error('WebGPU canvas is unavailable.');
    const format = gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    const data = device.createBuffer({
      size: floatCount * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const texture = device.createTexture({
      size: [edge, edge],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
    });
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const visibility = GPUShaderStage.FRAGMENT;
    const layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility, buffer: { type: 'uniform' } },
        { binding: 1, visibility, texture: { sampleType: 'float' } },
        { binding: 2, visibility, sampler: { type: 'filtering' } },
      ],
    });
    const binding = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: data } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: sampler },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const timing = timestamp ? timers(device) : undefined;
    let active: GPURenderPipeline | undefined,
      frame = 0;
    return {
      canvas,
      name: 'webgpu',
      gpuTime: () => timing?.value,
      texture(pixels) {
        if (pixels.byteLength !== textureBytes) throw Error('Invalid poster size.');
        if (!disposed)
          device.queue.writeTexture({ texture }, pixels, { bytesPerRow: edge * 4 }, [edge, edge]);
      },
      async compile(source) {
        const { code, offset } = program(source, 'wgsl');
        if (disposed) throw Error('Surface closed.');
        device.pushErrorScope('validation');
        const module = device.createShaderModule({ code });
        const scope = device.popErrorScope();
        const [diagnostics, invalid] = await Promise.all([module.getCompilationInfo(), scope]);
        const problem = diagnostics.messages.find((msg) => msg.type === 'error');
        if (problem) throw lineError(problem.lineNum, offset, problem.message);
        if (invalid) throw Error('WebGPU rejected this program.');
        const pipeline = await device.createRenderPipelineAsync({
          layout: pipelineLayout,
          vertex: { module, entryPoint: 'vertex' },
          fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
          primitive: { topology: 'triangle-list' },
        });
        let staged = true;
        return {
          activate() {
            if (staged && !disposed) active = pipeline;
            staged = false;
          },
          discard() {
            staged = false;
          },
        };
      },
      draw(uniforms) {
        if (disposed || !active || uniforms.length !== floatCount) return;
        const timestampWrites = frame++ % 15 === 0 ? timing?.sample() : undefined;
        device.queue.writeBuffer(data, 0, uniforms);
        const encoder = device.createCommandEncoder();
        const view = context.getCurrentTexture().createView();
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
          timestampWrites,
        });
        pass.setPipeline(active);
        pass.setBindGroup(0, binding);
        pass.draw(3);
        pass.end();
        if (timestampWrites) timing?.encode(encoder);
        device.queue.submit([encoder.finish()]);
        if (timestampWrites) timing?.read();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        device.removeEventListener('uncapturederror', lost);
        context.unconfigure();
        timing?.destroy();
        texture.destroy();
        data.destroy();
        device.destroy();
      },
    };
  } catch (e) {
    disposed = true;
    device.destroy();
    throw e;
  }
}
