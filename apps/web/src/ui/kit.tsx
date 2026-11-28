import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import {
  color,
  initials as toInitials,
  scoreStyle,
  STATUS_LABEL,
  STATUS_STYLE,
  type ColorToken,
  type LeadStatus,
} from '@ck/shared';
import { IconEye, IconEyeOff, IconX } from './icons';

export const c = (t: ColorToken) => color[t];

const AVATAR_TINTS: Array<[ColorToken, ColorToken]> = [
  ['lavSoft', 'blueDeep'],
  ['mintSoft', 'mintInk'],
  ['amberSoft', 'amberInk'],
  ['redSoft', 'redInk'],
  ['lav', 'blueInk'],
];

export function tintFor(seed: string): [string, string] {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = AVATAR_TINTS[h % AVATAR_TINTS.length]!;
  return [color[bg], color[fg]];
}

export function Avatar({
  name,
  seed,
  size = 44,
  dark,
  fontSize,
}: {
  name: string;
  seed?: string;
  size?: number;
  dark?: boolean;
  fontSize?: number;
}) {
  const [bg, fg] = dark ? [color.ink, color.white] : tintFor(seed ?? name);
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        background: bg,
        color: fg,
        fontSize: fontSize ?? Math.round(size * 0.3),
      }}
    >
      {toInitials(name)}
    </span>
  );
}

export function StatusChip({ status, label }: { status: LeadStatus; label?: string }) {
  const s = STATUS_STYLE[status];
  return (
    <span className="chip" style={{ background: color[s.bg], color: color[s.fg] }}>
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}

export function ScoreBadge({ score }: { score: number }) {
  const s = scoreStyle(score);
  return (
    <span
      className="score"
      style={{ background: color[s.bg], color: color[s.fg] }}
      aria-label={`Score ${score}`}
    >
      {score}
    </span>
  );
}

export function Delta({ value, invert, label }: { value: number | null; invert?: boolean; label?: string }) {
  if (value == null || !Number.isFinite(value)) return null;
  const up = value >= 0;
  const good = invert ? !up : up;
  return (
    <span
      className="delta"
      style={{
        background: good ? color.mint : color.redChip,
        color: good ? color.mintInkDeep : color.redInkDeep,
      }}
    >
      {label ?? `${up ? '▲' : '▼'} ${Math.abs(Math.round(value))}%`}
    </span>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="empty" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** Placeholder rows shaped like the list that is loading, so the page doesn't jump when it arrives. */
export function SkeletonList({
  rows = 6,
  height = 56,
  label = 'Loading',
}: {
  rows?: number;
  height?: number;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height, opacity: 1 - i * (0.6 / rows) }} />
      ))}
    </div>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <div className="alert-box row between wrap" role="alert">
      <span>{msg}</span>
      {onRetry && (
        <button type="button" className="tool sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Skeleton({ h = 20, w = '100%', r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />;
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  /** grey field for use directly on a white card */
  soft?: boolean;
  icon?: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  trailing?: ReactNode;
};

/** PillInput: 54 px pill, white, optional icon on the left (BUILD_PLAN §3). */
export const PillInput = forwardRef<HTMLInputElement, InputProps>(function PillInput(
  { label, icon, error, hint, trailing, className, soft, ...rest },
  ref,
) {
  const id = useId();
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {icon || trailing ? (
        <span
          className={`input-wrap${error ? ' invalid' : ''}${soft ? ' soft' : ''}`}
          style={trailing ? undefined : { paddingRight: 18 }}
        >
          {icon}
          <input ref={ref} id={id} aria-invalid={!!error} aria-describedby={describedBy} {...rest} />
          {trailing}
        </span>
      ) : (
        <input
          ref={ref}
          id={id}
          className={`input${error ? ' invalid' : ''}${soft ? ' soft' : ''} ${className ?? ''}`}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          {...rest}
        />
      )}
      {hint && (
        <span id={hintId} className="hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errId} className="err" role="alert">
          {error}
        </span>
      )}
    </div>
  );
});

export function PasswordInput(props: Omit<InputProps, 'type' | 'trailing'>) {
  const [show, setShow] = useState(false);
  return (
    <PillInput
      {...props}
      type={show ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          style={{
            width: 44,
            height: 44,
            border: 0,
            borderRadius: '50%',
            background: 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {show ? <IconEyeOff color={color.muted} /> : <IconEye color={color.muted} />}
        </button>
      }
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="seg">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Accessible modal built on the native <dialog> element. */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
  dismissable?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`modal${wide ? ' wide' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissable) onClose();
      }}
      onClick={(e) => {
        if (dismissable && e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="modal-body">
          <div className="row between">
            <h2 id={titleId} style={{ fontSize: 22, fontWeight: 500 }}>
              {title}
            </h2>
            {dismissable && (
              <button type="button" className="circ sm" onClick={onClose} aria-label="Close">
                <IconX size={16} />
              </button>
            )}
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div style={{ fontSize: 15, lineHeight: 1.5, color: color.inkSoft }}>{body}</div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className={danger ? 'btn-danger' : 'btn-dark'}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** Shows a one-time secret (temporary password) with a copy button. */
export function SecretReveal({ value, note }: { value: string; note: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="col" style={{ gap: 10 }}>
      <div
        className="row between"
        style={{ background: color.surface, borderRadius: 20, padding: '14px 16px', gap: 12 }}
      >
        <code style={{ fontSize: 24, letterSpacing: '0.12em', fontWeight: 600 }} className="num">
          {value}
        </code>
        <button
          type="button"
          className="tool"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <span className="hint" style={{ fontSize: 13 }}>
        {note}
      </span>
    </div>
  );
}
