// SPDX-License-Identifier: AGPL-3.0-only
import { webgl } from './webgl.ts';
import { webgpu } from './webgpu.ts';
import type { Backend, Renderer } from './renderer.ts';
export async function createRenderer(
  doc: Document,
  choice: Backend,
  onLost: () => void,
): Promise<Renderer> {
  if (choice !== 'webgl2') {
    try {
      return await webgpu(doc.createElement('canvas'), onLost, doc.defaultView?.navigator.gpu);
    } catch (error) {
      if (choice === 'webgpu') throw error;
    }
  }
  return webgl(doc.createElement('canvas'), onLost);
}
