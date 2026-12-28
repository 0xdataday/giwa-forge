import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { clsx } from 'clsx'
import { Loader2 } from 'lucide-react'

export function Card({
  children,
  className,
  title,
  aside,
}: {
  children: ReactNode
  className?: string
  title?: string
  aside?: ReactNode
}) {
  return (
    <section
      className={clsx(
        'rounded-3xl border border-white/10 bg-ink-900/70 p-5 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:p-6',
        className,
      )}
    >
      {(title || aside) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && (
            <h2 className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-mist-300">{title}</h2>
          )}
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'default' | 'accent' | 'good'
}) {
  return (
    <div className="rounded-2xl bg-ink-800/70 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-mist-500">{label}</div>
      <div
        className={clsx(
          'tabular mt-1 font-display text-xl font-semibold tracking-tight',
          tone === 'accent' && 'text-ember-400',
          tone === 'good' && 'text-emerald-400',
        )}
      >
        {value}
      </div>
      {sub && <div className="tabular mt-0.5 text-xs text-mist-500">{sub}</div>}
    </div>
  )
}

export function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="text-mist-500">{label}</span>
      <span className={clsx('tabular text-right', strong ? 'font-semibold text-mist-100' : 'text-mist-300')}>
        {value}
      </span>
    </div>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'quiet'
  loading?: boolean
}

export function Button({ variant = 'primary', loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-ember-500 text-ink-950 shadow-[0_8px_30px_-10px_rgba(255,138,61,0.7)] hover:bg-ember-400',
        variant === 'ghost' && 'border border-white/15 bg-white/[0.03] text-mist-100 hover:bg-white/[0.08]',
        variant === 'quiet' && 'text-mist-300 hover:text-mist-100',
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-[0.08em] text-mist-500">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-mist-500">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'tabular w-full min-h-11 rounded-2xl border border-white/10 bg-ink-800/80 px-4 py-2.5 text-sm text-mist-100 placeholder:text-mist-700 focus:border-ember-500/70 focus:outline-none focus:ring-2 focus:ring-ember-500/20'

export function SliderField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  hint,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: ReactNode
  onChange: (value: number) => void
  hint?: ReactNode
}) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-[0.08em] text-mist-500">{label}</span>
        <span className="tabular font-display text-base font-semibold text-mist-100">{display}</span>
      </div>
      <input
        type="range"
        className="forge-range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <div className="-mt-1 text-xs text-mist-500">{hint}</div>}
    </div>
  )
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warn' | 'error' | 'good'
  children: ReactNode
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={clsx(
        'rounded-2xl border px-4 py-3 text-sm',
        tone === 'info' && 'border-white/10 bg-white/[0.03] text-mist-300',
        tone === 'warn' && 'border-ember-500/30 bg-ember-500/10 text-ember-300',
        tone === 'error' && 'border-red-500/30 bg-red-500/10 text-red-300',
        tone === 'good' && 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      )}
    >
      {children}
    </div>
  )
}

export function ProgressBar({ bps, label }: { bps: number; label?: string }) {
  const pct = Math.min(100, Math.max(0, bps / 100))
  return (
    <div>
      <div
        role="progressbar"
        aria-label={label ?? 'Progress'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="h-3 overflow-hidden rounded-full bg-ink-600"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-ember-600 to-ember-300 transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
