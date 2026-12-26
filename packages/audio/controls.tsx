// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type ReactNode } from 'react';
import { Activity, ChevronDown, Volume2, type LucideIcon } from 'lucide-react';
import { Slider, Toggle } from '../ui/primitives.tsx';
export const db = (v: number) => `${(v > 0 ? '+' : '') + String(Math.round(v * 100) / 100)} dB`;
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const hz = (v: number) =>
  v >= 1000 ? `${Number((v / 1000).toFixed(2))}k` : String(Math.round(v));
export function Dial({
  label,
  name = label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  change,
  unit,
  format,
  disabled = false,
}: {
  label: string;
  name?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  change: (v: number) => void;
  unit?: string;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  const valueText = format
    ? format(value)
    : unit === undefined
      ? pct(value)
      : unit === 'dB'
        ? db(value)
        : String(Number(value.toFixed(2))) + unit;
  const [editing, edit] = useState(false);
  const percent = !format && unit === undefined;
  return (
    <div className="rack-dial">
      <div className="spread">
        <span>{label}</span>
        {editing ? (
          <input
            type="number"
            step={percent ? step * 100 : step}
            aria-label={`Exact ${name}`}
            min={percent ? min * 100 : min}
            max={percent ? max * 100 : max}
            defaultValue={percent ? Math.round(value * 100) : value}
            ref={(input) => {
              if (input && document.activeElement !== input && !input.matches(':focus')) {
                input.focus();
                input.select();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.currentTarget.value = '';
                e.currentTarget.blur();
              }
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const n = e.currentTarget.valueAsNumber;
              if (Number.isFinite(n)) change(Math.min(max, Math.max(min, percent ? n / 100 : n)));
              edit(false);
            }}
          />
        ) : (
          <button
            className="dial-value"
            type="button"
            disabled={disabled}
            aria-label={`Set exact ${name} · ${valueText}`}
            title="Enter a value"
            onClick={() => edit(true)}
          >
            {valueText}
          </button>
        )}
      </div>
      <Slider
        label={name}
        min={min}
        max={max}
        value={value}
        step={step}
        display={valueText}
        disabled={disabled}
        change={change}
      />
    </div>
  );
}
export function Bank({
  title,
  icon: Icon = Activity,
  checked,
  enable,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  checked?: boolean;
  enable?: (v: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="rack-bank">
      <div className="spread">
        <h2 className="row">
          <Icon size={18} />
          {title}
        </h2>
        {enable && <Toggle label={title} checked={!!checked} change={enable} />}
      </div>
      {checked !== false && children}
    </div>
  );
}
export function Fold({
  title,
  icon: Icon = Volume2,
  children,
  open = false,
}: {
  title: string;
  icon?: LucideIcon;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className="rack-bank" open={open || undefined}>
      <summary className="spread">
        <span className="row">
          <Icon size={18} />
          {title}
        </span>
        <ChevronDown size={16} />
      </summary>
      <div className="rack-fold">{children}</div>
    </details>
  );
}
