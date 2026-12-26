// SPDX-License-Identifier: AGPL-3.0-only
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
const server = createServer((_, res) => {
  res.setHeader('Content-type', 'text/html');
  res.end('<!doctype html><title>Capability test</title>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const capabilities = await page.evaluate(async () => {
    const canvas = () => document.createElement('canvas');
    const gl = canvas().getContext('webgl2');
    const report = {
      secure: isSecureContext,
      webgl2: !!gl,
      webgpu: false,
      timestamp: false,
      xml: typeof DOMParser === 'function',
      storage: !!indexedDB,
      sw: 'serviceWorker' in navigator,
      webauthn: typeof PublicKeyCredential === 'function',
      syntaxError: false,
    };
    if (gl) {
      const shader = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(
        shader,
        '#version 300 es\nprecision highp float;out vec4 c;void main(){c=vec4(0.0,0.5,0.4,1.0);}',
      );
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
    }
    const adapter = await navigator.gpu?.requestAdapter();
    if (adapter) {
      const device = await adapter.requestDevice();
      report.timestamp = adapter.features.has('timestamp-query');
      const code = '@fragment fn paint() -> @location(0) vec4f { return vec4f(0.2,0.4,0.8,1.0); }';
      const valid = await device.createShaderModule({ code }).getCompilationInfo();
      report.webgpu = !valid.messages.some((m) => m.type === 'error');
      device.pushErrorScope('validation');
      const invalid = await device
        .createShaderModule({ code: '@fragment fn paint(' })
        .getCompilationInfo();
      report.syntaxError = invalid.messages.some((m) => m.type === 'error');
      await device.popErrorScope();
      device.destroy();
    }
    return report;
  });
  assert(capabilities.secure && capabilities.xml && capabilities.storage);
  if (capabilities.webgpu) assert(capabilities.syntaxError);
  console.log(browser.version(), capabilities);
} finally {
  await browser?.close();
  server.close();
}
