// SPDX-License-Identifier: AGPL-3.0-only
import { vi, test, expect } from 'vitest';
import { OutputBus } from '../packages/player-core/graph.ts';
import { readManifest } from '../packages/shader-engine/manifest.ts';
import { library } from '../packages/shader-engine/library.ts';
import {
  addProgram,
  removeProgram,
  visualDefaults,
  visualSchema,
  readings,
  selected,
} from '../packages/shader-editor/settings.ts';

function mock() {
  const input = { connect: vi.fn(), disconnect: vi.fn() };
  const output = { connect: vi.fn(), disconnect: vi.fn() };
  const meter = { getFloatFrequencyData: vi.fn((arr: Float32Array) => arr.fill(-10)) };
  const element = Object.assign(new EventTarget(), {
    paused: false,
    sinkId: '',
    setSinkId: vi.fn(async (id: string) => {
      element.sinkId = id;
    }),
  });
  const context = {
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    state: 'running',
    sampleRate: 48000,
    createGain: () => output,
    createAnalyser: () => meter,
    createMediaElementSource: vi.fn(() => input),
    setSinkId: vi.fn(async (_x: string) => {}),
  };
  const bus = new OutputBus(
    element as unknown as HTMLAudioElement,
    () => context as unknown as AudioContext,
  );
  return { bus, element, context, meter, output, input };
}
test('permission-bound analysis never duplicates output or persists samples', async () => {
  const { element, bus, context, output, meter } = mock();
  expect(bus.sink).toEqual('');
  expect(bus.enabled).toBe(false);
  expect(bus.spectrum(0).source).toBe('none');
  await bus.output('chosen');
  expect(bus.sink).toBe('chosen');
  await Promise.all([bus.analyse(true), bus.analyse(true)]);
  expect(bus.enabled).toBe(true);
  expect(context.setSinkId).toHaveBeenLastCalledWith('chosen');
  expect(context.createMediaElementSource).toHaveBeenCalledOnce();
  expect(output.connect).toHaveBeenCalledTimes(2);
  expect(bus.spectrum(0).source).toBe('local');
  expect(bus.spectrum(10).bass).toBeGreaterThan(0.1);
  expect(meter.getFloatFrequencyData).toHaveBeenCalledOnce();
  element.paused = true;
  expect(bus.spectrum(55).level).toBe(0);
  await bus.output('');
  expect(bus.sink).toBe('');
  await bus.analyse(false);
  expect(output.disconnect).toHaveBeenCalledWith(meter);
  expect(bus.spectrum(65).source).toBe('none');
  await bus.analyse(true);
  await bus.analyse(true);
  expect(context.createMediaElementSource).toHaveBeenCalledOnce();
  context.state = 'suspended';
  element.dispatchEvent(new Event('play'));
  expect(context.resume).toHaveBeenCalledTimes(3);
  bus.dispose();
  bus.dispose();
  expect(context.close).toHaveBeenCalledOnce();
  await expect(bus.connect()).rejects.toThrow('closed');
  await expect(bus.output('')).rejects.toThrow('busy');
});
test('refuses to reroute unsupported outputs or keep a meter after consent is withdrawn', async () => {
  const a = mock();
  a.element.sinkId = 'device';
  Reflect.deleteProperty(a.context, 'setSinkId');
  await expect(a.bus.analyse(true)).rejects.toThrow('default');
  expect(a.context.close).toHaveBeenCalledOnce();
  expect(a.context.createMediaElementSource).not.toHaveBeenCalled();
  const b = mock();
  const opening = b.bus.analyse(true);
  await b.bus.analyse(false);
  await opening;
  expect(b.bus.enabled).toBe(false);
  expect(b.output.connect).toHaveBeenCalledOnce();
  const c = mock();
  const waiting = c.bus.analyse(true);
  c.bus.dispose();
  await expect(waiting).rejects.toThrow('closed');
});
test('versioned visual state protects built-ins, detaches deleted effects and preserves attribution', () => {
  const first = visualDefaults();
  expect(selected(first, 'player')).toBeUndefined();
  expect(visualSchema.safeParse({ ...first, custom: [{}] }).success).toBe(false);
  const item = readManifest({ ...library[0], id: 'test' });
  expect(() => addProgram(first, readManifest(library[0]))).toThrow('in use');
  const installed = addProgram(first, item);
  installed.controls.test = [0.5];
  installed.player = { id: item.id, mode: 'fixed' };
  expect(selected(installed, 'player')).toEqual(item);
  const copy = visualSchema.parse({ ...installed, navigation: { mode: 'shuffle', id: 'dawn' } });
  expect(selected(copy, 'navigation', 'song')).toEqual(selected(copy, 'navigation', 'song'));
  expect(removeProgram(installed, 'estuary')).toBe(installed);
  expect(removeProgram(installed, item.id)).toEqual(first);
  expect(readings(new Float32Array(68))).toContainEqual(['Playing', 'No']);
  expect(readings(new Float32Array(68).fill(1))).toContainEqual(['Playing', 'Yes']);
});
