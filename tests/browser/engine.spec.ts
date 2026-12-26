// SPDX-License-Identifier: AGPL-3.0-only
import { test, expect } from '@playwright/test';
import type { Renderer } from '../../packages/shader-engine/renderer.ts';
import type { Manifest } from '../../packages/shader-engine/manifest.ts';

for (const backend of ['webgpu', 'webgl2'] as const)
  test(`${backend} renders every original recipe and keeps working after a type error`, async ({
    page,
  }) => {
    await page.goto('/#preview');
    const result = await page.evaluate(async (backend) => {
      if (backend === 'webgpu' && !(await navigator.gpu?.requestAdapter())) return null;
      const files = (name: string) => import(`/packages/shader-engine/${name}.ts`);
      const { library } = (await files('library')) as { library: Manifest[] };
      const { createRenderer } = await files('engine');
      const { flatTexture } = await files('renderer');
      let lost = false;
      const engine: Renderer = await createRenderer(document, backend, () => {
        lost = true;
      });
      const data = new Float32Array(68).fill(0.35);
      data[64] = 300;
      data[65] = 150;
      data[6] = 2;
      data[8] = 0.95;
      data[9] = 0.5;
      engine.texture(flatTexture([120, 50, 45]));
      const sink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!sink) throw Error('Missing canvas.');
      const sample = () => {
        engine.draw(data);
        sink.drawImage(engine.canvas, 0, 0);
        const pixels = sink.getImageData(0, 0, 300, 150).data;
        return pixels.filter((_, i) => i % 4 === 0);
      };
      const variations = [];
      for (const m of library) {
        const item = await engine.compile(m.source);
        item.activate();
        variations.push(new Set(sample()).size);
      }
      const old = sample();
      const abandoned = await engine.compile('return vec3f(0.0);');
      abandoned.discard();
      let diagnostic = '';
      try {
        await engine.compile('let peak: f32 = 0.1;\nreturn peak;');
      } catch (e) {
        if (e instanceof Error) diagnostic = e.message;
      }
      const unaltered = sample().every((n, i) => n === old[i]);
      (await engine.compile('return sampleArt(uv);')).activate();
      const pixel = sample()[0];
      engine.dispose();
      return { backend: engine.name, variations, lost, diagnostic, unaltered, pixel };
    }, backend);
    test.skip(!result, 'WebGPU adapter unavailable in this browser.');
    expect(result?.backend).toBe(backend);
    expect(result?.variations.length).toBeGreaterThanOrEqual(6);
    expect(result?.variations.every((n) => n > 3)).toBe(true);
    expect(result?.lost).toBe(false);
    expect(result?.diagnostic).toMatch(/^Line 2/);
    expect(result?.unaltered).toBe(true);
    expect(result?.pixel).toBe(120);
  });
