// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useContext,
  useId,
  useRef,
  type RefObject,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { X, type LucideIcon } from 'lucide-react';
import type { Styles } from './assets.tsx';
export type Labelled = { label: string; icon?: LucideIcon };
export function IconButton({
  label,
  icon: Icon,
  children,
  size = 20,
  className = '',
  ...rest
}: Labelled & ComponentProps<'button'> & { size?: number }) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      title={label}
      aria-label={label}
      {...rest}
    >
      {Icon && <Icon aria-hidden size={size} />}
      {children}
    </button>
  );
}
export function Button({
  icon: Icon,
  children,
  className = '',
  primary = false,
  ...rest
}: ComponentProps<'button'> & { icon?: LucideIcon; primary?: boolean }) {
  return (
    <button type="button" className={`btn ${primary ? 'primary ' : ''}${className}`} {...rest}>
      {Icon && <Icon size={18} aria-hidden />}
      {children}
    </button>
  );
}
export const OverlayParent = createContext<RefObject<HTMLElement | null> | undefined>(undefined);
export function Modal({
  title,
  description,
  close,
  children,
  wide = false,
  full = false,
  locked = false,
}: {
  title: string;
  description?: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  full?: boolean;
  locked?: boolean;
}) {
  const container = useContext(OverlayParent);
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v && !locked) close();
      }}
    >
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className="veil" />
        <Dialog.Popup className={`dialog ${wide ? 'wide ' : ''}${full ? 'full ' : ''}`}>
          <div className="dialog-heading">
            <Dialog.Title>{title}</Dialog.Title>
            {!locked && (
              <Dialog.Close className="icon-button" aria-label="Close">
                <X size={20} />
              </Dialog.Close>
            )}
          </div>
          {description && <Dialog.Description>{description}</Dialog.Description>}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <h2>
        <Icon size={18} aria-hidden />
        {title}
      </h2>
      <div className="sheet">{children}</div>
    </section>
  );
}
export function Field({
  label,
  hint,
  icon: Icon,
  children,
}: {
  label: string;
  hint?: string;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <div className="field">
      {Icon && <Icon size={19} aria-hidden />}
      <div className="field-info">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}
export function Toggle({
  label,
  checked,
  change,
  disabled = false,
}: Labelled & { checked: boolean; change: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => change(!checked)}
    >
      <span />
    </button>
  );
}
export function Pick<T extends string>({
  label,
  value,
  choices,
  change,
  disabled = false,
}: {
  label: string;
  value: T;
  choices: readonly (T | readonly [T, string])[];
  change: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <select
      disabled={disabled}
      value={value}
      aria-label={label}
      onChange={(e) => change(e.currentTarget.value as T)}
    >
      {choices.map((row) => {
        const [key, label] =
          typeof row === 'string' ? [row, row.charAt(0).toUpperCase() + row.slice(1)] : row;
        return (
          <option value={key} key={key}>
            {label}
          </option>
        );
      })}
    </select>
  );
}
type PickEvents = Pick<
  ComponentProps<'input'>,
  'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onBlur'
>;
export function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  change,
  display,
  events,
  disabled = false,
  className = '',
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  change: (n: number) => void;
  display?: string;
  events?: PickEvents;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <input
      className={`slider ${className}`}
      type="range"
      {...events}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={value}
      aria-label={label}
      aria-valuetext={display}
      style={{ '--fill': `${((value - min) / Math.max(0.0001, max - min)) * 100}%` } as Styles}
      onChange={(e) => change(e.currentTarget.valueAsNumber)}
    />
  );
}
export function FileButton({
  accept,
  files,
  multiple = false,
  children,
  ...rest
}: Omit<ComponentProps<typeof Button>, 'onClick'> & {
  accept: string;
  files: (files: File[]) => void;
  multiple?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <>
      <input
        type="file"
        ref={input}
        hidden
        id={id}
        multiple={multiple}
        accept={accept}
        onChange={(e) => {
          const arr = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          if (arr.length) files(arr);
        }}
      />
      <Button {...rest} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  );
}
