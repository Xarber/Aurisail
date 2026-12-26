// SPDX-License-Identifier: AGPL-3.0-only
import { glVertex, program, floatCount } from './program.ts';
import { edge, lineError, textureBytes, type Renderer } from './renderer.ts';

export function webgl(canvas: HTMLCanvasElement, onLost: () => void): Renderer {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
    preserveDrawingBuffer: true,
  });
  if (!gl) throw Error('WebGL 2 is unavailable.');
  const bindProgram = gl.useProgram.bind(gl);
  const texture = gl.createTexture();
  if (!texture) throw Error('Could not allocate an artwork texture.');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  for (const key of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
  const upload: Renderer['texture'] = (pixels) => {
    if (pixels.byteLength !== textureBytes) throw Error('Invalid poster size.');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, edge, edge, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  };
  upload(new Uint8Array(textureBytes));
  let current: WebGLProgram | undefined,
    location: WebGLUniformLocation | null = null,
    disposed = false;
  canvas.addEventListener('webglcontextlost', onLost);
  const compile = (code: string, offset: number, type: number) => {
    const shader = gl.createShader(type);
    if (!shader) throw Error('Could not allocate a shader.');
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(shader) ?? '';
      gl.deleteShader(shader);
      const parsed = /ERROR:\s*\d+:(\d+):\s*(.+)/.exec(msg);
      throw lineError(Number(parsed?.[1]), offset, parsed?.[2] ?? msg);
    }
    return shader;
  };
  return {
    canvas,
    name: 'webgl2',
    texture: upload,
    gpuTime: () => undefined,
    async compile(source) {
      const { code, offset } = program(source, 'glsl');
      if (disposed) throw Error('Surface closed.');
      const next = gl.createProgram();
      if (!next) throw Error('Could not allocate a program.');
      let vertex: WebGLShader | undefined, fragment: WebGLShader | undefined;
      try {
        vertex = compile(glVertex, 0, gl.VERTEX_SHADER);
        fragment = compile(code, offset, gl.FRAGMENT_SHADER);
        gl.attachShader(next, vertex);
        gl.attachShader(next, fragment);
        gl.linkProgram(next);
        if (!gl.getProgramParameter(next, gl.LINK_STATUS)) throw Error('Could not link the effect.');
      } catch (e) {
        gl.deleteProgram(next);
        throw e;
      } finally {
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
      }
      let staged = true;
      const discard = () => {
        if (staged) gl.deleteProgram(next);
        staged = false;
      };
      return {
        discard,
        activate() {
          if (!staged || disposed) return discard();
          staged = false;
          bindProgram(next);
          if (current) gl.deleteProgram(current);
          current = next;
          location = gl.getUniformLocation(next, 'u[0]');
          gl.uniform1i(gl.getUniformLocation(next, 'art'), 0);
        },
      };
    },
    draw(data) {
      if (data.length !== floatCount || !current || disposed) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4fv(location, data);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.deleteTexture(texture);
      if (current) gl.deleteProgram(current);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
