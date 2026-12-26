// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useRef, useState } from 'react';
import type { ZodType } from 'zod';
import { browserStorage, initial, save, settingsSchema, type Preferences } from '../settings/index.ts';
export function read(key: string) {
  try {
    return browserStorage()?.getItem(`aurisail.${key}`) ?? null;
  } catch {
    return null;
  }
}
export function write(key: string, data: string) {
  try {
    const s = browserStorage();
    if (!s) return false;
    s.setItem(`aurisail.${key}`, data);
    return true;
  } catch {
    return false;
  }
}
export type Edit<T> = (change: Partial<T> | ((previous: T) => T)) => boolean;
function useRecord<T extends object>(
  first: () => { data: T; damaged: boolean },
  schema: ZodType<T>,
  save: (data: T) => boolean,
  note: (msg: string) => void,
): [T, Edit<T>, boolean] {
  const [base] = useState(first);
  const [value, setValue] = useState(base.data);
  const [volatile, warn] = useState(base.damaged);
  const now = useRef(value);
  const edit = useCallback<Edit<T>>(
    (change) => {
      const checked = schema.safeParse(
        typeof change === 'function' ? change(now.current) : { ...now.current, ...change },
      );
      if (!checked.success) {
        note('Change rejected. Check field values and list limits.');
        return false;
      }
      const next = checked.data;
      const kept = !base.damaged && save(next);
      if (!kept && !volatile) note('Storage unavailable. Changes last for this session.');
      warn(!kept);
      setValue(next);
      now.current = next;
      return true;
    },
    [base, schema, save, note, volatile],
  );
  return [value, edit, volatile];
}
export function usePreferences(note: (msg: string) => void) {
  return useRecord<Preferences>(
    () => {
      const state = initial(browserStorage());
      return { data: state.preferences, damaged: state.damaged };
    },
    settingsSchema,
    (v) => save(browserStorage(), v),
    note,
  );
}
export function useStored<T extends object>(
  key: string,
  schema: ZodType<T>,
  initial: () => T,
  note: (msg: string) => void,
) {
  return useRecord<T>(
    () => {
      try {
        const data = browserStorage()?.getItem(`aurisail.${key}`);
        return { data: data ? schema.parse(JSON.parse(data)) : initial(), damaged: false };
      } catch {
        return { data: initial(), damaged: true };
      }
    },
    schema,
    (v) => write(key, JSON.stringify(v)),
    note,
  );
}
