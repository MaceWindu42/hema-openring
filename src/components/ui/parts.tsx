// The small shared pieces the organiser's pages are built from: buttons,
// cards, badges, progress bars, stat tiles, empty states and the "How this
// works" toggle. Pages use these rather than styling each thing by hand, so
// a change of look is a change here. Colours come from the theme tokens in
// src/app/globals.css.
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export type ButtonVariant = "primary" | "secondary" | "danger" | "quiet";

// The classes for a button or a link that looks like one. Every button is
// at least 48px tall (see .btn in globals.css).
export function buttonClass(variant: ButtonVariant = "secondary", options: { small?: boolean; full?: boolean; className?: string } = {}): string {
  const look = variant === "primary" ? "btn-primary" : variant === "danger" ? "btn-danger" : variant === "quiet" ? "btn-quiet" : "";
  return ["btn", look, options.small ? "btn-small" : "", options.full ? "w-full" : "", options.className ?? ""].filter(Boolean).join(" ");
}

export function Button({
  variant = "secondary",
  small,
  full,
  className,
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; small?: boolean; full?: boolean }) {
  return <button type={type} className={buttonClass(variant, { small, full, className })} {...rest} />;
}

export function ButtonLink({
  variant = "secondary",
  small,
  full,
  className,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant; small?: boolean; full?: boolean }) {
  return <a className={buttonClass(variant, { small, full, className })} {...rest} />;
}

// ---------------------------------------------------------------------------
// Page header and cards
// ---------------------------------------------------------------------------

// A page's title, one line saying what it is for, and its main actions.
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="break-words text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 text-base text-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// A card with a title, a one-line description and optional actions at the
// top right.
export function Card({
  title,
  description,
  actions,
  children,
  className = "",
  tone,
  id,
  ...rest
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  tone?: "accent" | "warn" | "good";
  id?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  const border = tone === "accent" ? "border-accent" : tone === "warn" ? "border-warn" : tone === "good" ? "border-good" : "border-line";
  return (
    <section id={id} className={`min-w-0 rounded-2xl border bg-panel p-4 shadow-[var(--shadow-card)] sm:p-5 ${border} ${className}`} {...rest}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-xl font-bold">{title}</h2>}
            {description && <p className="mt-1 text-base text-soft">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Badges, progress, stat tiles
// ---------------------------------------------------------------------------

export type Tone = "neutral" | "good" | "warn" | "accent";

const BADGE: Record<Tone, string> = {
  neutral: "border-line text-soft",
  good: "border-good bg-[var(--color-good-soft)] text-white",
  warn: "border-warn bg-[var(--color-warn-soft)] text-white",
  accent: "border-accent bg-[var(--color-accent-soft)] text-white",
};

const DOT: Record<Tone, string> = { neutral: "bg-faint", good: "bg-good", warn: "bg-warn", accent: "bg-accent" };

// A short status in a rounded chip, with a coloured dot so it does not rely
// on colour alone: the words say it too.
export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex max-w-full items-baseline gap-1.5 rounded-xl border px-2.5 py-0.5 text-sm font-semibold ${BADGE[tone]} ${className}`}>
      <span className={`h-2 w-2 shrink-0 translate-y-[-1px] rounded-full ${DOT[tone]}`} aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

// A thin bar with the share done, and the words for it beside it.
export function ProgressBar({ done, total, label }: { done: number; total: number; label?: string }) {
  const share = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const percent = Math.round(share * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label}>
        <div className={`h-full rounded-full ${share >= 1 ? "bg-good" : "bg-accent"}`} style={{ width: `${percent}%` }} />
      </div>
      <span className="digits w-12 text-right text-sm text-soft">{percent}%</span>
    </div>
  );
}

// A number that matters today, with what it is and a line of detail.
export function StatTile({ label, value, hint, icon, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: IconName; href?: string; tone?: Tone }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-base font-semibold text-soft">{label}</p>
        {icon && (
          <span className={tone === "warn" ? "text-warn" : tone === "good" ? "text-good" : "text-faint"}>
            <Icon name={icon} />
          </span>
        )}
      </div>
      <p className="digits mt-2 text-3xl font-bold leading-none sm:text-4xl">{value}</p>
      {hint && <p className="mt-2 text-sm text-soft">{hint}</p>}
    </>
  );
  const box = `block min-w-0 rounded-2xl border bg-panel p-4 shadow-[var(--shadow-card)] ${tone === "warn" ? "border-warn" : "border-line"}`;
  return href ? (
    <a href={href} className={`${box} min-h-12 hover:border-soft`}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  );
}

// Shown where a list has nothing in it yet, saying what to do next.
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line p-5 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <p className="mt-1 text-base text-soft">{children}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

// The longer explanation of a page or a card, folded away until wanted.
export function HowThisWorks({ children, title = "How this works" }: { children: ReactNode; title?: string }) {
  return (
    <details className="group rounded-xl border border-line bg-ink/40">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-base font-semibold text-soft hover:text-white">
        {title}
        <span className="text-xl transition-transform group-open:rotate-45" aria-hidden="true">
          +
        </span>
      </summary>
      <div className="flex flex-col gap-2 px-4 pb-4 text-base text-soft">{children}</div>
    </details>
  );
}

// A small uppercase label over a group of things.
export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="text-sm font-semibold uppercase tracking-[0.08em] text-faint">{children}</p>;
}
